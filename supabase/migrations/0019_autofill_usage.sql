-- CouponLoop: per-user daily quota for optional Gemini screenshot auto-fill.
-- Stores ONLY (user_id, usage_date, count). Never stores images, codes, or AI responses.
-- Run after 0018_ensure_rls_and_indexes.sql.

begin;

create table if not exists public.autofill_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  usage_date date not null default ((now() at time zone 'utc')::date),
  count integer not null default 0 check (count >= 0),
  primary key (user_id, usage_date)
);

-- Server-only table: no client reads or writes allowed.
alter table public.autofill_usage enable row level security;

create or replace function public.consume_autofill_quota(
  p_user_id uuid,
  p_limit integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 50));
  v_profile record;
  v_new_count integer;
begin
  if p_user_id is null then
    return jsonb_build_object('allowed', false, 'reason', 'unauthorized', 'used', 0, 'remaining', 0, 'limit', v_limit);
  end if;

  select id, is_blocked into v_profile
  from public.profiles
  where id = p_user_id;

  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'profile_not_found', 'used', 0, 'remaining', 0, 'limit', v_limit);
  end if;

  if v_profile.is_blocked then
    return jsonb_build_object('allowed', false, 'reason', 'blocked', 'used', 0, 'remaining', 0, 'limit', v_limit);
  end if;

  insert into public.autofill_usage (user_id, usage_date, count)
  values (p_user_id, v_today, 1)
  on conflict (user_id, usage_date) do update
    set count = public.autofill_usage.count + 1
  where public.autofill_usage.count < v_limit
  returning count into v_new_count;

  if not found then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'limit_reached',
      'used', v_limit,
      'remaining', 0,
      'limit', v_limit
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'used', v_new_count,
    'remaining', greatest(0, v_limit - v_new_count),
    'limit', v_limit
  );
end;
$$;

-- Only Edge Functions using service_role may call this quota function.
revoke all on function public.consume_autofill_quota(uuid,integer) from public, anon, authenticated;
grant execute on function public.consume_autofill_quota(uuid,integer) to service_role;

commit;
