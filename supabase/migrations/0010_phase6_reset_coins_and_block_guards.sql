-- Phase 6 follow-up: set balance to zero and strengthen blocked-user guards.
-- Run after 0009. Review before running.

create or replace function public.admin_set_coins_zero(
  p_user_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target record;
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if char_length(btrim(coalesce(p_reason,''))) < 3 then
    raise exception 'A reason is required';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if not found then raise exception 'User not found'; end if;
  if v_target.role = 'admin' then raise exception 'Admin coins cannot be reset here'; end if;

  if v_target.coin_balance <> 0 then
    update public.profiles
    set coin_balance = 0
    where id = p_user_id;

    insert into public.coin_transactions (user_id, amount, reason)
    values (p_user_id, -v_target.coin_balance, 'Admin reset to zero: ' || btrim(p_reason));

    insert into public.admin_actions (admin_id, action, target_id, note)
    values (auth.uid(), 'coin_reset_zero', p_user_id, btrim(p_reason));

    insert into public.notifications (user_id, message)
    values (p_user_id, 'Admin reset your coin balance to zero. Reason: ' || btrim(p_reason));
  end if;
end;
$$;

revoke all on function public.admin_set_coins_zero(uuid,text) from public;
grant execute on function public.admin_set_coins_zero(uuid,text) to authenticated;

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
  v_profile record;
  v_unlock record;
  v_coupon record;
  v_proof_id uuid;
begin
  if v_uid is null then raise exception 'Sign in'; end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then raise exception 'Profile not found'; end if;
  if v_profile.is_blocked then raise exception 'This account is blocked'; end if;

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
  end if;

  if p_report_status <> 'not_used' then
    if p_file_hash is not null and exists (
      select 1 from public.proofs where file_hash = p_file_hash
    ) then
      raise exception 'This screenshot has already been submitted';
    end if;
  end if;

  update public.unlocks set report_status = p_report_status where id = p_unlock_id;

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
