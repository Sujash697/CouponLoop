-- CouponLoop: Automatic cover photos (private until approved, deleted when expired/closed/removed).
-- Run after 0022_remove_admin_limits.sql. Never deletes existing data.

begin;

-- 1. Track public cover path on coupons and private pending cover path in coupon_secrets.
alter table public.coupons
  add column if not exists cover_path text;

alter table public.coupon_secrets
  add column if not exists pending_cover_path text;

-- 2. Create public bucket for approved cover photos only (full screenshots stay private).
insert into storage.buckets (id, name, public)
values ('coupon-covers', 'coupon-covers', true)
on conflict (id) do update set public = true;

drop policy if exists "coupon_covers public read" on storage.objects;
create policy "coupon_covers public read" on storage.objects
  for select using (bucket_id = 'coupon-covers');

drop policy if exists "coupon_covers admin insert" on storage.objects;
create policy "coupon_covers admin insert" on storage.objects
  for insert with check (bucket_id = 'coupon-covers' and public.is_admin());

drop policy if exists "coupon_covers admin update" on storage.objects;
create policy "coupon_covers admin update" on storage.objects
  for update using (bucket_id = 'coupon-covers' and public.is_admin())
  with check (bucket_id = 'coupon-covers' and public.is_admin());

drop policy if exists "coupon_covers admin delete" on storage.objects;
create policy "coupon_covers admin delete" on storage.objects
  for delete using (bucket_id = 'coupon-covers' and public.is_admin());

-- 3. Always clear public cover_path when a coupon expires, closes, or is removed.
create or replace function public.clear_cover_on_inactive_status()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status in ('expired', 'closed', 'removed', 'rejected') then
    new.cover_path := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_clear_cover_on_inactive_status on public.coupons;
create trigger trg_clear_cover_on_inactive_status
  before update of status on public.coupons
  for each row
  execute function public.clear_cover_on_inactive_status();

revoke all on function public.clear_cover_on_inactive_status() from public, anon, authenticated;

-- 4. Expose cover_path (public, approved only) in public feed & preview RPCs.
drop function if exists public.list_coupons(text,text,text,integer,integer,text);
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
  coupon_kind text,
  cover_path text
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
         c.created_at, c.reserved_until, c.coupon_kind, c.cover_path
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
  coupon_kind text,
  cover_path text
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.min_order,
         c.terms, c.expires_on, c.has_no_expiry, c.tier, c.status,
         c.source, c.where_to_use, c.offer_type, c.coupon_kind, c.cover_path
  from public.coupons c
  where c.id = p_coupon_id
    and c.status = 'approved'
    and (c.has_no_expiry or c.expires_on >= current_date)
    and (auth.uid() is null or c.sharer_id <> auth.uid())
  limit 1;
$$;
revoke all on function public.public_coupon_preview(uuid) from public;
grant execute on function public.public_coupon_preview(uuid) to anon, authenticated;

-- 5. Expose pending_cover_path in admin pending review queue.
drop function if exists public.admin_list_pending_coupons();
create function public.admin_list_pending_coupons()
returns table (
  id uuid, brand text, category text, discount_text text, min_order text, terms text,
  expires_on date, has_no_expiry boolean, status text, sharer_name text,
  screenshot_path text, code text, pin text, redeem_link text, source text,
  where_to_use text, offer_type text, created_at timestamptz, coupon_kind text,
  pending_cover_path text
)
language sql security definer set search_path = public stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.min_order, c.terms,
         c.expires_on, c.has_no_expiry, c.status, p.name,
         s.screenshot_path, s.code, s.pin, s.redeem_link,
         c.source, c.where_to_use, c.offer_type, c.created_at, c.coupon_kind,
         s.pending_cover_path
  from public.coupons c
  join public.profiles p on p.id = c.sharer_id
  join public.coupon_secrets s on s.coupon_id = c.id
  where public.is_admin() and c.status = 'pending'
  order by c.created_at asc;
$$;
revoke all on function public.admin_list_pending_coupons() from public;
grant execute on function public.admin_list_pending_coupons() to authenticated;

