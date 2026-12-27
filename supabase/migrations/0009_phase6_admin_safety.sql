-- CouponLoop Phase 6: admin user/block controls and scheduled expiry support.
-- Run after migrations 0001-0008 have succeeded.

create or replace function public.admin_list_users()
returns table (
  id uuid,
  name text,
  role text,
  coin_balance integer,
  is_blocked boolean,
  created_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select p.id, p.name, p.role, p.coin_balance, p.is_blocked, p.created_at
  from public.profiles p
  where public.is_admin()
  order by p.created_at desc;
$$;

revoke all on function public.admin_list_users() from public;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.admin_set_block(
  p_user_id uuid,
  p_blocked boolean,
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
  if p_user_id = auth.uid() then raise exception 'You cannot block or unblock your own admin account'; end if;
  if char_length(btrim(coalesce(p_reason,''))) < 3 then
    raise exception 'A reason is required';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if not found then raise exception 'User not found'; end if;
  if v_target.role = 'admin' then raise exception 'Admin accounts cannot be blocked'; end if;

  update public.profiles
  set is_blocked = p_blocked
  where id = p_user_id;

  insert into public.admin_actions (admin_id, action, target_id, note)
  values (
    auth.uid(),
    case when p_blocked then 'user_blocked' else 'user_unblocked' end,
    p_user_id,
    btrim(p_reason)
  );

  insert into public.notifications (user_id, message)
  values (
    p_user_id,
    case when p_blocked then 'Your account has been blocked.' else 'Your account has been unblocked.' end
  );
end;
$$;

revoke all on function public.admin_set_block(uuid,boolean,text) from public;
grant execute on function public.admin_set_block(uuid,boolean,text) to authenticated;

create or replace function public.admin_adjust_coins(
  p_user_id uuid,
  p_amount integer,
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
  if p_amount = 0 then raise exception 'Coin amount cannot be zero'; end if;
  if char_length(btrim(coalesce(p_reason,''))) < 3 then
    raise exception 'A reason is required';
  end if;

  select * into v_target from public.profiles where id = p_user_id;
  if not found then raise exception 'User not found'; end if;
  if p_amount < 0 and v_target.coin_balance + p_amount < 0 then
    raise exception 'Coin balance cannot go below zero';
  end if;

  update public.profiles
  set coin_balance = coin_balance + p_amount
  where id = p_user_id;

  insert into public.coin_transactions (user_id, amount, reason)
  values (p_user_id, p_amount, 'Admin adjustment: ' || btrim(p_reason));

  insert into public.admin_actions (admin_id, action, target_id, note)
  values (
    auth.uid(),
    'coin_adjustment_' || p_amount::text,
    p_user_id,
    btrim(p_reason)
  );

  insert into public.notifications (user_id, message)
  values (
    p_user_id,
    'Admin adjusted your coin balance by ' || p_amount::text || ' coins. Reason: ' || btrim(p_reason)
  );
end;
$$;

revoke all on function public.admin_adjust_coins(uuid,integer,text) from public;
grant execute on function public.admin_adjust_coins(uuid,integer,text) to authenticated;
