-- CouponLoop: remove coupons without asking for a reason, and disallow
-- marking already-closed coupons as removed.
-- Run after 0016_fix_0014_0015_and_admin_all_coupons.sql.
-- Note: list_coupons, public_coupon_preview, unlock RPCs and RLS policies
-- already filter to status = 'approved', so removed coupons are completely
-- invisible on the main page and behave like already-used/unavailable coupons.

begin;

create or replace function public.admin_mark_coupon_removed(
  p_coupon_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
  v_note text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;
  if v_coupon.status = 'closed' then raise exception 'Closed coupons cannot be removed'; end if;
  if v_coupon.status = 'removed' then raise exception 'Coupon is already removed'; end if;

  update public.coupons
     set status = 'removed',
         reserved_by = null,
         reserved_until = null,
         updated_at = now()
   where id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_removed', p_coupon_id, v_note);

  insert into public.notifications (user_id, message)
    values (v_coupon.sharer_id, 'Your coupon was removed by an admin.');
end;
$$;
revoke all on function public.admin_mark_coupon_removed(uuid,text) from public;
grant execute on function public.admin_mark_coupon_removed(uuid,text) to authenticated;

create or replace function public.admin_remove_common_coupon(
  p_coupon_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
  v_note text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found or v_coupon.coupon_kind <> 'common' then raise exception 'Common coupon not found'; end if;
  if v_coupon.status <> 'approved' then raise exception 'Common coupon is not active'; end if;

  update public.coupons
     set status = 'closed',
         updated_at = now()
   where id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'common_coupon_removed', p_coupon_id, v_note);

  insert into public.notifications (user_id, message)
    values (v_coupon.sharer_id, 'Your common coupon was removed by an admin.');
end;
$$;
revoke all on function public.admin_remove_common_coupon(uuid,text) from public;
grant execute on function public.admin_remove_common_coupon(uuid,text) to authenticated;

commit;
