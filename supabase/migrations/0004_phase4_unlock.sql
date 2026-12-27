-- CouponLoop Phase 4: live feed, reservations, unlock and test-ad completion.
-- Run after 0001, 0002 and 0003 have succeeded.
-- Review before running.

create or replace function public.list_coupons(
  p_search text default null,
  p_category text default null,
  p_tier text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  brand text,
  category text,
  discount_text text,
  min_order text,
  terms text,
  expires_on date,
  tier text,
  status text,
  source text,
  where_to_use text,
  offer_type text,
  sharer_name text,
  created_at timestamptz,
  reserved_until timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.min_order,
         c.terms, c.expires_on, c.tier, c.status, c.source,
         c.where_to_use, c.offer_type, p.name, c.created_at, c.reserved_until
  from public.coupons c
  join public.profiles p on p.id = c.sharer_id
  where c.status = 'approved'
    and c.expires_on >= current_date
    and c.sharer_id <> auth.uid()
    and (p_search is null or (
      c.brand ilike '%' || p_search || '%'
      or c.discount_text ilike '%' || p_search || '%'
      or c.category ilike '%' || p_search || '%'
      or c.terms ilike '%' || p_search || '%'
    ))
    and (p_category is null or p_category = 'all' or c.category = p_category)
    and (p_tier is null or p_tier = 'all' or c.tier = p_tier)
  order by c.created_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 50))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.list_coupons(text,text,text,integer,integer) from public;
grant execute on function public.list_coupons(text,text,text,integer,integer) to authenticated;

create or replace function public.start_unlock(p_coupon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_coupon record;
  v_reserved_until timestamptz;
  v_hold_count integer;
begin
  if v_uid is null then raise exception 'Sign in to unlock a coupon'; end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;

  select * into v_coupon
  from public.coupons
  where id = p_coupon_id
  for update;

  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.expires_on < current_date then
    update public.coupons set status = 'expired', reserved_by = null, reserved_until = null, updated_at = now() where id = p_coupon_id;
    raise exception 'This coupon has expired';
  end if;
  if v_coupon.sharer_id = v_uid then raise exception 'You cannot unlock your own coupon'; end if;
  if v_coupon.status <> 'approved' then
    if v_coupon.status = 'reserved' and v_coupon.reserved_until > now() then
      raise exception 'Someone is unlocking this coupon';
    end if;
    if v_coupon.status = 'reserved' and v_coupon.reserved_until <= now() then
      update public.coupons set status = 'approved', reserved_by = null, reserved_until = null, updated_at = now() where id = p_coupon_id;
      select * into v_coupon from public.coupons where id = p_coupon_id;
    else
      raise exception 'This coupon is no longer available';
    end if;
  end if;

  select count(*) into v_hold_count
  from public.unlocks u
  join public.coupons c on c.id = u.coupon_id
  where u.receiver_id = v_uid
    and u.closed_at is null
    and u.report_status in ('none','not_used')
    and c.expires_on >= current_date;
  if v_hold_count >= 2 then raise exception 'You already hold 2 unused coupons'; end if;

  v_reserved_until := now() + interval '2 minutes';
  update public.coupons
  set status = 'reserved', reserved_by = v_uid,
      reserved_until = v_reserved_until, updated_at = now()
  where id = p_coupon_id;

  return jsonb_build_object(
    'coupon_id', p_coupon_id,
    'reserved_until', v_reserved_until,
    'tier', v_coupon.tier
  );
end;
$$;

revoke all on function public.start_unlock(uuid) from public;
grant execute on function public.start_unlock(uuid) to authenticated;

create or replace function public.cancel_unlock(p_coupon_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in'; end if;
  update public.coupons
  set status = 'approved', reserved_by = null, reserved_until = null, updated_at = now()
  where id = p_coupon_id
    and reserved_by = v_uid
    and status = 'reserved';
end;
$$;

revoke all on function public.cancel_unlock(uuid) from public;
grant execute on function public.cancel_unlock(uuid) to authenticated;

create or replace function public.complete_unlock(
  p_coupon_id uuid,
  p_method text,
  p_ad_completed boolean default false,
  p_ad_wait_seconds integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_coupon record;
  v_unlock_id uuid;
  v_cost integer;
begin
  if v_uid is null then raise exception 'Sign in to unlock a coupon'; end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;

  select * into v_coupon
  from public.coupons
  where id = p_coupon_id
  for update;

  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.status <> 'reserved' or v_coupon.reserved_by <> v_uid then
    raise exception 'This coupon is not reserved for you';
  end if;
  if v_coupon.reserved_until <= now() then
    update public.coupons set status = 'approved', reserved_by = null, reserved_until = null, updated_at = now() where id = p_coupon_id;
    raise exception 'The 2-minute reservation expired';
  end if;

  if v_coupon.tier = 'premium' then
    if p_method <> 'coins' then raise exception 'Premium coupons require coins'; end if;
    v_cost := 50;
  else
    if p_method = 'coins' then v_cost := 5;
    elsif p_method = 'ad' then
      v_cost := 0;
      if not p_ad_completed then raise exception 'The ad must finish before unlocking'; end if;
      if p_ad_wait_seconds < 3 then raise exception 'The ad completion was too early'; end if;
    else raise exception 'Invalid unlock method'; end if;
  end if;

  if v_cost > v_profile.coin_balance then raise exception 'Not enough coins'; end if;

  if v_cost > 0 then
    update public.profiles
    set coin_balance = coin_balance - v_cost
    where id = v_uid;
  end if;

  insert into public.unlocks (
    coupon_id, receiver_id, method, coins_paid, report_status, created_at
  ) values (
    p_coupon_id, v_uid, p_method, v_cost, 'none', now()
  ) returning id into v_unlock_id;

  if v_cost > 0 then
    insert into public.coin_transactions (user_id, amount, reason, unlock_id)
    values (v_uid, -v_cost, 'Coupon unlock', v_unlock_id);
  end if;

  update public.coupons
  set status = 'unlocked', reserved_by = null, reserved_until = null, updated_at = now()
  where id = p_coupon_id;

  insert into public.notifications (user_id, message)
  values (v_uid, 'Coupon unlocked. Please use it and report the result.');

  return v_unlock_id;
end;
$$;

revoke all on function public.complete_unlock(uuid,text,boolean,integer) from public;
grant execute on function public.complete_unlock(uuid,text,boolean,integer) to authenticated;

create or replace function public.get_my_coupon_secret(p_coupon_id uuid)
returns table(code text, pin text, redeem_link text, screenshot_path text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in'; end if;
  if not exists (
    select 1 from public.unlocks u
    where u.coupon_id = p_coupon_id
      and u.receiver_id = v_uid
      and u.closed_at is null
  ) then
    raise exception 'Only the user who unlocked this coupon can read it';
  end if;

  return query
    select s.code, s.pin, s.redeem_link, s.screenshot_path
    from public.coupon_secrets s
    where s.coupon_id = p_coupon_id;
end;
$$;

revoke all on function public.get_my_coupon_secret(uuid) from public;
grant execute on function public.get_my_coupon_secret(uuid) to authenticated;

create or replace function public.expire_coupons()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.coupons
  set status = 'expired', reserved_by = null, reserved_until = null, updated_at = now()
  where expires_on < current_date
    and status in ('pending','approved','reserved');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.expire_coupons() from public;
grant execute on function public.expire_coupons() to authenticated;
