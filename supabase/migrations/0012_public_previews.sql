-- Public read-only coupon previews for advertising/app review.
-- Approved, unexpired public fields only. No codes, PINs, links, screenshots,
-- sharer identity, or other secret fields are returned.
-- Run after existing migrations.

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
  has_no_expiry boolean,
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
         c.terms, c.expires_on, c.has_no_expiry, c.tier, c.status,
         c.source, c.where_to_use, c.offer_type,
         'Community member'::text as sharer_name,
         c.created_at, c.reserved_until
  from public.coupons c
  where c.status = 'approved'
    and (c.has_no_expiry or c.expires_on >= current_date)
    and (auth.uid() is null or c.sharer_id <> auth.uid())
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
grant execute on function public.list_coupons(text,text,text,integer,integer) to anon, authenticated;

create or replace function public.public_coupon_preview(p_coupon_id uuid)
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
  offer_type text
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.min_order,
         c.terms, c.expires_on, c.has_no_expiry, c.tier, c.status,
         c.source, c.where_to_use, c.offer_type
  from public.coupons c
  where c.id = p_coupon_id
    and c.status = 'approved'
    and (c.has_no_expiry or c.expires_on >= current_date)
    and (auth.uid() is null or c.sharer_id <> auth.uid())
  limit 1;
$$;

revoke all on function public.public_coupon_preview(uuid) from public;
grant execute on function public.public_coupon_preview(uuid) to anon, authenticated;
