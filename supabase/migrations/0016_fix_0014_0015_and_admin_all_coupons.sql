-- CouponLoop follow-up fix migration after 0014 and 0015 (already applied).
-- Fixes:
--   1. Restores execute on public.is_admin() for anon/authenticated (needed by RLS policies),
--      while revoking execute from public, anon and authenticated on all internal helpers
--      and legacy unused submit_coupon overloads.
--   2. Restores Common coupon notification in submit_report() (dropped by 0014) and keeps
--      strict rejection of null, empty or unknown failure reasons plus duplicate-report guard.
--   3. Clears stale unlock_attempts when a user completes an unlock with coins too.
--   4. Allows status = 'removed' in coupons_status_check so admin_mark_coupon_removed works.
--   5. Completes and hardens admin "All coupons" RPCs (list with search/filters/counts,
--      history, edit details, mark removed, restore if never unlocked & unexpired,
--      refund once if paid and unreported, atomic reveal+log code). All enforce is_admin().

begin;

-- =====================================================================
-- 1. Allow 'removed' in coupons.status (never delete coupons)
-- =====================================================================
alter table public.coupons drop constraint if exists coupons_status_check;
alter table public.coupons
  add constraint coupons_status_check
  check (status in ('pending','approved','rejected','reserved','unlocked','expired','closed','removed'));

-- =====================================================================
-- 2. Permissions: restore is_admin() for RLS; revoke internal helpers
-- =====================================================================
-- RLS policies on profiles, coupons, unlocks, proofs, coin_transactions,
-- admin_actions and storage.objects invoke public.is_admin() directly.
-- 0014 revoked PUBLIC without granting back to authenticated/anon.
grant execute on function public.is_admin() to anon, authenticated;

-- Internal helpers never called by the client app.
revoke all on function public.receiver_unused_hold_count(uuid) from public, anon, authenticated;
revoke all on function public.normalize_coupon_link(text) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.guard_profile_update() from public, anon, authenticated;
revoke all on function public.is_blocked() from public, anon, authenticated;
revoke all on function public.expire_coupons() from public, anon, authenticated;
grant execute on function public.expire_coupons() to service_role;

-- Revoke legacy submit_coupon overloads if still present (app only calls the 14-arg overload).
do $$
begin
  if to_regprocedure('public.submit_coupon(text,text,text,text,text,date,text,text,text,text)') is not null then
    revoke all on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text)
      from public, anon, authenticated;
  end if;
  if to_regprocedure('public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text)') is not null then
    revoke all on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text)
      from public, anon, authenticated;
  end if;
end;
$$;

