-- CouponLoop: Harden duplicate coupon protection.
-- Fixes gaps found during duplicate-check audit:
--   1. normalize_coupon_link ignores http:// vs https:// and leading www.
--   2. submit_coupon includes 'needs_update' in the redemption-link duplicate check.
--   3. admin_update_coupon_details recomputes code_hash when brand is changed
--      (with advisory lock and duplicate check so hashes never go stale or collide).
-- Run after 0020_coupon_needs_update.sql.

begin;

-- 1. Normalize scheme (http/https) and leading www. while keeping bare home pages as null.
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
  v_url := regexp_replace(v_url, '^https?://', '');
  v_url := regexp_replace(v_url, '^www\.', '');
  v_base := split_part(v_url, '?', 1);
  v_query := case when position('?' in v_url) > 0 then split_part(v_url, '?', 2) else '' end;

  -- Bare domain home pages (e.g. puma.com or puma.com/) are allowed to repeat.
  if v_base ~ '^[^/]+/?$' then return null; end if;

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
revoke all on function public.normalize_coupon_link(text) from public, anon, authenticated;

-- 2. Include 'needs_update' in submit_coupon's redemption-link duplicate check.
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

-- 3. Keep code_hash in sync when admin edits a coupon's brand.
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
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_coupon record;
  v_brand text;
  v_brand_key text;
  v_category text;
  v_discount text;
  v_min_order text;
  v_terms text;
  v_where_to_use text;
  v_expires date;
  v_code text;
  v_hash text;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;

  v_brand := btrim(regexp_replace(coalesce(p_brand, ''), '\s+', ' ', 'g'));
  v_brand_key := lower(regexp_replace(v_brand, '\s+', '', 'g'));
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

  select upper(regexp_replace(btrim(code), '\s+', '', 'g'))
    into v_code
    from public.coupon_secrets
   where coupon_id = p_coupon_id;

  v_hash := v_coupon.code_hash;
  if v_code is not null then
    v_hash := encode(digest(v_brand_key || '|' || v_code, 'sha256'), 'hex');
    perform pg_advisory_xact_lock(hashtextextended('code:' || v_brand_key || '|' || v_code, 0));
    if exists (
      select 1 from public.coupons c join public.coupon_secrets s on s.coupon_id = c.id
      where c.id <> p_coupon_id
        and lower(regexp_replace(btrim(c.brand), '\s+', '', 'g')) = v_brand_key
        and upper(regexp_replace(btrim(s.code), '\s+', '', 'g')) = v_code
    ) or exists (
      select 1 from public.coupons where id <> p_coupon_id and code_hash = v_hash
    ) then
      raise exception 'Another coupon already exists with this brand and code.';
    end if;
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
         code_hash = v_hash,
         updated_at = now()
   where id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_edited', p_coupon_id, 'Updated details for ' || v_brand);
end;
$$;
revoke all on function public.admin_update_coupon_details(uuid,text,text,text,text,text,text,text,text,date,boolean) from public;
grant execute on function public.admin_update_coupon_details(uuid,text,text,text,text,text,text,text,text,date,boolean) to authenticated;

commit;
