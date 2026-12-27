-- CouponLoop Phase 3: coupon submission and admin review RPCs.
-- Run in Supabase SQL Editor.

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
  p_screenshot_path text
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
  if v_uid is null then
    raise exception 'Sign in to share a coupon';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    raise exception 'Profile not found';
  end if;
  if v_profile.is_blocked then
    raise exception 'This account is blocked';
  end if;

  v_brand := regexp_replace(trim(p_brand), '\s+', ' ', 'g');
  v_code := upper(regexp_replace(trim(p_code), '\s+', '', 'g'));

  if char_length(v_brand) < 2 or char_length(v_brand) > 80 then
    raise exception 'Brand must be 2 to 80 characters';
  end if;
  if char_length(coalesce(p_category, '')) > 40 then
    raise exception 'Invalid category';
  end if;
  if char_length(coalesce(p_discount_text, '')) < 2 or char_length(p_discount_text) > 120 then
    raise exception 'Enter a valid discount';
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
  if char_length(coalesce(p_redeem_link, '')) > 500 then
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

  if v_upload_count >= 5 then
    raise exception 'Daily upload limit reached';
  end if;

  v_hash := encode(digest(lower(v_brand) || '|' || v_code, 'sha256'), 'hex');

  if exists (
    select 1 from public.coupons
    where code_hash = v_hash
  ) then
    raise exception 'This coupon code has already been submitted';
  end if;

  insert into public.coupons (
    sharer_id, brand, category, discount_text, min_order, terms,
    expires_on, tier, status, code_hash
  ) values (
    v_uid, v_brand, p_category, trim(p_discount_text),
    nullif(trim(coalesce(p_min_order, '')), ''), trim(p_terms),
    p_expires_on, 'normal', 'pending', v_hash
  )
  returning id into v_coupon_id;

  insert into public.coupon_secrets (
    coupon_id, code, pin, redeem_link, screenshot_path
  ) values (
    v_coupon_id, trim(p_code), nullif(trim(coalesce(p_pin, '')), ''),
    nullif(trim(coalesce(p_redeem_link, '')), ''), p_screenshot_path
  );

  insert into public.notifications (user_id, message)
  values (v_uid, 'Your coupon was submitted for review.');

  return v_coupon_id;
end;
$$;

revoke all on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text) from public;
grant execute on function public.submit_coupon(text,text,text,text,text,date,text,text,text,text) to authenticated;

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
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.min_order, c.terms,
         c.expires_on, c.status, p.name, s.screenshot_path, s.code, s.pin,
         s.redeem_link, c.created_at
  from public.coupons c
  join public.profiles p on p.id = c.sharer_id
  join public.coupon_secrets s on s.coupon_id = c.id
  where public.is_admin()
    and c.status = 'pending'
  order by c.created_at asc;
$$;

revoke all on function public.admin_list_pending_coupons() from public;
grant execute on function public.admin_list_pending_coupons() to authenticated;

create or replace function public.admin_review_coupon(
  p_coupon_id uuid,
  p_decision text,
  p_tier text default 'normal',
  p_rejection_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  if p_decision not in ('approved','rejected') then
    raise exception 'Invalid decision';
  end if;
  if p_decision = 'approved' and p_tier not in ('normal','premium') then
    raise exception 'Invalid coupon tier';
  end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then
    raise exception 'Coupon not found';
  end if;
  if v_coupon.status <> 'pending' then
    raise exception 'Coupon was already reviewed';
  end if;
  if p_decision = 'rejected' and char_length(coalesce(p_rejection_reason, '')) < 3 then
    raise exception 'A rejection reason is required';
  end if;

  update public.coupons
  set status = p_decision,
      tier = case when p_decision = 'approved' then p_tier else tier end,
      rejection_reason = case when p_decision = 'rejected' then p_rejection_reason else null end,
      updated_at = now()
  where id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
  values (auth.uid(), 'coupon_' || p_decision, p_coupon_id,
          case when p_decision = 'rejected' then p_rejection_reason else 'tier=' || p_tier end);

  insert into public.notifications (user_id, message)
  values (
    v_coupon.sharer_id,
    case
      when p_decision = 'approved' then 'Your coupon was approved and is now checked for listing.'
      else 'Your coupon was rejected: ' || p_rejection_reason
    end
  );
end;
$$;

revoke all on function public.admin_review_coupon(uuid,text,text,text) from public;
grant execute on function public.admin_review_coupon(uuid,text,text,text) to authenticated;