-- =====================================================================
-- 3. complete_unlock: clear any stale ad attempt on coin unlock too
--    (ad unlock already verifies server start >= 5s and deletes attempt)
-- =====================================================================
create or replace function public.complete_unlock(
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
      delete from public.unlock_attempts where coupon_id = p_coupon_id and user_id = v_uid;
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
        raise exception 'The ad completion was too early'; end if;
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
      delete from public.unlock_attempts where coupon_id = p_coupon_id and user_id = v_uid;
    elsif p_method = 'coins' then
      v_cost := 5;
      delete from public.unlock_attempts where coupon_id = p_coupon_id and user_id = v_uid;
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

-- =====================================================================
-- 4. submit_report: restore Common coupon notification + strict reason check
-- =====================================================================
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
  v_clean_reason text;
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
  if v_unlock.report_status in ('worked','failed') then raise exception 'A proof report was already submitted for this unlock'; end if;

  select * into v_coupon from public.coupons where id = v_unlock.coupon_id;

  v_clean_reason := btrim(coalesce(p_reason, ''));

  if p_report_status = 'worked' then
    if p_screenshot_path is null or p_screenshot_path not like v_uid::text || '/proofs/%' then
      raise exception 'A success screenshot is required';
    end if;
    v_clean_reason := null;
  elsif p_report_status = 'failed' then
    if v_clean_reason = '' then
      raise exception 'A failure reason is required';
    end if;
    if v_clean_reason not in ('already_used','expired','invalid_code','condition_not_met') then
      raise exception 'Choose a valid failure reason';
    end if;
    if p_screenshot_path is null or p_screenshot_path not like v_uid::text || '/proofs/%' then
      raise exception 'An error screenshot is required';
    end if;
  else
    v_clean_reason := null;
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
      v_clean_reason, nullif(btrim(coalesce(p_note,'')), ''), p_screenshot_path, p_file_hash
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

-- =====================================================================
-- 5. Admin "All coupons" RPCs (all strictly enforce public.is_admin())
-- =====================================================================

-- 5a. List all current and past coupons with search and filters.
drop function if exists public.admin_list_all_coupons(text,text);
create or replace function public.admin_list_all_coupons(
  p_search text default null,
  p_status text default 'all',
  p_kind text default 'all',
  p_tier text default 'all'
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
  coupon_kind text,
  status text,
  source text,
  where_to_use text,
  offer_type text,
  sharer_name text,
  rejection_reason text,
  unlock_count bigint,
  has_been_unlocked boolean,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_status text := lower(coalesce(nullif(btrim(p_status), ''), 'all'));
  v_kind text := lower(coalesce(nullif(btrim(p_kind), ''), 'all'));
  v_tier text := lower(coalesce(nullif(btrim(p_tier), ''), 'all'));
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  return query
    select c.id, c.brand, c.category, c.discount_text, c.min_order, c.terms,
           c.expires_on, c.has_no_expiry, c.tier, c.coupon_kind, c.status,
           c.source, c.where_to_use, c.offer_type, p.name as sharer_name,
           c.rejection_reason,
           (select count(*) from public.unlocks u where u.coupon_id = c.id) as unlock_count,
           exists(select 1 from public.unlocks u where u.coupon_id = c.id) as has_been_unlocked,
           c.created_at, c.updated_at
    from public.coupons c
    join public.profiles p on p.id = c.sharer_id
    where (v_search is null
           or c.brand ilike '%' || v_search || '%'
           or c.discount_text ilike '%' || v_search || '%'
           or c.category ilike '%' || v_search || '%'
           or c.terms ilike '%' || v_search || '%'
           or coalesce(c.where_to_use, '') ilike '%' || v_search || '%'
           or coalesce(p.name, '') ilike '%' || v_search || '%')
      and (v_status = 'all' or c.status = v_status)
      and (v_kind = 'all' or c.coupon_kind = v_kind)
      and (v_tier = 'all' or c.tier = v_tier)
    order by c.created_at desc;
end;
$$;
revoke all on function public.admin_list_all_coupons(text,text,text,text) from public;
grant execute on function public.admin_list_all_coupons(text,text,text,text) to authenticated;

-- 5b. Full history for a single coupon (unlocks, admin actions, coin transactions).
create or replace function public.admin_get_coupon_history(p_coupon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_unlocks jsonb;
  v_actions jsonb;
  v_transactions jsonb;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if not exists (select 1 from public.coupons where id = p_coupon_id) then
    raise exception 'Coupon not found';
  end if;

  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
    into v_unlocks
  from (
    select u.id,
           u.receiver_id,
           rp.name as receiver_name,
           u.method,
           u.coins_paid,
           u.report_status,
           u.decision,
           u.created_at,
           u.closed_at,
           exists (
             select 1 from public.coin_transactions ct
              where ct.unlock_id = u.id
                and ct.reason in ('Admin refund', 'Refund after admin report decision')
           ) as refunded
      from public.unlocks u
      join public.profiles rp on rp.id = u.receiver_id
     where u.coupon_id = p_coupon_id
  ) t;

  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
    into v_actions
  from (
    select a.id,
           ap.name as admin_name,
           a.action,
           a.target_id,
           a.note,
           a.created_at
      from public.admin_actions a
      join public.profiles ap on ap.id = a.admin_id
     where a.target_id = p_coupon_id
        or a.target_id in (select u.id from public.unlocks u where u.coupon_id = p_coupon_id)
  ) t;

  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
    into v_transactions
  from (
    select ct.id,
           up.name as user_name,
           ct.amount,
           ct.reason,
           ct.unlock_id,
           ct.created_at
      from public.coin_transactions ct
      join public.profiles up on up.id = ct.user_id
     where ct.unlock_id in (select u.id from public.unlocks u where u.coupon_id = p_coupon_id)
  ) t;

  return jsonb_build_object(
    'unlocks', v_unlocks,
    'admin_actions', v_actions,
    'coin_transactions', v_transactions
  );
end;
$$;
revoke all on function public.admin_get_coupon_history(uuid) from public;
grant execute on function public.admin_get_coupon_history(uuid) to authenticated;

-- 5c. Mark removed (never delete). Validates coupon exists and isn't already removed.
create or replace function public.admin_mark_coupon_removed(p_coupon_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_coupon record;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if char_length(v_reason) < 3 then raise exception 'A reason is required (at least 3 characters)'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.status = 'removed' then raise exception 'Coupon is already removed'; end if;

  update public.coupons
     set status = 'removed',
         reserved_by = null,
         reserved_until = null,
         updated_at = now()
   where id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_removed', p_coupon_id, v_reason);

  insert into public.notifications (user_id, message)
    values (v_coupon.sharer_id, 'Your coupon was removed by an admin: ' || v_reason);
end;
$$;
revoke all on function public.admin_mark_coupon_removed(uuid,text) from public;
grant execute on function public.admin_mark_coupon_removed(uuid,text) to authenticated;

-- 5d. Restore removed coupon only if never unlocked and not expired.
create or replace function public.admin_restore_coupon(p_coupon_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_coupon record;
  v_unlocked boolean;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.status <> 'removed' then raise exception 'Only removed coupons can be restored'; end if;

  select exists(select 1 from public.unlocks where coupon_id = p_coupon_id) into v_unlocked;
  if v_unlocked then raise exception 'Cannot restore: coupon was unlocked'; end if;

  if not v_coupon.has_no_expiry and v_coupon.expires_on < current_date then
    raise exception 'Cannot restore: coupon has expired';
  end if;

  update public.coupons set status = 'approved', updated_at = now() where id = p_coupon_id;
  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_restored', p_coupon_id, 'Restored to approved');
  insert into public.notifications (user_id, message)
    values (v_coupon.sharer_id, 'Your coupon was restored by an admin.');
end;
$$;
revoke all on function public.admin_restore_coupon(uuid) from public;
grant execute on function public.admin_restore_coupon(uuid) to authenticated;

-- 5e. Refund once if paid and unreported. Closes the unlock so it cannot be
--     refunded/decided twice and no longer blocks the receiver's future unlocks.
create or replace function public.admin_refund_coupon_unlock(p_unlock_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_unlock record;
  v_already boolean;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_unlock from public.unlocks where id = p_unlock_id for update;
  if not found then raise exception 'Unlock not found'; end if;
  if v_unlock.coins_paid <= 0 then raise exception 'No coins to refund'; end if;
  if v_unlock.report_status not in ('none','not_used') then raise exception 'Cannot refund: already reported'; end if;
  if v_unlock.closed_at is not null then raise exception 'Cannot refund: unlock is already closed'; end if;

  select exists(
    select 1 from public.coin_transactions
     where unlock_id = p_unlock_id
       and reason in ('Admin refund', 'Refund after admin report decision')
  ) into v_already;
  if v_already then raise exception 'Already refunded'; end if;

  update public.profiles set coin_balance = coin_balance + v_unlock.coins_paid where id = v_unlock.receiver_id;
  insert into public.coin_transactions (user_id, amount, reason, unlock_id)
    values (v_unlock.receiver_id, v_unlock.coins_paid, 'Admin refund', p_unlock_id);
  update public.unlocks
     set decision = 'admin_refunded',
         closed_at = now()
   where id = p_unlock_id;
  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_refund', p_unlock_id, 'Refunded ' || v_unlock.coins_paid::text || ' coins');
  insert into public.notifications (user_id, message)
    values (v_unlock.receiver_id, 'Admin refunded ' || v_unlock.coins_paid::text || ' coins for your coupon unlock.');
end;
$$;
revoke all on function public.admin_refund_coupon_unlock(uuid) from public;
grant execute on function public.admin_refund_coupon_unlock(uuid) to authenticated;

-- 5f. Atomic reveal + audit log for "Show code".
create or replace function public.admin_reveal_coupon_code(p_coupon_id uuid)
returns table (code text, pin text, redeem_link text, screenshot_path text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if not exists (select 1 from public.coupons where id = p_coupon_id) then
    raise exception 'Coupon not found';
  end if;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'show_code', p_coupon_id, 'Viewed coupon code from All coupons');

  return query
    select s.code, s.pin, s.redeem_link, s.screenshot_path
      from public.coupon_secrets s
     where s.coupon_id = p_coupon_id;
end;
$$;
revoke all on function public.admin_reveal_coupon_code(uuid) from public;
grant execute on function public.admin_reveal_coupon_code(uuid) to authenticated;

-- 5g. Edit coupon details with full validation and audit log.
drop function if exists public.admin_update_coupon_details(uuid,text,text,text,text);
create or replace function public.admin_update_coupon_details(
  p_coupon_id uuid,
  p_brand text,
  p_category text,
  p_discount_text text,
  p_min_order text,
  p_terms text,
  p_where_to_use text,
  p_source text,
  p_offer_type text,
  p_expires_on date,
  p_has_no_expiry boolean
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_coupon record;
  v_brand text;
  v_category text;
  v_discount text;
  v_min_order text;
  v_terms text;
  v_where_to_use text;
  v_expires date;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;

  v_brand := btrim(regexp_replace(coalesce(p_brand, ''), '\s+', ' ', 'g'));
  v_category := btrim(coalesce(p_category, ''));
  v_discount := btrim(regexp_replace(coalesce(p_discount_text, ''), '\s+', ' ', 'g'));
  v_min_order := nullif(btrim(regexp_replace(coalesce(p_min_order, ''), '\s+', ' ', 'g')), '');
  v_terms := btrim(regexp_replace(coalesce(p_terms, ''), '\s+', ' ', 'g'));
  v_where_to_use := btrim(regexp_replace(coalesce(p_where_to_use, ''), '\s+', ' ', 'g'));
  v_expires := case when coalesce(p_has_no_expiry, false) then null else p_expires_on end;

  if char_length(v_brand) < 2 or char_length(v_brand) > 80 then raise exception 'Brand must be 2 to 80 characters'; end if;
  if v_category = '' or char_length(v_category) > 40 then raise exception 'Choose a valid category'; end if;
  if char_length(v_discount) < 2 or char_length(v_discount) > 120 then raise exception 'Offer details must be 2 to 120 characters'; end if;
  if v_min_order is not null and char_length(v_min_order) > 120 then raise exception 'Minimum order is too long'; end if;
  if char_length(v_terms) < 10 or char_length(v_terms) > 2000 then raise exception 'Terms must be 10 to 2000 characters'; end if;
  if char_length(v_where_to_use) < 2 or char_length(v_where_to_use) > 200 then raise exception 'Where to use must be 2 to 200 characters'; end if;
  if p_source is not null and p_source not in ('Google Pay','PhonePe','Paytm','Amazon','Brand/Store','Other') then
    raise exception 'Choose a valid source';
  end if;
  if p_offer_type is not null and p_offer_type not in ('Discount','Fixed price','Free item') then
    raise exception 'Choose a valid offer type';
  end if;
  if not coalesce(p_has_no_expiry, false) and v_expires is null then
    raise exception 'Provide an expiry date or choose No expiry';
  end if;

  update public.coupons
     set brand = v_brand,
         category = v_category,
         discount_text = v_discount,
         min_order = v_min_order,
         terms = v_terms,
         where_to_use = v_where_to_use,
         source = p_source,
         offer_type = p_offer_type,
         has_no_expiry = coalesce(p_has_no_expiry, false),
         expires_on = v_expires,
         updated_at = now()
   where id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_edited', p_coupon_id, 'Updated details for ' || v_brand);
end;
$$;
revoke all on function public.admin_update_coupon_details(uuid,text,text,text,text,text,text,text,text,date,boolean) from public;
grant execute on function public.admin_update_coupon_details(uuid,text,text,text,text,text,text,text,text,date,boolean) to authenticated;

commit;
