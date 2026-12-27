-- CouponLoop Phase 3: source, where-to-use and offer-type fields.
-- Run this after 0001 and 0002 have succeeded.
-- Review this file before running it in Supabase SQL Editor.

alter table public.coupons
  add column if not exists source text,
  add column if not exists where_to_use text,
  add column if not exists offer_type text;

alter table public.coupons
  drop constraint if exists coupons_source_check,
  drop constraint if exists coupons_offer_type_check;

alter table public.coupons
  add constraint coupons_source_check
    check (source is null or source in ('Google Pay','PhonePe','Paytm','Amazon','Brand/Store','Other')),
  add constraint coupons_offer_type_check
    check (offer_type is null or offer_type in ('Discount','Fixed price','Free item'));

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
  p_offer_type text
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
  v_coupon_id uuid;
  v_upload_count integer;
  v_profile record;
begin
  if v_uid is null then raise exception 'Sign in to share a coupon'; end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;

  v_brand := regexp_replace(trim(p_brand), '\s+', ' ', 'g');
  v_code := upper(regexp_replace(trim(p_code), '\s+', '', 'g'));

  if char_length(v_brand) < 2 or char_length(v_brand) > 80 then
    raise exception 'Brand must be 2 to 80 characters';
  end if;
  if char_length(coalesce(p_category, '')) > 40 then raise exception 'Invalid category'; end if;
  if char_length(coalesce(p_discount_text, '')) < 2 or char_length(p_discount_text) > 120 then
    raise exception 'Enter valid offer details';
  end if;
  if char_length(coalesce(p_terms, '')) < 10 or char_length(p_terms) > 2000 then
    raise exception 'Terms must be 10 to 2000 characters';
  end if;
  if p_expires_on is null or p_expires_on <= current_date then
    raise exception 'Expiry date must be in the future';
  end if;
  if char_length(v_code) < 4 or char_length(v_code) > 200 then
    raise exception 'Enter a valid coupon code';
  end if;
  if p_source not in ('Google Pay','PhonePe','Paytm','Amazon','Brand/Store','Other') then
    raise exception 'Invalid source';
  end if;
  if char_length(coalesce(p_where_to_use, '')) < 2 or char_length(p_where_to_use) > 200 then
    raise exception 'Enter where the coupon can be used';
  end if;
  if p_offer_type not in ('Discount','Fixed price','Free item') then
    raise exception 'Invalid offer type';
  end if;
  if p_screenshot_path is null
     or p_screenshot_path not like v_uid::text || '/%'
     or p_screenshot_path !~ '\.(jpg|jpeg|png|webp)$' then
    raise exception 'Invalid screenshot path';
  end if;

  select count(*) into v_upload_count
  from public.coupons
  where sharer_id = v_uid
    and created_at >= date_trunc('day', now())
    and created_at < date_trunc('day', now()) + interval '1 day';
  if v_upload_count >= 5 then raise exception 'Daily upload limit reached'; end if;

  v_hash := encode(digest(lower(v_brand) || '|' || v_code, 'sha256'), 'hex');
  if exists (select 1 from public.coupons where code_hash = v_hash) then
    raise exception 'This coupon code has already been submitted';
  end if;

  insert into public.coupons (
    sharer_id, brand, category, discount_text, min_order, terms,
    expires_on, tier, status, code_hash, source, where_to_use, offer_type
  ) values (
    v_uid, v_brand, p_category, trim(p_discount_text),
    nullif(trim(coalesce(p_min_order, '')), ''), trim(p_terms),
    p_expires_on, 'normal', 'pending', v_hash,
    p_source, trim(p_where_to_use), p_offer_type
  ) returning id into v_coupon_id;

  insert into public.coupon_secrets (coupon_id, code, pin, redeem_link, screenshot_path)
  values (
    v_coupon_id, trim(p_code), nullif(trim(coalesce(p_pin, '')), ''),
    nullif(trim(coalesce(p_redeem_link, '')), ''), p_screenshot_path
  );

  insert into public.notifications (user_id, message)
  values (v_uid, 'Your coupon was submitted for review.');

  return v_coupon_id;
end;
$$;

revoke all on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text) from public;
grant execute on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text) to authenticated;

create or replace function public.admin_list_pending_coupons()
returns table (
  id uuid,
  brand text,
  category text,
  discount_text text,
  min_order text,
  terms text,
  expires_on date,
  status text,
  sharer_name text,
  screenshot_path text,
  code text,
  pin text,
  redeem_link text,
  source text,
  where_to_use text,
  offer_type text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.min_order, c.terms,
         c.expires_on, c.status, p.name, s.screenshot_path, s.code, s.pin,
         s.redeem_link, c.source, c.where_to_use, c.offer_type, c.created_at
  from public.coupons c
  join public.profiles p on p.id = c.sharer_id
  join public.coupon_secrets s on s.coupon_id = c.id
  where public.is_admin()
    and c.status = 'pending'
  order by c.created_at asc;
$$;

revoke all on function public.admin_list_pending_coupons() from public;
grant execute on function public.admin_list_pending_coupons() to authenticated;
