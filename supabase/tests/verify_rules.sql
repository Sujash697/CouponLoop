-- CouponLoop read-only database security & rule verification script.
-- Safe to run in Supabase SQL Editor: makes ZERO data or schema changes.
-- Every row returned should show status = 'PASS'.

with checks as (
  -- 1. RLS enabled on every public app table
  select
    'rls_enabled: ' || t.tablename as check_name,
    case when c.relrowsecurity then 'PASS' else 'FAIL' end as status
  from pg_tables t
  join pg_class c on c.relname = t.tablename
  join pg_namespace n on n.oid = c.relnamespace and n.nspname = t.schemaname
  where t.schemaname = 'public'
    and t.tablename in (
      'profiles','coupons','coupon_secrets','unlocks',
      'unlock_attempts','proofs','coin_transactions',
      'notifications','admin_actions'
    )

  union all

  -- 2. coupons_status_check allows 'removed'
  select
    'coupons_status_check allows removed',
    case
      when exists (
        select 1 from pg_constraint
        where conname = 'coupons_status_check'
          and pg_get_constraintdef(oid) like '%removed%'
      ) then 'PASS' else 'FAIL'
    end

  union all

  -- 3. is_admin() executable by anon & authenticated (needed for RLS policies)
  select
    'is_admin executable by anon and authenticated',
    case
      when has_function_privilege('anon', 'public.is_admin()', 'EXECUTE')
       and has_function_privilege('authenticated', 'public.is_admin()', 'EXECUTE')
      then 'PASS' else 'FAIL'
    end

  union all

  -- 4. Internal helpers revoked from anon & authenticated
  select
    'internal_revoked: ' || sig as check_name,
    case
      when to_regprocedure(sig) is null then 'PASS'
      when not has_function_privilege('anon', sig, 'EXECUTE')
       and not has_function_privilege('authenticated', sig, 'EXECUTE')
      then 'PASS' else 'FAIL'
    end
  from unnest(array[
    'public.receiver_unused_hold_count(uuid)',
    'public.normalize_coupon_link(text)',
    'public.handle_new_user()',
    'public.guard_profile_update()',
    'public.is_blocked()',
    'public.expire_coupons()',
    'public.submit_coupon(text,text,text,text,text,date,text,text,text,text)',
    'public.submit_coupon(text,text,text,text,text,date,text,text,text,text,text,text,text)'
  ]) as sig

  union all

  -- 5. unlock_attempts has zero client policies (server-only)
  select
    'unlock_attempts has no client policies',
    case
      when not exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'unlock_attempts'
      ) then 'PASS' else 'FAIL'
    end

  union all

  -- 6. Storage bucket coupon-screenshots is private
  select
    'storage bucket coupon-screenshots is private',
    case
      when exists (
        select 1 from storage.buckets
        where id = 'coupon-screenshots' and public = false
      ) then 'PASS' else 'FAIL'
    end

  union all

  -- 7. Protected coupon unique unlock index exists
  select
    'unique protected unlock index exists',
    case
      when exists (
        select 1 from pg_indexes
        where schemaname = 'public'
          and tablename = 'unlocks'
          and indexname = 'unlocks_one_protected_unlock_per_coupon'
      ) then 'PASS' else 'FAIL'
    end
)
select check_name, status
from checks
order by (status = 'FAIL') desc, check_name asc;
