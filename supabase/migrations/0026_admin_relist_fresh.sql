-- CouponLoop: Admin "Bring back fresh" RPC to relist an unlocked, reported,
-- closed, removed, or rejected coupon back to 'approved' with all normal controls.
-- Never deletes history, proofs, or coin transactions.
-- Run after 0025_allow_cover_edit_on_live_statuses.sql.

begin;

-- 1. Track prior Protected unlocks that an admin explicitly reset when relisting fresh.
alter table public.unlocks
  add column if not exists is_relisted_reset boolean not null default false;

-- Preserve strictly ONE active Protected unlock per coupon while keeping old history intact.
drop index if exists public.unlocks_one_protected_unlock_per_coupon;
create unique index unlocks_one_protected_unlock_per_coupon
  on public.unlocks(coupon_id)
  where coupon_kind = 'protected' and is_relisted_reset = false;

-- 2. Admin-only RPC: bring any non-expired coupon back as a fresh 'approved' listing.
create or replace function public.admin_relist_coupon_fresh(
  p_coupon_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon record;
  v_reset_count integer := 0;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception 'Coupon not found'; end if;

  if not v_coupon.has_no_expiry and v_coupon.expires_on is not null and v_coupon.expires_on < current_date then
    raise exception 'Cannot relist: coupon has expired';
  end if;

  -- Close and mark prior Protected unlock rows as reset (never deleted!) so a new
  -- receiver can unlock freshly and the previous receiver's hold is released.
  update public.unlocks
     set is_relisted_reset = true,
         closed_at = coalesce(closed_at, now()),
         decision = coalesce(decision, 'admin_relisted')
   where coupon_id = p_coupon_id
     and (closed_at is null or (coupon_kind = 'protected' and is_relisted_reset = false));
  get diagnostics v_reset_count = row_count;

  -- Restore coupon to a fresh live 'approved' listing keeping its kind, tier, and details.
  update public.coupons
     set status = 'approved',
         reserved_by = null,
         reserved_until = null,
         rejection_reason = null,
         update_request_note = null,
         updated_at = now()
   where id = p_coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
    values (
      auth.uid(),
      'coupon_relisted_fresh',
      p_coupon_id,
      coalesce(v_note, 'Relisted as fresh approved listing (reset unlocks: ' || v_reset_count || ')')
    );

  insert into public.notifications (user_id, message)
    values (v_coupon.sharer_id, 'Your coupon (' || v_coupon.brand || ') was relisted by an admin and is live again.');
end;
$$;
revoke all on function public.admin_relist_coupon_fresh(uuid,text) from public;
grant execute on function public.admin_relist_coupon_fresh(uuid,text) to authenticated;

commit;