-- 6. Expose cover_path, pending_cover_path, and screenshot_path (admin-only) in All coupons.
drop function if exists public.admin_list_all_coupons(text,text,text,text);
create function public.admin_list_all_coupons(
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
  updated_at timestamptz,
  cover_path text,
  pending_cover_path text,
  screenshot_path text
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
           c.created_at, c.updated_at,
           c.cover_path, s.pending_cover_path, s.screenshot_path
    from public.coupons c
    join public.profiles p on p.id = c.sharer_id
    left join public.coupon_secrets s on s.coupon_id = c.id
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

-- 7. Sharer attaches private cropped cover to their own pending/needs_update coupon.
create or replace function public.set_my_pending_cover(
  p_coupon_id uuid,
  p_pending_cover_path text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_coupon record;
  v_path text := nullif(btrim(coalesce(p_pending_cover_path, '')), '');
begin
  if v_uid is null then raise exception 'Sign in required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.sharer_id <> v_uid then raise exception 'You can only update your own coupon'; end if;
  if v_coupon.status not in ('pending', 'needs_update') then
    raise exception 'Cover can only be attached before approval';
  end if;

  if v_path is not null and (
    v_path not like v_uid::text || '/covers/%'
    or v_path ~ '\.\.'
    or v_path !~ '\.(jpg|jpeg|png|webp)$'
  ) then
    raise exception 'Invalid cover path';
  end if;

  update public.coupon_secrets
     set pending_cover_path = v_path
   where coupon_id = p_coupon_id;
end;
$$;
revoke all on function public.set_my_pending_cover(uuid,text) from public;
grant execute on function public.set_my_pending_cover(uuid,text) to authenticated;

-- 8. Admin RPCs for pending cover, approved cover upload/replace, and cover removal.
create or replace function public.admin_set_pending_cover(
  p_coupon_id uuid,
  p_pending_cover_path text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
  v_path text := nullif(btrim(coalesce(p_pending_cover_path, '')), '');
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;

  if v_path is not null and (
    v_path !~ '^[0-9a-f-]+/covers/[0-9a-f-]+\.(jpg|jpeg|png|webp)$'
    or v_path ~ '\.\.'
  ) then
    raise exception 'Invalid cover path';
  end if;

  update public.coupon_secrets
     set pending_cover_path = v_path
   where coupon_id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (
      auth.uid(),
      case when v_path is null then 'coupon_pending_cover_removed' else 'coupon_pending_cover_updated' end,
      p_coupon_id,
      null
    );
end;
$$;
revoke all on function public.admin_set_pending_cover(uuid,text) from public;
grant execute on function public.admin_set_pending_cover(uuid,text) to authenticated;

create or replace function public.admin_set_coupon_cover(
  p_coupon_id uuid,
  p_cover_path text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
  v_old_path text;
  v_path text := nullif(btrim(coalesce(p_cover_path, '')), '');
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.status <> 'approved' then
    raise exception 'Public covers can only be set on approved coupons';
  end if;
  if v_path is null or v_path not like p_coupon_id::text || '/%' or v_path ~ '\.\.' or v_path !~ '\.(jpg|jpeg|png|webp)$' then
    raise exception 'Invalid public cover path';
  end if;

  v_old_path := v_coupon.cover_path;

  update public.coupons
     set cover_path = v_path,
         updated_at = now()
   where id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_cover_updated', p_coupon_id, null);

  return v_old_path;
end;
$$;
revoke all on function public.admin_set_coupon_cover(uuid,text) from public;
grant execute on function public.admin_set_coupon_cover(uuid,text) to authenticated;

create or replace function public.admin_remove_coupon_cover(p_coupon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
  v_pending text;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;

  select pending_cover_path into v_pending
    from public.coupon_secrets
   where coupon_id = p_coupon_id;

  update public.coupons
     set cover_path = null,
         updated_at = now()
   where id = p_coupon_id;

  update public.coupon_secrets
     set pending_cover_path = null
   where coupon_id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_cover_removed', p_coupon_id, null);

  return jsonb_build_object(
    'cover_path', v_coupon.cover_path,
    'pending_cover_path', v_pending
  );
end;
$$;
revoke all on function public.admin_remove_coupon_cover(uuid) from public;
grant execute on function public.admin_remove_coupon_cover(uuid) to authenticated;

commit;
