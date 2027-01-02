-- CouponLoop: Allow admin to update covers on reserved/unlocked coupons too
-- (still blocks expired, closed, removed, rejected, pending, and needs_update).
-- Run after 0024_show_own_coupons_on_feed.sql.

begin;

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
  if v_coupon.status not in ('approved', 'reserved', 'unlocked') then
    raise exception 'Public covers can only be set on live coupons';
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

commit;
