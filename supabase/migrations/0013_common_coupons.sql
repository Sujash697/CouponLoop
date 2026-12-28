-- CouponLoop Common coupons feature.
-- Run after 0012_public_previews.sql.
-- Protected coupons keep their 2-minute reservation and one-unlock-per-coupon rule.
-- Common coupons can be unlocked by many users, and again by the same user after
-- they report their previous unlock, paying a test ad or 5 coins each time.

begin;

-- Existing rows remain Protected by default.
alter table public.coupons
  add column if not exists coupon_kind text not null default 'protected';
alter table public.coupons
  drop constraint if exists coupons_coupon_kind_check;
alter table public.coupons
  add constraint coupons_coupon_kind_check
  check (coupon_kind in ('protected','common'));

alter table public.unlocks
  add column if not exists coupon_kind text not null default 'protected';
alter table public.unlocks
  drop constraint if exists unlocks_coupon_kind_check;
alter table public.unlocks
  add constraint unlocks_coupon_kind_check
  check (coupon_kind in ('protected','common'));

-- The old inline UNIQUE(coupon_id) allowed only one receiver for every coupon.
-- Preserve one unlock per Protected coupon. A Common coupon can be unlocked by
-- different users and again by the same user once they report the prior unlock.
alter table public.unlocks drop constraint if exists unlocks_coupon_id_key;
drop index if exists public.unlocks_one_common_unlock_per_receiver;
drop index if exists public.unlocks_one_open_common_unlock_per_receiver;
drop index if exists public.unlocks_one_unreported_common_unlock_per_receiver;
create unique index if not exists unlocks_one_protected_unlock_per_coupon
  on public.unlocks(coupon_id) where coupon_kind = 'protected';
-- Index for the per-user/coupon unreported check. Double-click double charging is
-- prevented by the per-user/coupon advisory lock plus profile row lock and the
-- explicit guard in each unlock RPC; no unique index is used here because an
-- unreported no-expiry Common unlock stops counting after 30 days.
create index if not exists unlocks_unreported_common_receiver_idx
  on public.unlocks(coupon_id, receiver_id)
  where coupon_kind = 'common' and report_status = 'none';

-- Server-side ad start time. The app never sends wait seconds.
create table if not exists public.unlock_attempts (
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  primary key (coupon_id, user_id)
);
alter table public.unlock_attempts enable row level security;

-- Let server-side security-definer RPCs ( unlock coin charges/refunds ) update
-- protected profile fields while direct client updates remain blocked.
-- The original trigger function was SECURITY DEFINER, which masked the caller's
-- role as postgres and blocked coin deductions made from complete_unlock().
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') and not public.is_admin() then
    if new.role is distinct from old.role
      or new.coin_balance is distinct from old.coin_balance
      or new.is_blocked is distinct from old.is_blocked
      or new.id is distinct from old.id then
      raise exception 'Not allowed to change protected profile fields';
    end if;
  end if;
  return new;
end;
$$;

-- Strip tracking query parameters from redemption URLs for duplicate detection.
-- Plain home page links (bare domain with optional scheme/trailing slash) are
-- never treated as a specific redemption link, with or without query parameters.
create or replace function public.normalize_coupon_link(p_url text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_url text;
  v_base text;
  v_query text;
  v_pair text;
  v_key text;
  v_kept text[] := array[]::text[];
  v_clean_query text;
begin
  if p_url is null or btrim(p_url) = '' then return null; end if;
  v_url := lower(btrim(p_url));
  v_url := split_part(v_url, '#', 1);
  v_base := split_part(v_url, '?', 1);
  v_query := case when position('?' in v_url) > 0 then split_part(v_url, '?', 2) else '' end;

  if v_base ~ '^(https?://)?[^/]+/?$' then return null; end if;

  foreach v_pair in array string_to_array(v_query, '&') loop
    if v_pair = '' then continue; end if;
    v_key := split_part(v_pair, '=', 1);
    if v_key like 'utm\_%' escape '\'
       or v_key in ('gclid','dclid','fbclid','msclkid','ttclid','igshid','mc_cid','mc_eid','_ga','_gl') then
      continue;
    end if;
    v_kept := array_append(v_kept, v_pair);
  end loop;

  select string_agg(q, '&' order by q) into v_clean_query
  from unnest(v_kept) as q;

  v_base := rtrim(v_base, '/');
  if v_clean_query is null or v_clean_query = '' then return v_base; end if;
  return v_base || '?' || v_clean_query;
end;
$$;

-- Public coupon list includes only approved, in-date rows. It returns no secrets
-- and never exposes a sharer's name. A signed-in sharer still cannot see their own.
drop function if exists public.list_coupons(text,text,text,integer,integer);
create function public.list_coupons(
  p_search text default null,
  p_category text default null,
  p_tier text default null,
  p_limit integer default 20,
  p_offset integer default 0,
  p_kind text default 'protected'
)
returns table (
  id uuid,
  brand text,
  category text,
  discount_text text,
  min_order text,
  terms text,
  expires_on date,
  has_no_expiry boolean,
  tier text,
  status text,
  source text,
  where_to_use text,
  offer_type text,
  sharer_name text,
  created_at timestamptz,
  reserved_until timestamptz,
  coupon_kind text
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.min_order,
         c.terms, c.expires_on, c.has_no_expiry, c.tier, c.status,
         c.source, c.where_to_use, c.offer_type,
         'Community member'::text as sharer_name,
         c.created_at, c.reserved_until, c.coupon_kind
  from public.coupons c
  where c.status = 'approved'
    and (c.has_no_expiry or c.expires_on >= current_date)
    and (auth.uid() is null or c.sharer_id <> auth.uid())
    and (p_kind is null or p_kind = 'all' or c.coupon_kind = p_kind)
    and (p_search is null or (
      c.brand ilike '%' || p_search || '%'
      or c.discount_text ilike '%' || p_search || '%'
      or c.category ilike '%' || p_search || '%'
      or c.terms ilike '%' || p_search || '%'
    ))
    and (p_category is null or p_category = 'all' or c.category = p_category)
    and (p_tier is null or p_tier = 'all' or c.coupon_kind = 'common' or c.tier = p_tier)
  order by c.created_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 50))
  offset greatest(0, coalesce(p_offset, 0));
$$;
revoke all on function public.list_coupons(text,text,text,integer,integer,text) from public;
grant execute on function public.list_coupons(text,text,text,integer,integer,text) to anon, authenticated;

-- Single public preview RPC: deliberately omits sharer ID/name and all secrets.
drop function if exists public.public_coupon_preview(uuid);
create function public.public_coupon_preview(p_coupon_id uuid)
returns table (
  id uuid,
  brand text,
  category text,
  discount_text text,
  min_order text,
  terms text,
  expires_on date,
  has_no_expiry boolean,
  tier text,
  status text,
  source text,
  where_to_use text,
  offer_type text,
  coupon_kind text
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.min_order,
         c.terms, c.expires_on, c.has_no_expiry, c.tier, c.status,
         c.source, c.where_to_use, c.offer_type, c.coupon_kind
  from public.coupons c
  where c.id = p_coupon_id
    and c.status = 'approved'
    and (c.has_no_expiry or c.expires_on >= current_date)
    and (auth.uid() is null or c.sharer_id <> auth.uid())
  limit 1;
$$;
revoke all on function public.public_coupon_preview(uuid) from public;
grant execute on function public.public_coupon_preview(uuid) to anon, authenticated;

-- Duplicate protection: same brand + code (every status, including used/closed)
-- or the same specific redemption link among current listings after stripping
-- tracking parameters. Offer text is NOT a duplicate trigger and plain home
-- page links are always allowed to repeat.
create or replace function public.submit_coupon(
  p_brand text,
  p_category text,
  p_discount_text text,
  p_min_order text,
  p_terms text,
  p_expires_on date,
  p_code text,
  p_pin text,
  p_redeem_link text,
  p_screenshot_path text,
  p_source text,
  p_where_to_use text,
  p_offer_type text,
  p_has_no_expiry boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_hash text;
  v_brand text;
  v_brand_key text;
  v_category text;
  v_discount text;
  v_min_order text;
  v_terms text;
  v_pin text;
  v_redeem_link text;
  v_link_key text;
  v_where_to_use text;
  v_coupon_id uuid;
  v_upload_count integer;
  v_profile record;
  v_locks bigint[];
  v_lock bigint;
begin
  if v_uid is null then raise exception 'Sign in to share a coupon'; end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;

  v_brand := btrim(regexp_replace(p_brand, '\s+', ' ', 'g'));
  v_brand_key := lower(regexp_replace(v_brand, '\s+', '', 'g'));
  v_category := btrim(coalesce(p_category,''));
  v_discount := btrim(regexp_replace(p_discount_text, '\s+', ' ', 'g'));
  v_min_order := nullif(btrim(regexp_replace(coalesce(p_min_order,''), '\s+', ' ', 'g')), '');
  v_terms := btrim(regexp_replace(p_terms, '\s+', ' ', 'g'));
  v_code := upper(regexp_replace(btrim(p_code), '\s+', '', 'g'));
  v_pin := nullif(btrim(coalesce(p_pin,'')), '');
  v_redeem_link := nullif(btrim(coalesce(p_redeem_link,'')), '');
  v_link_key := public.normalize_coupon_link(v_redeem_link);
  v_where_to_use := btrim(regexp_replace(p_where_to_use, '\s+', ' ', 'g'));

  if char_length(v_brand) < 2 or char_length(v_brand) > 80 then raise exception 'Enter a valid brand'; end if;
  if v_category = '' or char_length(v_category) > 40 then raise exception 'Choose a valid category'; end if;
  if char_length(v_discount) < 2 or char_length(v_discount) > 120 then raise exception 'Enter valid offer details'; end if;
  if char_length(v_terms) < 10 or char_length(v_terms) > 2000 then raise exception 'Enter valid terms'; end if;
  if char_length(v_code) < 4 or char_length(v_code) > 200 then raise exception 'Enter a valid coupon code'; end if;
  if char_length(v_where_to_use) < 2 or char_length(v_where_to_use) > 200 then raise exception 'Enter where the coupon can be used'; end if;
  if p_source is null or p_source not in ('Google Pay','PhonePe','Paytm','Amazon','Brand/Store','Other') then raise exception 'Choose a valid source'; end if;
  if p_offer_type is null or p_offer_type not in ('Discount','Fixed price','Free item') then raise exception 'Choose a valid offer type'; end if;
  if p_has_no_expiry then p_expires_on := null;
  elsif p_expires_on is null or p_expires_on <= current_date then raise exception 'Expiry date must be in the future or choose No expiry'; end if;
  if p_screenshot_path is null or p_screenshot_path not like v_uid::text || '/%' or p_screenshot_path !~ '\.(jpg|jpeg|png|webp)$' then
    raise exception 'Invalid screenshot path';
  end if;

  -- Daily upload limit remains enforced by the database.
  select count(*) into v_upload_count from public.coupons
   where sharer_id = v_uid and created_at >= date_trunc('day',now())
     and created_at < date_trunc('day',now()) + interval '1 day';
  if v_upload_count >= 5 then raise exception 'Daily upload limit reached'; end if;

  v_hash := encode(digest(v_brand_key || '|' || v_code, 'sha256'), 'hex');
  v_locks := array[hashtextextended('code:' || v_brand_key || '|' || v_code, 0)];
  if v_link_key is not null then
    v_locks := array_append(v_locks, hashtextextended('link:' || v_link_key, 0));
  end if;
  select array_agg(lock_id order by lock_id) into v_locks from unnest(v_locks) as lock_id;
  foreach v_lock in array v_locks loop perform pg_advisory_xact_lock(v_lock); end loop;

  -- Same brand + code across every existing row/status, including used/closed coupons.
  if exists (
    select 1 from public.coupons c join public.coupon_secrets s on s.coupon_id = c.id
    where lower(regexp_replace(btrim(c.brand), '\s+', '', 'g')) = v_brand_key
      and upper(regexp_replace(btrim(s.code), '\s+', '', 'g')) = v_code
  ) or exists (select 1 from public.coupons where code_hash = v_hash) then
    raise exception 'This coupon is already on CouponLoop.';
  end if;

  -- Same specific redemption link among current listings. Home page links are
  -- normalized to null so they never trigger this check.
  if v_link_key is not null and exists (
    select 1 from public.coupon_secrets s join public.coupons c on c.id = s.coupon_id
    where c.status in ('pending','approved','reserved','unlocked')
      and public.normalize_coupon_link(s.redeem_link) = v_link_key
  ) then
    raise exception 'This coupon is already on CouponLoop.';
  end if;

  insert into public.coupons (
    sharer_id, brand, category, discount_text, min_order, terms,
    expires_on, has_no_expiry, tier, coupon_kind, status, code_hash,
    source, where_to_use, offer_type
  ) values (
    v_uid, v_brand, v_category, v_discount, v_min_order, v_terms,
    p_expires_on, p_has_no_expiry, 'normal', 'protected', 'pending', v_hash,
    p_source, v_where_to_use, p_offer_type
  ) returning id into v_coupon_id;

  insert into public.coupon_secrets (coupon_id, code, pin, redeem_link, screenshot_path)
  values (v_coupon_id, v_code, v_pin, v_redeem_link, p_screenshot_path);
  insert into public.notifications (user_id, message) values (v_uid, 'Your coupon was submitted for review.');
  return v_coupon_id;
end;
$$;
revoke all on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text,boolean) from public;
grant execute on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text,boolean) to authenticated;

-- Admin approves as Protected or Common. Common is fixed to Normal-tier pricing.
drop function if exists public.admin_review_coupon(uuid,text,text,text);
create function public.admin_review_coupon(
  p_coupon_id uuid,
  p_decision text,
  p_tier text,
  p_rejection_reason text,
  p_coupon_kind text default 'protected'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_coupon record; v_kind text;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
  if p_coupon_kind not in ('protected','common') then raise exception 'Choose Protected or Common'; end if;
  if p_decision = 'approved' and p_coupon_kind = 'protected' and p_tier not in ('normal','premium') then raise exception 'Invalid coupon tier'; end if;
  if p_decision = 'rejected' and char_length(btrim(coalesce(p_rejection_reason,''))) < 3 then raise exception 'A rejection reason is required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.status <> 'pending' then raise exception 'Coupon was already reviewed'; end if;
  v_kind := case when p_decision = 'approved' then p_coupon_kind else 'protected' end;

  update public.coupons set status = p_decision,
    tier = case when p_decision = 'approved' and v_kind = 'protected' then p_tier else 'normal' end,
    coupon_kind = v_kind,
    rejection_reason = case when p_decision = 'rejected' then btrim(p_rejection_reason) else null end,
    updated_at = now()
  where id = p_coupon_id;

  insert into public.admin_actions(admin_id,action,target_id,note)
  values(auth.uid(),'coupon_' || p_decision || '_' || v_kind,p_coupon_id,
    case when p_decision = 'rejected' then btrim(p_rejection_reason) else 'kind=' || v_kind || '; tier=' || coalesce(p_tier,'normal') end);

  insert into public.notifications(user_id,message)
  values(v_coupon.sharer_id,
    case when p_decision = 'rejected' then 'Your coupon was rejected: ' || btrim(p_rejection_reason)
         when v_kind = 'common' then 'This is a common coupon, so no coins are awarded.'
         else 'Your coupon was approved and is now checked for listing.' end);
end;
$$;
revoke all on function public.admin_review_coupon(uuid,text,text,text,text) from public;
grant execute on function public.admin_review_coupon(uuid,text,text,text,text) to authenticated;

-- Admin pending review now shows kind as well.
drop function if exists public.admin_list_pending_coupons();
create function public.admin_list_pending_coupons()
returns table (
 id uuid, brand text, category text, discount_text text, min_order text, terms text,
 expires_on date, has_no_expiry boolean, status text, sharer_name text,
 screenshot_path text, code text, pin text, redeem_link text, source text,
 where_to_use text, offer_type text, created_at timestamptz, coupon_kind text
)
language sql security definer set search_path = public stable
as $$
 select c.id,c.brand,c.category,c.discount_text,c.min_order,c.terms,c.expires_on,c.has_no_expiry,
         c.status,p.name,s.screenshot_path,s.code,s.pin,s.redeem_link,c.source,c.where_to_use,c.offer_type,c.created_at,c.coupon_kind
 from public.coupons c join public.profiles p on p.id=c.sharer_id join public.coupon_secrets s on s.coupon_id=c.id
 where public.is_admin() and c.status='pending' order by c.created_at asc;
$$;
revoke all on function public.admin_list_pending_coupons() from public;
grant execute on function public.admin_list_pending_coupons() to authenticated;

-- Shared 30-day rule for unused no-expiry coupons and the 2 unused-coupon limit.
-- Expiry-dated coupons stop counting when their expiry date has passed.
-- Unused no-expiry coupons stop counting 30 days after the unlock.
create or replace function public.receiver_unused_hold_count(p_receiver_id uuid)
returns integer
language sql
security definer
set search_path = public
stable
as $$
  select count(*)::integer
    from public.unlocks u
    join public.coupons c on c.id = u.coupon_id
   where u.receiver_id = p_receiver_id
     and u.closed_at is null
     and u.report_status in ('none','not_used')
     and (c.has_no_expiry or c.expires_on >= current_date)
     and (not c.has_no_expiry or u.created_at >= now() - interval '30 days');
$$;
-- Internal helper only: callable by the security-definer unlock RPCs, not by clients.
revoke all on function public.receiver_unused_hold_count(uuid) from public, anon, authenticated;

-- Common unlock preflight does not reserve the coupon. Protected keeps the
-- 2-minute reservation and the "Someone is unlocking this coupon" guard.
create or replace function public.start_unlock(p_coupon_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_coupon record;
  v_reserved_until timestamptz;
  v_hold_count integer;
begin
  if v_uid is null then raise exception 'Sign in to unlock a coupon'; end if;
  perform pg_advisory_xact_lock(hashtextextended('unlock:' || p_coupon_id::text || ':' || v_uid::text, 0));
  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;
  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if not v_coupon.has_no_expiry and v_coupon.expires_on < current_date then
    update public.coupons set status='expired',reserved_by=null,reserved_until=null,updated_at=now() where id=p_coupon_id;
    raise exception 'This coupon has expired';
  end if;
  if v_coupon.sharer_id = v_uid then raise exception 'You cannot unlock your own coupon'; end if;
  if v_coupon.coupon_kind = 'common' then
    if v_coupon.status <> 'approved' then raise exception 'This coupon is no longer available'; end if;
  else
    if v_coupon.status <> 'approved' then
      if v_coupon.status = 'reserved' and v_coupon.reserved_until > now() then
        raise exception 'Someone is unlocking this coupon';
      end if;
      if v_coupon.status = 'reserved' and v_coupon.reserved_until <= now() then
        update public.coupons set status='approved',reserved_by=null,reserved_until=null,updated_at=now() where id=p_coupon_id;
        select * into v_coupon from public.coupons where id=p_coupon_id;
      else
        raise exception 'This coupon is no longer available';
      end if;
    end if;
  end if;
  if exists (
    select 1 from public.unlocks u
    join public.coupons c on c.id = u.coupon_id
    where u.receiver_id = v_uid
      and u.report_status = 'none'
      and u.closed_at is null
      and (c.has_no_expiry or c.expires_on >= current_date)
      and (not c.has_no_expiry or u.created_at >= now() - interval '30 days')
  ) then
    raise exception 'Report your previous coupon before unlocking another';
  end if;
  v_hold_count := public.receiver_unused_hold_count(v_uid);
  if v_hold_count >= 2 then raise exception 'You already hold 2 unused coupons'; end if;

  if v_coupon.coupon_kind = 'common' then
    return jsonb_build_object('coupon_id',p_coupon_id,'coupon_kind','common','reserved_until',null,'tier','normal');
  end if;

  v_reserved_until := now() + interval '2 minutes';
  update public.coupons set status='reserved',reserved_by=v_uid,reserved_until=v_reserved_until,updated_at=now() where id=p_coupon_id;
  return jsonb_build_object('coupon_id',p_coupon_id,'coupon_kind','protected','reserved_until',v_reserved_until,'tier',v_coupon.tier);
end;
$$;
revoke all on function public.start_unlock(uuid) from public;
grant execute on function public.start_unlock(uuid) to authenticated;

-- Clears any unused server-side ad start when a Protected reservation is cancelled.
create or replace function public.cancel_unlock(p_coupon_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in'; end if;
  delete from public.unlock_attempts where coupon_id = p_coupon_id and user_id = v_uid;
  update public.coupons
  set status = 'approved', reserved_by = null, reserved_until = null, updated_at = now()
  where id = p_coupon_id and reserved_by = v_uid and status = 'reserved';
end;
$$;
revoke all on function public.cancel_unlock(uuid) from public;
grant execute on function public.cancel_unlock(uuid) to authenticated;

-- Called when the app starts showing a rewarded test ad. Records the ad start
-- time on the server so completion cannot be faked with client-supplied seconds.
create or replace function public.start_ad_unlock(p_coupon_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_coupon record;
  v_hold_count integer;
begin
  if v_uid is null then raise exception 'Sign in to unlock a coupon'; end if;
  perform pg_advisory_xact_lock(hashtextextended('unlock:' || p_coupon_id::text || ':' || v_uid::text, 0));
  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;
  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if not v_coupon.has_no_expiry and v_coupon.expires_on < current_date then raise exception 'This coupon has expired'; end if;
  if v_coupon.sharer_id = v_uid then raise exception 'You cannot unlock your own coupon'; end if;
  if v_coupon.coupon_kind = 'common' then
    if v_coupon.status <> 'approved' then raise exception 'This common coupon is no longer available'; end if;
  else
    if v_coupon.status <> 'reserved' or v_coupon.reserved_by <> v_uid then raise exception 'This coupon is not reserved for you'; end if;
    if v_coupon.reserved_until <= now() then raise exception 'The 2-minute reservation expired'; end if;
  end if;
  if exists (
    select 1 from public.unlocks u
    join public.coupons c on c.id = u.coupon_id
    where u.receiver_id = v_uid
      and u.report_status = 'none'
      and u.closed_at is null
      and (c.has_no_expiry or c.expires_on >= current_date)
      and (not c.has_no_expiry or u.created_at >= now() - interval '30 days')
  ) then
    raise exception 'Report your previous coupon before unlocking another';
  end if;
  v_hold_count := public.receiver_unused_hold_count(v_uid);
  if v_hold_count >= 2 then raise exception 'You already hold 2 unused coupons'; end if;

  insert into public.unlock_attempts(coupon_id,user_id,started_at)
  values(p_coupon_id,v_uid,now())
  on conflict (coupon_id,user_id) do update set started_at = excluded.started_at;
end;
$$;
revoke all on function public.start_ad_unlock(uuid) from public;
grant execute on function public.start_ad_unlock(uuid) to authenticated;

-- Completion is serialized by per-user/coupon advisory lock and profile row lock.
-- Common unlocks do not reserve or mutate the shared coupon status; multiple
-- different receivers can unlock it, and the same receiver can unlock it again
-- after reporting their previous unlock.
drop function if exists public.complete_unlock(uuid,text,boolean,integer);
create function public.complete_unlock(
  p_coupon_id uuid,
  p_method text,
  p_ad_completed boolean default false
)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_coupon record;
  v_unlock_id uuid;
  v_cost integer;
  v_hold_count integer;
begin
  if v_uid is null then raise exception 'Sign in to unlock a coupon'; end if;
  perform pg_advisory_xact_lock(hashtextextended('unlock:' || p_coupon_id::text || ':' || v_uid::text, 0));
  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;
  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if not v_coupon.has_no_expiry and v_coupon.expires_on < current_date then raise exception 'This coupon has expired'; end if;
  if v_coupon.sharer_id = v_uid then raise exception 'You cannot unlock your own coupon'; end if;
  if exists (
    select 1 from public.unlocks u
    join public.coupons c on c.id = u.coupon_id
    where u.receiver_id = v_uid
      and u.report_status = 'none'
      and u.closed_at is null
      and (c.has_no_expiry or c.expires_on >= current_date)
      and (not c.has_no_expiry or u.created_at >= now() - interval '30 days')
  ) then
    raise exception 'Report your previous coupon before unlocking another';
  end if;
  v_hold_count := public.receiver_unused_hold_count(v_uid);
  if v_hold_count >= 2 then raise exception 'You already hold 2 unused coupons'; end if;

  if v_coupon.coupon_kind = 'common' then
    if v_coupon.status <> 'approved' then raise exception 'This common coupon is no longer available'; end if;
    if p_method = 'coins' then
      v_cost := 5;
    elsif p_method = 'ad' then
      v_cost := 0;
      if not p_ad_completed then raise exception 'The ad must finish before unlocking'; end if;
      if not exists (
        select 1 from public.unlock_attempts
         where coupon_id = p_coupon_id and user_id = v_uid
      ) then
        raise exception 'Watch a test ad before unlocking';
      end if;
      if not exists (
        select 1 from public.unlock_attempts
         where coupon_id = p_coupon_id and user_id = v_uid
           and started_at <= now() - interval '5 seconds'
      ) then
        raise exception 'The ad completion was too early';
      end if;
      -- Consume the ad start: every ad unlock requires a new completed ad.
      delete from public.unlock_attempts where coupon_id = p_coupon_id and user_id = v_uid;
    else
      raise exception 'Invalid unlock method';
    end if;
  else
    if v_coupon.status <> 'reserved' or v_coupon.reserved_by <> v_uid then raise exception 'This coupon is not reserved for you'; end if;
    if v_coupon.reserved_until <= now() then
      update public.coupons set status='approved',reserved_by=null,reserved_until=null,updated_at=now() where id=p_coupon_id;
      raise exception 'The 2-minute reservation expired';
    end if;
    if v_coupon.tier = 'premium' then
      if p_method <> 'coins' then raise exception 'Premium coupons require coins'; end if;
      v_cost := 50;
    elsif p_method = 'coins' then
      v_cost := 5;
    elsif p_method = 'ad' then
      v_cost := 0;
      if not p_ad_completed then raise exception 'The ad must finish before unlocking'; end if;
      if not exists (
        select 1 from public.unlock_attempts
         where coupon_id = p_coupon_id and user_id = v_uid
      ) then
        raise exception 'Watch a test ad before unlocking';
      end if;
      if not exists (
        select 1 from public.unlock_attempts
         where coupon_id = p_coupon_id and user_id = v_uid
           and started_at <= now() - interval '5 seconds'
      ) then
        raise exception 'The ad completion was too early';
      end if;
      -- Consume the ad start: every ad unlock requires a new completed ad.
      delete from public.unlock_attempts where coupon_id = p_coupon_id and user_id = v_uid;
    else
      raise exception 'Invalid unlock method';
    end if;
  end if;

  if v_cost > v_profile.coin_balance then raise exception 'Not enough coins'; end if;
  if v_cost > 0 then
    update public.profiles set coin_balance = coin_balance - v_cost where id = v_uid;
  end if;

  insert into public.unlocks(coupon_id,receiver_id,method,coins_paid,report_status,coupon_kind,created_at)
  values(p_coupon_id,v_uid,p_method,v_cost,'none',v_coupon.coupon_kind,now()) returning id into v_unlock_id;

  if v_cost > 0 then
    insert into public.coin_transactions(user_id,amount,reason,unlock_id)
    values(v_uid,-v_cost,
      case when v_coupon.coupon_kind = 'common' then 'Common coupon unlock' else 'Coupon unlock' end,
      v_unlock_id);
  end if;

  if v_coupon.coupon_kind = 'protected' then
    update public.coupons set status='unlocked',reserved_by=null,reserved_until=null,updated_at=now() where id=p_coupon_id;
  end if;

  insert into public.notifications(user_id,message)
  values(v_uid,'Coupon unlocked. Please use it and report the result.');
  return v_unlock_id;
end;
$$;
revoke all on function public.complete_unlock(uuid,text,boolean) from public;
grant execute on function public.complete_unlock(uuid,text,boolean) to authenticated;

-- Preserves all report submission rules from 0010, with the exact Common
-- notification so Common sharers are never told coins were awarded.
create or replace function public.submit_report(
  p_unlock_id uuid,
  p_report_status text,
  p_reason text default null,
  p_note text default null,
  p_screenshot_path text default null,
  p_file_hash text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_unlock record;
  v_coupon record;
  v_proof_id uuid;
begin
  if v_uid is null then raise exception 'Sign in'; end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;

  if p_report_status not in ('worked','failed','not_used') then raise exception 'Invalid report type'; end if;

  select * into v_unlock from public.unlocks where id = p_unlock_id for update;
  if not found then raise exception 'Unlock not found'; end if;
  if v_unlock.receiver_id <> v_uid then raise exception 'Only the receiver can report this coupon'; end if;
  if v_unlock.closed_at is not null then raise exception 'This report is already closed'; end if;

  select * into v_coupon from public.coupons where id = v_unlock.coupon_id;

  if p_report_status = 'worked' then
    if p_screenshot_path is null or p_screenshot_path not like v_uid::text || '/proofs/%' then
      raise exception 'A success screenshot is required';
    end if;
  elsif p_report_status = 'failed' then
    if p_reason is null or p_reason not in ('already_used','expired','invalid_code','condition_not_met') then
      raise exception 'Choose a valid failure reason';
    end if;
    if p_screenshot_path is null or p_screenshot_path not like v_uid::text || '/proofs/%' then
      raise exception 'An error screenshot is required';
    end if;
  end if;

  if p_report_status <> 'not_used' then
    if p_file_hash is not null and exists (
      select 1 from public.proofs where file_hash = p_file_hash
    ) then
      raise exception 'This screenshot has already been submitted';
    end if;
  end if;

  update public.unlocks set report_status = p_report_status where id = p_unlock_id;

  if p_report_status <> 'not_used' then
    insert into public.proofs (
      unlock_id, uploader_id, type, reason, note, screenshot_path, file_hash
    ) values (
      p_unlock_id, v_uid,
      case when p_report_status = 'worked' then 'success' else 'failure' end,
      p_reason, nullif(btrim(coalesce(p_note,'')), ''), p_screenshot_path, p_file_hash
    ) returning id into v_proof_id;
  end if;

  insert into public.notifications (user_id, message)
  values (
    v_coupon.sharer_id,
    case
      when v_coupon.coupon_kind = 'common' then 'This is a common coupon, so no coins are awarded.'
      when p_report_status = 'worked' then 'A receiver submitted proof that a coupon worked.'
      when p_report_status = 'failed' then 'A receiver reported that a coupon did not work.'
      else 'A receiver marked a coupon as not used yet.'
    end
  );

  return coalesce(v_proof_id, p_unlock_id);
end;
$$;
revoke all on function public.submit_report(uuid,text,text,text,text,text) from public;
grant execute on function public.submit_report(uuid,text,text,text,text,text) to authenticated;

-- Common proof outcomes never award coins to sharers, and do not close the shared
-- Common listing. Paid receiver refunds follow existing decision rules.
create or replace function public.admin_decide_report(
  p_unlock_id uuid,
  p_decision text,
  p_note text default null
)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_unlock record;
  v_coupon record;
  v_refund integer;
  v_sharer_message text;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if p_decision not in ('proof_approved','fake_used_invalid','receiver_mistake','cannot_tell') then
    raise exception 'Invalid report decision';
  end if;

  select * into v_unlock from public.unlocks where id = p_unlock_id for update;
  if not found then raise exception 'Unlock not found'; end if;
  if v_unlock.closed_at is not null then raise exception 'This case is already closed'; end if;
  if v_unlock.report_status not in ('worked','failed') then raise exception 'A proof report is required'; end if;

  select * into v_coupon from public.coupons where id = v_unlock.coupon_id;

  if p_decision = 'proof_approved' and v_coupon.coupon_kind <> 'common' then
    if not exists (
      select 1 from public.coin_transactions
       where unlock_id = p_unlock_id and reason = 'Approved proof of coupon use'
    ) then
      update public.profiles set coin_balance = coin_balance + 10 where id = v_coupon.sharer_id;
      insert into public.coin_transactions (user_id,amount,reason,unlock_id)
      values (v_coupon.sharer_id,10,'Approved proof of coupon use',p_unlock_id);
    end if;
  end if;

  if p_decision in ('fake_used_invalid','cannot_tell') and v_unlock.coins_paid > 0 then
    v_refund := v_unlock.coins_paid;
    if not exists (
      select 1 from public.coin_transactions
       where unlock_id = p_unlock_id and reason = 'Refund after admin report decision'
    ) then
      update public.profiles set coin_balance = coin_balance + v_refund where id = v_unlock.receiver_id;
      insert into public.coin_transactions (user_id,amount,reason,unlock_id)
      values (v_unlock.receiver_id,v_refund,'Refund after admin report decision',p_unlock_id);
    end if;
  end if;

  update public.unlocks set decision = p_decision, closed_at = now() where id = p_unlock_id;
  if v_coupon.coupon_kind <> 'common' then
    update public.coupons set status = 'closed', updated_at = now() where id = v_unlock.coupon_id;
  end if;

  insert into public.admin_actions (admin_id,action,target_id,note)
  values (auth.uid(),'report_decision_' || p_decision, p_unlock_id,
          nullif(btrim(coalesce(p_note,'')), ''));

  insert into public.notifications (user_id,message)
  values (v_unlock.receiver_id,
    case
      when p_decision = 'proof_approved' then 'Your proof was approved.'
      when p_decision = 'fake_used_invalid' then 'The coupon was marked fake, used or invalid.'
      when p_decision = 'receiver_mistake' then 'The issue was marked as a receiver mistake.'
      else 'The admin could not tell whether the coupon worked.'
    end);

  v_sharer_message := case
    when v_coupon.coupon_kind = 'common' then 'This is a common coupon, so no coins are awarded.'
    when p_decision = 'proof_approved' then 'The receiver proof was approved. You earned 10 coins.'
    else 'A report decision was recorded for your coupon.'
  end;
  insert into public.notifications (user_id,message)
  values (v_coupon.sharer_id, v_sharer_message);
end;
$$;
revoke all on function public.admin_decide_report(uuid,text,text) from public;
grant execute on function public.admin_decide_report(uuid,text,text) to authenticated;

-- Admin report queue identifies Common unlocks so proof approval cannot imply a share reward.
drop function if exists public.list_admin_reports();
create function public.list_admin_reports()
returns table (
  unlock_id uuid,
  coupon_id uuid,
  brand text,
  receiver_name text,
  sharer_name text,
  report_status text,
  reason text,
  note text,
  screenshot_path text,
  file_hash text,
  coins_paid integer,
  coupon_kind text,
  created_at timestamptz
)
language sql security definer set search_path = public stable
as $$
  select u.id,u.coupon_id,c.brand,rp.name,sp.name,u.report_status,
         pr.reason,pr.note,pr.screenshot_path,pr.file_hash,u.coins_paid,c.coupon_kind,pr.created_at
  from public.unlocks u join public.coupons c on c.id = u.coupon_id
  join public.profiles rp on rp.id = u.receiver_id join public.profiles sp on sp.id = c.sharer_id
  left join public.proofs pr on pr.unlock_id = u.id
  where public.is_admin() and u.report_status in ('worked','failed') and u.closed_at is null
  order by pr.created_at asc nulls last;
$$;
revoke all on function public.list_admin_reports() from public;
grant execute on function public.list_admin_reports() to authenticated;

-- Admin can see active Common coupons and their failed-report count, without secrets.
create or replace function public.admin_list_common_coupons()
returns table(
  id uuid,
  brand text,
  discount_text text,
  terms text,
  expires_on date,
  has_no_expiry boolean,
  where_to_use text,
  failure_count bigint
)
language sql security definer set search_path = public stable
as $$
  select c.id,c.brand,c.discount_text,c.terms,c.expires_on,c.has_no_expiry,c.where_to_use,
    (select count(*) from public.unlocks u where u.coupon_id = c.id and u.report_status = 'failed') as failure_count
  from public.coupons c
  where public.is_admin() and c.coupon_kind = 'common' and c.status = 'approved'
    and (c.has_no_expiry or c.expires_on >= current_date)
  order by failure_count desc, c.created_at desc;
$$;
revoke all on function public.admin_list_common_coupons() from public;
grant execute on function public.admin_list_common_coupons() to authenticated;

create or replace function public.admin_remove_common_coupon(p_coupon_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public
as $$
declare v_coupon record;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if char_length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'A removal reason is required'; end if;
  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found or v_coupon.coupon_kind <> 'common' then raise exception 'Common coupon not found'; end if;
  if v_coupon.status <> 'approved' then raise exception 'Common coupon is not active'; end if;
  update public.coupons set status = 'closed', updated_at = now() where id = p_coupon_id;
  insert into public.admin_actions(admin_id,action,target_id,note)
  values (auth.uid(),'common_coupon_removed',p_coupon_id,btrim(p_reason));
  insert into public.notifications(user_id,message)
  values (v_coupon.sharer_id,'Your common coupon was removed by an admin.');
end;
$$;
revoke all on function public.admin_remove_common_coupon(uuid,text) from public;
grant execute on function public.admin_remove_common_coupon(uuid,text) to authenticated;

-- Untouched existing rules remain in force:
--   get_my_coupon_secret(uuid)  - only the receiver of an open unlock can read codes/PIN/link
--   expire_coupons()            - no-expiry coupons never expire; dated ones expire
--   cancel_unlock(uuid)         - releases a Protected reservation
--   list_my_unlocked_coupons()  - receiver's unlock history
commit;
