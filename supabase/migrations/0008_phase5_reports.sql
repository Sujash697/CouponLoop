-- CouponLoop Phase 5: real lists, reports/proofs, notifications and admin decisions.
-- Run after migrations 0001-0007 have succeeded.
-- Review before running.

create or replace function public.list_my_shared_coupons()
returns table (
  id uuid,
  brand text,
  category text,
  discount_text text,
  expires_on date,
  has_no_expiry boolean,
  tier text,
  status text,
  rejection_reason text,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select c.id, c.brand, c.category, c.discount_text, c.expires_on,
         c.has_no_expiry, c.tier, c.status, c.rejection_reason, c.created_at
  from public.coupons c
  where c.sharer_id = auth.uid()
  order by c.created_at desc;
$$;

revoke all on function public.list_my_shared_coupons() from public;
grant execute on function public.list_my_shared_coupons() to authenticated;

create or replace function public.list_my_unlocked_coupons()
returns table (
  unlock_id uuid,
  coupon_id uuid,
  brand text,
  discount_text text,
  expires_on date,
  has_no_expiry boolean,
  tier text,
  method text,
  coins_paid integer,
  report_status text,
  decision text,
  unlocked_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select u.id, u.coupon_id, c.brand, c.discount_text, c.expires_on,
         c.has_no_expiry, c.tier, u.method, u.coins_paid,
         u.report_status, u.decision, u.created_at
  from public.unlocks u
  join public.coupons c on c.id = u.coupon_id
  where u.receiver_id = auth.uid()
  order by u.created_at desc;
$$;

revoke all on function public.list_my_unlocked_coupons() from public;
grant execute on function public.list_my_unlocked_coupons() to authenticated;

create or replace function public.submit_report(
  p_unlock_id uuid,
  p_report_status text,
  p_reason text default null,
  p_note text default null,
  p_screenshot_path text default null,
  p_file_hash text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_unlock record;
  v_coupon record;
  v_proof_id uuid;
begin
  if v_uid is null then raise exception 'Sign in'; end if;
  if p_report_status not in ('worked','failed','not_used') then raise exception 'Invalid report type'; end if;

  select * into v_unlock from public.unlocks where id = p_unlock_id for update;
  if not found then raise exception 'Unlock not found'; end if;
  if v_unlock.receiver_id <> v_uid then raise exception 'Only the receiver can report this coupon'; end if;
  if v_unlock.closed_at is not null then raise exception 'This report is already closed'; end if;

  select * into v_coupon from public.coupons where id = v_unlock.coupon_id;

  if p_report_status = 'worked' then
    if p_screenshot_path is null or p_screenshot_path not like v_uid::text || '/proofs/%' then
      raise exception 'A success screenshot is required';
    end if;
  elsif p_report_status = 'failed' then
    if p_reason not in ('already_used','expired','invalid_code','condition_not_met') then
      raise exception 'Choose a valid failure reason';
    end if;
    if p_screenshot_path is null or p_screenshot_path not like v_uid::text || '/proofs/%' then
      raise exception 'An error screenshot is required';
    end if;
  elsif p_report_status = 'not_used' then
    -- No proof is required.
  end if;

  if p_report_status <> 'not_used' then
    if p_file_hash is not null and exists (
      select 1 from public.proofs
      where file_hash = p_file_hash
    ) then
      raise exception 'This screenshot has already been submitted';
    end if;
  end if;

  update public.unlocks
  set report_status = p_report_status
  where id = p_unlock_id;

  if p_report_status <> 'not_used' then
    insert into public.proofs (
      unlock_id, uploader_id, type, reason, note, screenshot_path, file_hash
    ) values (
      p_unlock_id, v_uid,
      case when p_report_status = 'worked' then 'success' else 'failure' end,
      p_reason, nullif(btrim(coalesce(p_note,'')), ''), p_screenshot_path, p_file_hash
    ) returning id into v_proof_id;
  end if;

  insert into public.notifications (user_id, message)
  values (
    v_coupon.sharer_id,
    case
      when p_report_status = 'worked' then 'A receiver submitted proof that a coupon worked.'
      when p_report_status = 'failed' then 'A receiver reported that a coupon did not work.'
      else 'A receiver marked a coupon as not used yet.'
    end
  );

  return coalesce(v_proof_id, p_unlock_id);
end;
$$;

revoke all on function public.submit_report(uuid,text,text,text,text,text) from public;
grant execute on function public.submit_report(uuid,text,text,text,text,text) to authenticated;

create or replace function public.admin_decide_report(
  p_unlock_id uuid,
  p_decision text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unlock record;
  v_coupon record;
  v_sharer uuid;
  v_refund integer;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if p_decision not in ('proof_approved','fake_used_invalid','receiver_mistake','cannot_tell') then
    raise exception 'Invalid report decision';
  end if;

  select * into v_unlock from public.unlocks where id = p_unlock_id for update;
  if not found then raise exception 'Unlock not found'; end if;
  if v_unlock.closed_at is not null then raise exception 'This case is already closed'; end if;
  if v_unlock.report_status not in ('worked','failed') then
    raise exception 'A proof report is required';
  end if;

  select * into v_coupon from public.coupons where id = v_unlock.coupon_id;
  v_sharer := v_coupon.sharer_id;

  if p_decision = 'proof_approved' then
    if not exists (
      select 1 from public.coin_transactions
      where unlock_id = p_unlock_id
        and reason = 'Approved proof of coupon use'
    ) then
      update public.profiles set coin_balance = coin_balance + 10 where id = v_sharer;
      insert into public.coin_transactions (user_id, amount, reason, unlock_id)
      values (v_sharer, 10, 'Approved proof of coupon use', p_unlock_id);
    end if;
  elsif p_decision in ('fake_used_invalid','cannot_tell') then
    if v_unlock.coins_paid > 0 then
      v_refund := v_unlock.coins_paid;
      if not exists (
        select 1 from public.coin_transactions
        where unlock_id = p_unlock_id
          and reason = 'Refund after admin report decision'
      ) then
        update public.profiles set coin_balance = coin_balance + v_refund where id = v_unlock.receiver_id;
        insert into public.coin_transactions (user_id, amount, reason, unlock_id)
        values (v_unlock.receiver_id, v_refund, 'Refund after admin report decision', p_unlock_id);
      end if;
    end if;
  end if;

  update public.unlocks
  set decision = p_decision,
      closed_at = now()
  where id = p_unlock_id;

  update public.coupons
  set status = 'closed', updated_at = now()
  where id = v_unlock.coupon_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
  values (auth.uid(), 'report_decision_' || p_decision, p_unlock_id,
          nullif(btrim(coalesce(p_note,'')), ''));

  insert into public.notifications (user_id, message)
  values (
    v_unlock.receiver_id,
    case
      when p_decision = 'proof_approved' then 'Your proof was approved.'
      when p_decision = 'fake_used_invalid' then 'The coupon was marked fake, used or invalid.'
      when p_decision = 'receiver_mistake' then 'The issue was marked as a receiver mistake.'
      else 'The admin could not tell whether the coupon worked.'
    end
  );

  insert into public.notifications (user_id, message)
  values (
    v_sharer,
    case
      when p_decision = 'proof_approved' then 'The receiver proof was approved. You earned 10 coins.'
      else 'A report decision was recorded for your coupon.'
    end
  );
end;
$$;

revoke all on function public.admin_decide_report(uuid,text,text) from public;
grant execute on function public.admin_decide_report(uuid,text,text) to authenticated;

create or replace function public.list_admin_reports()
returns table (
  unlock_id uuid,
  coupon_id uuid,
  brand text,
  receiver_name text,
  sharer_name text,
  report_status text,
  reason text,
  note text,
  screenshot_path text,
  file_hash text,
  coins_paid integer,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select u.id, u.coupon_id, c.brand,
         rp.name, sp.name, u.report_status,
         pr.reason, pr.note, pr.screenshot_path, pr.file_hash,
         u.coins_paid, pr.created_at
  from public.unlocks u
  join public.coupons c on c.id = u.coupon_id
  join public.profiles rp on rp.id = u.receiver_id
  join public.profiles sp on sp.id = c.sharer_id
  left join public.proofs pr on pr.unlock_id = u.id
  where public.is_admin()
    and u.report_status in ('worked','failed')
    and u.closed_at is null
  order by pr.created_at asc nulls last;
$$;

revoke all on function public.list_admin_reports() from public;
grant execute on function public.list_admin_reports() to authenticated;

create or replace function public.list_notifications()
returns table (
  id uuid,
  message text,
  is_read boolean,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select n.id, n.message, n.is_read, n.created_at
  from public.notifications n
  where n.user_id = auth.uid()
  order by n.created_at desc;
$$;

revoke all on function public.list_notifications() from public;
grant execute on function public.list_notifications() to authenticated;

create or replace function public.mark_notification_read(p_notification_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications
  set is_read = true
  where id = p_notification_id
    and user_id = auth.uid();
$$;

revoke all on function public.mark_notification_read(uuid) from public;
grant execute on function public.mark_notification_read(uuid) to authenticated;
