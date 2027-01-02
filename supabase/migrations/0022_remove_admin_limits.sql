-- CouponLoop: Remove daily upload and auto-fill limits for admins.
-- Regular users keep the 5/day upload limit and 10/day auto-fill limit.
-- Note: Gemini API provider-side free-tier rate limits still apply.
-- Run after 0021_duplicate_protection_hardening.sql.

begin;

-- 1. Skip the 5/day upload limit in submit_coupon when the caller is an unblocked admin.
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

  -- Daily upload limit applies to regular users; unblocked admins have no limit.
  if not public.is_admin() then
    select count(*) into v_upload_count from public.coupons
     where sharer_id = v_uid and created_at >= date_trunc('day',now())
       and created_at < date_trunc('day',now()) + interval '1 day';
    if v_upload_count >= 5 then raise exception 'Daily upload limit reached'; end if;
  end if;

  v_hash := encode(digest(v_brand_key || '|' || v_code, 'sha256'), 'hex');
  v_locks := array[hashtextextended('code:' || v_brand_key || '|' || v_code, 0)];
  if v_link_key is not null then
    v_locks := array_append(v_locks, hashtextextended('link:' || v_link_key, 0));
  end if;
  select array_agg(lock_id order by lock_id) into v_locks from unnest(v_locks) as lock_id;
  foreach v_lock in array v_locks loop perform pg_advisory_xact_lock(v_lock); end loop;

  if exists (
    select 1 from public.coupons c join public.coupon_secrets s on s.coupon_id = c.id
    where lower(regexp_replace(btrim(c.brand), '\s+', '', 'g')) = v_brand_key
      and upper(regexp_replace(btrim(s.code), '\s+', '', 'g')) = v_code
  ) or exists (select 1 from public.coupons where code_hash = v_hash) then
    raise exception 'This coupon is already on CouponLoop.';
  end if;

  if v_link_key is not null and exists (
    select 1 from public.coupon_secrets s join public.coupons c on c.id = s.coupon_id
    where c.status in ('pending','approved','needs_update','reserved','unlocked')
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

-- 2. Skip the 10/day Gemini auto-fill quota for unblocked admins.
create or replace function public.consume_autofill_quota(
  p_user_id uuid,
  p_limit integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 50));
  v_profile record;
  v_new_count integer;
begin
  if p_user_id is null then
    return jsonb_build_object('allowed', false, 'reason', 'unauthorized', 'used', 0, 'remaining', 0, 'limit', v_limit);
  end if;

  select id, role, is_blocked into v_profile
  from public.profiles
  where id = p_user_id;

  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'profile_not_found', 'used', 0, 'remaining', 0, 'limit', v_limit);
  end if;

  if v_profile.is_blocked then
    return jsonb_build_object('allowed', false, 'reason', 'blocked', 'used', 0, 'remaining', 0, 'limit', v_limit);
  end if;

  -- Unblocked admins have no daily auto-fill limit (still increment counter for visibility).
  if v_profile.role = 'admin' then
    insert into public.autofill_usage (user_id, usage_date, count)
    values (p_user_id, v_today, 1)
    on conflict (user_id, usage_date) do update
      set count = public.autofill_usage.count + 1
    returning count into v_new_count;

    return jsonb_build_object(
      'allowed', true,
      'unlimited', true,
      'used', v_new_count,
      'remaining', null,
      'limit', null
    );
  end if;

  insert into public.autofill_usage (user_id, usage_date, count)
  values (p_user_id, v_today, 1)
  on conflict (user_id, usage_date) do update
    set count = public.autofill_usage.count + 1
  where public.autofill_usage.count < v_limit
  returning count into v_new_count;

  if not found then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'limit_reached',
      'used', v_limit,
      'remaining', 0,
      'limit', v_limit
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'unlimited', false,
    'used', v_new_count,
    'remaining', greatest(0, v_limit - v_new_count),
    'limit', v_limit
  );
end;
$$;

revoke all on function public.consume_autofill_quota(uuid,integer) from public, anon, authenticated;
grant execute on function public.consume_autofill_quota(uuid,integer) to service_role;

commit;
