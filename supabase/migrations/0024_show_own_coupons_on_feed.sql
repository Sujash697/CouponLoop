-- CouponLoop: Show all approved coupons on the Home feed (including a user's own),
-- while keeping public_coupon_preview and unlock RPCs blocking self-open/self-unlock.
-- Run after 0023_coupon_covers.sql.

begin;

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
  cover_path text,
  is_mine boolean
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
         c.created_at, c.reserved_until, c.coupon_kind, c.cover_path,
         (auth.uid() is not null and c.sharer_id = auth.uid()) as is_mine
  from public.coupons c
  where c.status = 'approved'
    and (c.has_no_expiry or c.expires_on >= current_date)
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

commit;
