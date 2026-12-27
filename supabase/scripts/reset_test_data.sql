-- CouponLoop: TEST DATA RESET ONLY
--
-- Run this manually in Supabase SQL Editor.
-- It deletes app/test data and all Auth users inside one transaction.
-- It keeps public tables, functions, RLS policies and Storage buckets.
-- It does NOT delete files already in Supabase Storage.
-- It is unsafe for production data.

begin;

-- 1. Proofs depend on unlocks.
truncate table public.proofs restart identity cascade;

-- 2. Unlocks depend on coupons and profiles.
truncate table public.unlocks restart identity cascade;

-- 3. Coupon secrets depend on coupons.
truncate table public.coupon_secrets restart identity cascade;

-- 4. Coin transactions depend on profiles and unlocks.
truncate table public.coin_transactions restart identity cascade;

-- 5. Notifications depend on profiles.
truncate table public.notifications restart identity cascade;

-- 6. Admin actions depend on profiles.
truncate table public.admin_actions restart identity cascade;

-- 7. Coupons depend on profiles.
truncate table public.coupons restart identity cascade;

-- 8. Profiles depend on auth.users, but are removed before auth.users.
truncate table public.profiles restart identity cascade;

-- 9. Delete every Supabase Auth account.
delete from auth.users;

commit;
