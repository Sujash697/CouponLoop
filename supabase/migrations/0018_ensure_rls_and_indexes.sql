-- CouponLoop safety migration: ensure RLS, policies, and indexes exist
-- on every core table (protects against 0011_reset_app_data.sql having
-- recreated tables without RLS, policies, or indexes).
-- Safe and idempotent to run after 0017.

begin;

-- 1. Enable RLS on all core tables
alter table public.profiles enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_secrets enable row level security;
alter table public.unlocks enable row level security;
alter table public.unlock_attempts enable row level security;
alter table public.proofs enable row level security;
alter table public.coin_transactions enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_actions enable row level security;

-- 2. Ensure core indexes exist
create index if not exists coupons_status_idx on public.coupons(status);
create index if not exists coupons_expires_on_idx on public.coupons(expires_on);
create index if not exists coupons_sharer_idx on public.coupons(sharer_id);
create index if not exists coupons_reserved_by_idx on public.coupons(reserved_by);
create index if not exists unlocks_receiver_idx on public.unlocks(receiver_id);
create index if not exists proofs_unlock_idx on public.proofs(unlock_id);
create index if not exists proofs_hash_idx on public.proofs(file_hash);
create index if not exists coin_transactions_user_idx on public.coin_transactions(user_id);
create index if not exists notifications_user_idx on public.notifications(user_id);

-- 3. Ensure core RLS policies exist
drop policy if exists "coupons public read approved" on public.coupons;
create policy "coupons public read approved" on public.coupons
  for select using (
    status = 'approved'
    or sharer_id = auth.uid()
    or public.is_admin()
    or reserved_by = auth.uid()
  );
drop policy if exists "coupons no direct insert" on public.coupons;
create policy "coupons no direct insert" on public.coupons for insert with check (false);
drop policy if exists "coupons no direct update" on public.coupons;
create policy "coupons no direct update" on public.coupons for update using (false);
drop policy if exists "coupons no direct delete" on public.coupons;
create policy "coupons no direct delete" on public.coupons for delete using (false);

drop policy if exists "coupon_secrets no access" on public.coupon_secrets;
create policy "coupon_secrets no access" on public.coupon_secrets for select using (false);
drop policy if exists "coupon_secrets no insert" on public.coupon_secrets;
create policy "coupon_secrets no insert" on public.coupon_secrets for insert with check (false);
drop policy if exists "coupon_secrets no update" on public.coupon_secrets;
create policy "coupon_secrets no update" on public.coupon_secrets for update using (false);
drop policy if exists "coupon_secrets no delete" on public.coupon_secrets;
create policy "coupon_secrets no delete" on public.coupon_secrets for delete using (false);

drop policy if exists "unlocks read own or admin or sharer" on public.unlocks;
create policy "unlocks read own or admin or sharer" on public.unlocks
  for select using (
    receiver_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.coupons c where c.id = coupon_id and c.sharer_id = auth.uid())
  );
drop policy if exists "unlocks no direct write" on public.unlocks;
create policy "unlocks no direct write" on public.unlocks for insert with check (false);
drop policy if exists "unlocks no direct update" on public.unlocks;
create policy "unlocks no direct update" on public.unlocks for update using (false);

drop policy if exists "proofs read involved or admin" on public.proofs;
create policy "proofs read involved or admin" on public.proofs
  for select using (
    uploader_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.unlocks u
      join public.coupons c on c.id = u.coupon_id
      where u.id = unlock_id and (u.receiver_id = auth.uid() or c.sharer_id = auth.uid())
    )
  );
drop policy if exists "proofs no direct insert" on public.proofs;
create policy "proofs no direct insert" on public.proofs for insert with check (false);

drop policy if exists "coin_tx read own or admin" on public.coin_transactions;
create policy "coin_tx read own or admin" on public.coin_transactions
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "coin_tx no direct write" on public.coin_transactions;
create policy "coin_tx no direct write" on public.coin_transactions for insert with check (false);

drop policy if exists "notifications read own" on public.notifications;
create policy "notifications read own" on public.notifications for select using (user_id = auth.uid());
drop policy if exists "notifications update own read" on public.notifications;
create policy "notifications update own read" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "notifications no direct insert" on public.notifications;
create policy "notifications no direct insert" on public.notifications for insert with check (false);

drop policy if exists "admin_actions admin only" on public.admin_actions;
create policy "admin_actions admin only" on public.admin_actions for select using (public.is_admin());
drop policy if exists "admin_actions no direct insert" on public.admin_actions;
create policy "admin_actions no direct insert" on public.admin_actions for insert with check (false);

-- 4. Ensure is_admin() remains callable by RLS policies and internal helpers stay revoked
grant execute on function public.is_admin() to anon, authenticated;
revoke all on function public.receiver_unused_hold_count(uuid) from public, anon, authenticated;
revoke all on function public.normalize_coupon_link(text) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.guard_profile_update() from public, anon, authenticated;
revoke all on function public.is_blocked() from public, anon, authenticated;
revoke all on function public.expire_coupons() from public, anon, authenticated;
grant execute on function public.expire_coupons() to service_role;

commit;
