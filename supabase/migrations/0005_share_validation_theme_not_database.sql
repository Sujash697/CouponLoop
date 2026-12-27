-- CouponLoop: whitespace/trim validation update for submit_coupon.
-- Theme changes are browser-only and do not belong in this migration.
-- Run after the 0001-0004 migrations have succeeded.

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
  v_category text;
  v_discount text;
  v_min_order text;
  v_terms text;
  v_pin text;
  v_redeem_link text;
  v_where_to_use text;
  v_coupon_id uuid;
  v_upload_count integer;
  v_profile record;
begin
  if v_uid is null then raise exception 'Sign in to share a coupon'; end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;

  v_brand := btrim(regexp_replace(p_brand, '\s+', ' ', 'g'));
  v_category := btrim(p_category);
  v_discount := btrim(regexp_replace(p_discount_text, '\s+', ' ', 'g'));
  v_min_order := nullif(btrim(regexp_replace(coalesce(p_min_order, ''), '\s+', ' ', 'g')), '');
  v_terms := btrim(regexp_replace(p_terms, '\s+', ' ', 'g'));
  v_code := upper(btrim(regexp_replace(p_code, '\s+', '', 'g')));
  v_pin := nullif(btrim(p_pin), '');
  v_redeem_link := nullif(btrim(p_redeem_link), '');
  v_where_to_use := btrim(regexp_replace(p_where_to_use, '\s+', ' ', 'g'));

  if char_length(v_brand) < 2 or char_length(v_brand) > 80 then
    raise exception 'Brand must contain 2 to 80 characters and cannot be blank';
  end if;
  if v_category = '' or char_length(v_category) > 40 then
    raise exception 'Choose a valid category';
  end if;
  if char_length(v_discount) < 2 or char_length(v_discount) > 120 then
    raise exception 'What you get must contain 2 to 120 characters and cannot be blank';
  end if;
  if v_min_order is not null and char_length(v_min_order) > 120 then
    raise exception 'Minimum order is too long';
  end if;
  if char_length(v_terms) < 10 or char_length(v_terms) > 2000 then
    raise exception 'Terms must contain 10 to 2000 characters and cannot be blank';
  end if;
  if p_expires_on is null or p_expires_on <= current_date then
    raise exception 'Expiry date must be in the future';
  end if;
  if char_length(v_code) < 4 or char_length(v_code) > 200 then
    raise exception 'Coupon code must contain 4 to 200 characters and cannot be blank';
  end if;
  if p_source not in ('Google Pay','PhonePe','Paytm','Amazon','Brand/Store','Other') then
    raise exception 'Choose a valid source';
  end if;
  if char_length(v_where_to_use) < 2 or char_length(v_where_to_use) > 200 then
    raise exception 'Where to use must contain 2 to 200 characters and cannot be blank';
  end if;
  if p_offer_type not in ('Discount','Fixed price','Free item') then
    raise exception 'Choose a valid offer type';
  end if;
  if v_pin is not null and char_length(v_pin) > 100 then
    raise exception 'PIN is too long';
  end if;
  if v_redeem_link is not null and char_length(v_redeem_link) > 500 then
    raise exception 'Redemption link is too long';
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
    v_uid, v_brand, v_category, v_discount, v_min_order, v_terms,
    p_expires_on, 'normal', 'pending', v_hash,
    p_source, v_where_to_use, p_offer_type
  ) returning id into v_coupon_id;

  insert into public.coupon_secrets (coupon_id, code, pin, redeem_link, screenshot_path)
  values (v_coupon_id, v_code, v_pin, v_redeem_link, p_screenshot_path);

  insert into public.notifications (user_id, message)
  values (v_uid, 'Your coupon was submitted for review.');

  return v_coupon_id;
end;
$$;

revoke all on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text) from public;
grant execute on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text) to authenticated;
