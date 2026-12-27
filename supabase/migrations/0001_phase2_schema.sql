-- CouponLoop Phase 2: schema + RLS foundation
-- Run this in Supabase SQL Editor (or via supabase db push).

create extension if not exists pgcrypto;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  coin_balance integer not null default 0 check (coin_balance >= 0),
  is_blocked boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    'user'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Helper: is admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.is_blocked = false
  );
$$;

-- Helper: is blocked
create or replace function public.is_blocked()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_blocked = true
  );
$$;

-- profiles policies
drop policy if exists "profiles select own or admin" on public.profiles;
create policy "profiles select own or admin" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles update own name" on public.profiles;
create policy "profiles update own name" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Prevent clients from changing role/balance/blocked via direct update.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    if new.role is distinct from old.role
      or new.coin_balance is distinct from old.coin_balance
      or new.is_blocked is distinct from old.is_blocked
      or new.id is distinct from old.id then
      raise exception 'Not allowed to change protected profile fields';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update
  before update on public.profiles
  for each row execute procedure public.guard_profile_update();

-- ---------- coupons ----------
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  sharer_id uuid not null references public.profiles(id) on delete cascade,
  brand text not null,
  category text not null,
  discount_text text not null,
  min_order text,
  terms text not null,
  expires_on date not null,
  tier text not null default 'normal' check (tier in ('normal','premium')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','reserved','unlocked','expired','closed')),
  reserved_by uuid references public.profiles(id),
  reserved_until timestamptz,
  rejection_reason text,
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coupons_status_idx on public.coupons(status);
create index if not exists coupons_expires_on_idx on public.coupons(expires_on);
create index if not exists coupons_sharer_idx on public.coupons(sharer_id);
create index if not exists coupons_reserved_by_idx on public.coupons(reserved_by);

alter table public.coupons enable row level security;

-- Public can see approved coupons (no secrets). Owners/admin can see their own.
drop policy if exists "coupons public read approved" on public.coupons;
create policy "coupons public read approved" on public.coupons
  for select using (
    status = 'approved'
    or sharer_id = auth.uid()
    or public.is_admin()
    or reserved_by = auth.uid()
  );

-- No direct inserts/updates/deletes from client; use RPC in later phases.
drop policy if exists "coupons no direct insert" on public.coupons;
create policy "coupons no direct insert" on public.coupons for insert with check (false);
drop policy if exists "coupons no direct update" on public.coupons;
create policy "coupons no direct update" on public.coupons for update using (false);
drop policy if exists "coupons no direct delete" on public.coupons;
create policy "coupons no direct delete" on public.coupons for delete using (false);

-- ---------- coupon_secrets ----------
create table if not exists public.coupon_secrets (
  coupon_id uuid primary key references public.coupons(id) on delete cascade,
  code text not null,
  pin text,
  redeem_link text,
  screenshot_path text not null
);

alter table public.coupon_secrets enable row level security;
-- No client access at all. Access only via security-definer RPC (later phases).
drop policy if exists "coupon_secrets no access" on public.coupon_secrets;
create policy "coupon_secrets no access" on public.coupon_secrets for select using (false);
drop policy if exists "coupon_secrets no insert" on public.coupon_secrets;
create policy "coupon_secrets no insert" on public.coupon_secrets for insert with check (false);
drop policy if exists "coupon_secrets no update" on public.coupon_secrets;
create policy "coupon_secrets no update" on public.coupon_secrets for update using (false);
drop policy if exists "coupon_secrets no delete" on public.coupon_secrets;
create policy "coupon_secrets no delete" on public.coupon_secrets for delete using (false);

-- ---------- unlocks ----------
create table if not exists public.unlocks (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null unique references public.coupons(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  method text not null check (method in ('ad','coins')),
  coins_paid integer not null default 0 check (coins_paid >= 0),
  report_status text not null default 'none' check (report_status in ('none','not_used','worked','failed','expired')),
  decision text,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists unlocks_receiver_idx on public.unlocks(receiver_id);

alter table public.unlocks enable row level security;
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

-- ---------- proofs ----------
create table if not exists public.proofs (
  id uuid primary key default gen_random_uuid(),
  unlock_id uuid not null references public.unlocks(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('success','failure','sharer_reply')),
  reason text,
  note text,
  screenshot_path text,
  file_hash text,
  created_at timestamptz not null default now()
);
create index if not exists proofs_unlock_idx on public.proofs(unlock_id);
create index if not exists proofs_hash_idx on public.proofs(file_hash);

alter table public.proofs enable row level security;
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

-- ---------- coin_transactions ----------
create table if not exists public.coin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null,
  reason text not null,
  unlock_id uuid references public.unlocks(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint coin_transactions_unique_unlock_reason unique (unlock_id, reason)
);
create index if not exists coin_transactions_user_idx on public.coin_transactions(user_id);

alter table public.coin_transactions enable row level security;
drop policy if exists "coin_tx read own or admin" on public.coin_transactions;
create policy "coin_tx read own or admin" on public.coin_transactions
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "coin_tx no direct write" on public.coin_transactions;
create policy "coin_tx no direct write" on public.coin_transactions for insert with check (false);

-- ---------- notifications ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id);

alter table public.notifications enable row level security;
drop policy if exists "notifications read own" on public.notifications;
create policy "notifications read own" on public.notifications for select using (user_id = auth.uid());
drop policy if exists "notifications update own read" on public.notifications;
create policy "notifications update own read" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "notifications no direct insert" on public.notifications;
create policy "notifications no direct insert" on public.notifications for insert with check (false);

-- ---------- admin_actions ----------
create table if not exists public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  target_id uuid,
  note text,
  created_at timestamptz not null default now()
);
alter table public.admin_actions enable row level security;
drop policy if exists "admin_actions admin only" on public.admin_actions;
create policy "admin_actions admin only" on public.admin_actions for select using (public.is_admin());
drop policy if exists "admin_actions no direct insert" on public.admin_actions;
create policy "admin_actions no direct insert" on public.admin_actions for insert with check (false);

-- ---------- storage bucket (private) ----------
-- Create bucket in Dashboard or via SQL:
insert into storage.buckets (id, name, public)
values ('coupon-screenshots', 'coupon-screenshots', false)
on conflict (id) do nothing;

-- Storage policies: users can upload to their own folder, read own; admin can read all.
drop policy if exists "screenshots insert own folder" on storage.objects;
create policy "screenshots insert own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'coupon-screenshots'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "screenshots read own or admin" on storage.objects;
create policy "screenshots read own or admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'coupon-screenshots'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );
