-- CouponLoop: "Request update" / "needs_update" review flow.
-- Lets admins ask a sharer to fix a single error without rejecting the coupon,
-- so the sharer can edit the pre-filled coupon and resubmit without re-typing everything.
-- Run after 0019_autofill_usage.sql.

begin;

-- 1. Allow 'needs_update' status and store the admin's update note separately.
alter table public.coupons
  add column if not exists update_request_note text;

alter table public.coupons drop constraint if exists coupons_status_check;
alter table public.coupons
  add constraint coupons_status_check
  check (status in ('pending','approved','rejected','needs_update','reserved','unlocked','expired','closed','removed'));

-- 2. Extend admin_review_coupon to accept 'needs_update' (same 5-arg signature).
create or replace function public.admin_review_coupon(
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
declare
  v_coupon record;
  v_kind text;
  v_note text := btrim(coalesce(p_rejection_reason, ''));
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if p_decision not in ('approved','rejected','needs_update') then raise exception 'Invalid decision'; end if;
  if p_coupon_kind not in ('protected','common') then raise exception 'Choose Protected or Common'; end if;
  if p_decision = 'approved' and p_coupon_kind = 'protected' and p_tier not in ('normal','premium') then
    raise exception 'Invalid coupon tier';
  end if;
  if p_decision in ('rejected','needs_update') and char_length(v_note) < 3 then
    raise exception 'A note/reason is required (at least 3 characters)';
  end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.status <> 'pending' then raise exception 'Coupon was already reviewed'; end if;

  v_kind := case when p_decision = 'approved' then p_coupon_kind else v_coupon.coupon_kind end;

  update public.coupons
     set status = p_decision,
         tier = case when p_decision = 'approved' and v_kind = 'protected' then p_tier else 'normal' end,
         coupon_kind = v_kind,
         rejection_reason = case when p_decision = 'rejected' then v_note else null end,
         update_request_note = case when p_decision = 'needs_update' then v_note else null end,
         updated_at = now()
   where id = p_coupon_id;

  insert into public.admin_actions(admin_id, action, target_id, note)
  values (
    auth.uid(),
    case
      when p_decision = 'needs_update' then 'coupon_needs_update'
      else 'coupon_' || p_decision || '_' || v_kind
    end,
    p_coupon_id,
    case
      when p_decision in ('rejected','needs_update') then v_note
      else 'kind=' || v_kind || '; tier=' || coalesce(p_tier, 'normal')
    end
  );

  insert into public.notifications(user_id, message)
  values (
    v_coupon.sharer_id,
    case
      when p_decision = 'rejected' then 'Your coupon was rejected: ' || v_note
      when p_decision = 'needs_update' then 'Please update your coupon (' || v_coupon.brand || '): ' || v_note
      when v_kind = 'common' then 'This is a common coupon, so no coins are awarded.'
      else 'Your coupon was approved and is now checked for listing.'
    end
  );
end;
$$;
revoke all on function public.admin_review_coupon(uuid,text,text,text,text) from public;
grant execute on function public.admin_review_coupon(uuid,text,text,text,text) to authenticated;

-- 3. Include update_request_note in list_my_shared_coupons().
drop function if exists public.list_my_shared_coupons();
create function public.list_my_shared_coupons()
returns table (
  id uuid,
  brand text,
  category text,
  discount_text text,
  expires_on date,
  has_no_expiry boolean,
  tier text,
  status text,
  rejection_reason text,
  update_request_note text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.expires_on,
         c.has_no_expiry, c.tier, c.status, c.rejection_reason,
         c.update_request_note, c.created_at
  from public.coupons c
  where c.sharer_id = auth.uid()
  order by c.created_at desc;
$$;
revoke all on function public.list_my_shared_coupons() from public;
grant execute on function public.list_my_shared_coupons() to authenticated;

-- 4. Return full pre-fill data ONLY to the sharer when status = 'needs_update'.
create or replace function public.get_my_coupon_for_edit(p_coupon_id uuid)
returns table (
  id uuid,
  brand text,
  category text,
  discount_text text,
  min_order text,
  terms text,
  expires_on date,
  has_no_expiry boolean,
  source text,
  where_to_use text,
  offer_type text,
  code text,
  pin text,
  redeem_link text,
  update_request_note text
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in'; end if;

  return query
    select c.id, c.brand, c.category, c.discount_text, c.min_order, c.terms,
           c.expires_on, c.has_no_expiry, c.source, c.where_to_use, c.offer_type,
           s.code, s.pin, s.redeem_link, c.update_request_note
      from public.coupons c
      join public.coupon_secrets s on s.coupon_id = c.id
     where c.id = p_coupon_id
       and c.sharer_id = v_uid
       and c.status = 'needs_update';
end;
$$;
revoke all on function public.get_my_coupon_for_edit(uuid) from public;
grant execute on function public.get_my_coupon_for_edit(uuid) to authenticated;

-- 5. Allow the sharer to update and resubmit a 'needs_update' coupon back to 'pending'.
--    Does NOT count toward the 5/day new-upload limit.
--    Duplicate checks exclude this coupon's own ID.
create or replace function public.resubmit_coupon(
  p_coupon_id uuid,
  p_brand text,
  p_category text,
  p_discount_text text,
  p_min_order text,
  p_terms text,
  p_expires_on date,
  p_code text,
  p_pin text,
  p_redeem_link text,
  p_source text,
  p_where_to_use text,
  p_offer_type text,
  p_has_no_expiry boolean default false,
  p_screenshot_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_coupon record;
  v_brand text;
  v_brand_key text;
  v_category text;
  v_discount text;
  v_min_order text;
  v_terms text;
  v_code text;
  v_pin text;
  v_redeem_link text;
  v_link_key text;
  v_where_to_use text;
  v_hash text;
  v_locks bigint[];
  v_lock bigint;
begin
  if v_uid is null then raise exception 'Sign in to update a coupon'; end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.sharer_id <> v_uid then raise exception 'You can only edit your own coupon'; end if;
  if v_coupon.status <> 'needs_update' then raise exception 'Only coupons marked for update can be edited here'; end if;

  v_brand := btrim(regexp_replace(coalesce(p_brand, ''), '\s+', ' ', 'g'));
  v_brand_key := lower(regexp_replace(v_brand, '\s+', '', 'g'));
  v_category := btrim(coalesce(p_category, ''));
  v_discount := btrim(regexp_replace(coalesce(p_discount_text, ''), '\s+', ' ', 'g'));
  v_min_order := nullif(btrim(regexp_replace(coalesce(p_min_order, ''), '\s+', ' ', 'g')), '');
  v_terms := btrim(regexp_replace(coalesce(p_terms, ''), '\s+', ' ', 'g'));
  v_code := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_pin := nullif(btrim(coalesce(p_pin, '')), '');
  v_redeem_link := nullif(btrim(coalesce(p_redeem_link, '')), '');
  v_link_key := public.normalize_coupon_link(v_redeem_link);
  v_where_to_use := btrim(regexp_replace(coalesce(p_where_to_use, ''), '\s+', ' ', 'g'));

  if char_length(v_brand) < 2 or char_length(v_brand) > 80 then raise exception 'Enter a valid brand'; end if;
  if v_category = '' or char_length(v_category) > 40 then raise exception 'Choose a valid category'; end if;
  if char_length(v_discount) < 2 or char_length(v_discount) > 120 then raise exception 'Enter valid offer details'; end if;
  if v_min_order is not null and char_length(v_min_order) > 120 then raise exception 'Minimum order is too long'; end if;
  if char_length(v_terms) < 10 or char_length(v_terms) > 2000 then raise exception 'Enter valid terms (at least 10 characters)'; end if;
  if char_length(v_code) < 4 or char_length(v_code) > 200 then raise exception 'Enter a valid coupon code'; end if;
  if char_length(v_where_to_use) < 2 or char_length(v_where_to_use) > 200 then raise exception 'Enter where the coupon can be used'; end if;
  if p_source is null or p_source not in ('Google Pay','PhonePe','Paytm','Amazon','Brand/Store','Other') then raise exception 'Choose a valid source'; end if;
  if p_offer_type is null or p_offer_type not in ('Discount','Fixed price','Free item') then raise exception 'Choose a valid offer type'; end if;
  if p_has_no_expiry then p_expires_on := null;
  elsif p_expires_on is null or p_expires_on <= current_date then
    raise exception 'Expiry date must be in the future or choose No expiry';
  end if;
  if p_screenshot_path is not null and (
    p_screenshot_path not like v_uid::text || '/%' or p_screenshot_path !~ '\.(jpg|jpeg|png|webp)$'
  ) then
    raise exception 'Invalid screenshot path';
  end if;

  v_hash := encode(digest(v_brand_key || '|' || v_code, 'sha256'), 'hex');
  v_locks := array[hashtextextended('code:' || v_brand_key || '|' || v_code, 0)];
  if v_link_key is not null then
    v_locks := array_append(v_locks, hashtextextended('link:' || v_link_key, 0));
  end if;
  select array_agg(lock_id order by lock_id) into v_locks from unnest(v_locks) as lock_id;
  foreach v_lock in array v_locks loop perform pg_advisory_xact_lock(v_lock); end loop;

  -- Duplicate check excluding this coupon itself.
  if exists (
    select 1 from public.coupons c join public.coupon_secrets s on s.coupon_id = c.id
    where c.id <> p_coupon_id
      and lower(regexp_replace(btrim(c.brand), '\s+', '', 'g')) = v_brand_key
      and upper(regexp_replace(btrim(s.code), '\s+', '', 'g')) = v_code
  ) or exists (
    select 1 from public.coupons where id <> p_coupon_id and code_hash = v_hash
  ) then
    raise exception 'This coupon is already on CouponLoop.';
  end if;

  if v_link_key is not null and exists (
    select 1 from public.coupon_secrets s join public.coupons c on c.id = s.coupon_id
    where c.id <> p_coupon_id
      and c.status in ('pending','approved','needs_update','reserved','unlocked')
      and public.normalize_coupon_link(s.redeem_link) = v_link_key
  ) then
    raise exception 'This coupon is already on CouponLoop.';
  end if;

  update public.coupons
     set brand = v_brand,
         category = v_category,
         discount_text = v_discount,
         min_order = v_min_order,
         terms = v_terms,
         expires_on = p_expires_on,
         has_no_expiry = coalesce(p_has_no_expiry, false),
         source = p_source,
         where_to_use = v_where_to_use,
         offer_type = p_offer_type,
         code_hash = v_hash,
         status = 'pending',
         rejection_reason = null,
         update_request_note = null,
         updated_at = now()
   where id = p_coupon_id;

  update public.coupon_secrets
     set code = v_code,
         pin = v_pin,
         redeem_link = v_redeem_link,
         screenshot_path = coalesce(p_screenshot_path, screenshot_path)
   where coupon_id = p_coupon_id;

  insert into public.notifications (user_id, message)
  values (v_uid, 'Your updated coupon was resubmitted for review.');

  return p_coupon_id;
end;
$$;
revoke all on function public.resubmit_coupon(uuid,text,text,text,text,text,date,text,text,text,text,text,text,boolean,text) from public;
grant execute on function public.resubmit_coupon(uuid,text,text,text,text,text,date,text,text,text,text,text,text,boolean,text) to authenticated;

commit;
