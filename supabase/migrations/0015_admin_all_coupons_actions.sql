-- CouponLoop: admin "All coupons" actions.
-- Run after 0014. Review before running.

-- Mark a coupon removed (never delete).
create or replace function public.admin_mark_coupon_removed(p_coupon_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if char_length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'A reason is required'; end if;
  update public.coupons set status = 'removed', updated_at = now() where id = p_coupon_id;
  insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coupon_removed', p_coupon_id, btrim(p_reason));
end;
$$;
revoke all on function public.admin_mark_coupon_removed(uuid,text) from public;
grant execute on function public.admin_mark_coupon_removed(uuid,text) to authenticated;

-- Restore if never unlocked.
create or replace function public.admin_restore_coupon(p_coupon_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_unlocked boolean;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  select exists(select 1 from public.unlocks where coupon_id = p_coupon_id) into v_unlocked;
  if v_unlocked then raise exception 'Cannot restore: coupon was unlocked'; end if;
  update public.coupons set status = 'approved', updated_at = now() where id = p_coupon_id and status = 'removed';
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'coupon_restored', p_coupon_id, null);
end;
$$;
revoke all on function public.admin_restore_coupon(uuid) from public;
grant execute on function public.admin_restore_coupon(uuid) to authenticated;

-- Refund once if paid and unreported.
create or replace function public.admin_refund_coupon_unlock(p_unlock_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_unlock record; v_already boolean;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  select * into v_unlock from public.unlocks where id = p_unlock_id for update;
  if not found then raise exception 'Unlock not found'; end if;
  if v_unlock.coins_paid <= 0 then raise exception 'No coins to refund'; end if;
  if v_unlock.report_status not in ('none','not_used') then raise exception 'Already reported'; end if;
  if v_unlock.closed_at is not null then raise exception 'Already closed'; end if;
  select exists(select 1 from public.coin_transactions where unlock_id = p_unlock_id and reason = 'Admin refund') into v_already;
  if v_already then raise exception 'Already refunded'; end if;
  update public.profiles set coin_balance = coin_balance + v_unlock.coins_paid where id = v_unlock.receiver_id;
  insert into public.coin_transactions (user_id, amount, reason, unlock_id) values (v_unlock.receiver_id, v_unlock.coins_paid, 'Admin refund', p_unlock_id);
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'coupon_refund', p_unlock_id, null);
end;
$$;
revoke all on function public.admin_refund_coupon_unlock(uuid) from public;
grant execute on function public.admin_refund_coupon_unlock(uuid) to authenticated;

-- Log "Show code" action.
create or replace function public.admin_log_show_code(p_coupon_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'show_code', p_coupon_id, null);
end;
$$;
revoke all on function public.admin_log_show_code(uuid) from public;
grant execute on function public.admin_log_show_code(uuid) to authenticated;

-- Edit coupon details.
create or replace function public.admin_update_coupon_details(
  p_coupon_id uuid, p_brand text, p_discount_text text, p_terms text, p_where_to_use text
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  update public.coupons
  set brand = coalesce(p_brand, brand),
      discount_text = coalesce(p_discount_text, discount_text),
      terms = coalesce(p_terms, terms),
      where_to_use = coalesce(p_where_to_use, where_to_use),
      updated_at = now()
  where id = p_coupon_id;
  insert into public.admin_actions (admin_id, action, target_id, note) values (auth.uid(), 'coupon_edited', p_coupon_id, null);
end;
$$;
revoke all on function public.admin_update_coupon_details(uuid,text,text,text,text) from public;
grant execute on function public.admin_update_coupon_details(uuid,text,text,text,text) to authenticated;
