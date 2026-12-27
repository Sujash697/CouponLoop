-- CouponLoop fresh-reset migration.
-- Deletes app data only. It does not delete Supabase Auth users/accounts.
-- Run only if you want a clean production database.
-- Review before running.

begin;

-- Remove proof/report files are handled by Storage cleanup separately.
drop table if exists public.admin_actions cascade;
drop table if exists public.notifications cascade;
drop table if exists public.coin_transactions cascade;
drop table if exists public.proofs cascade;
drop table if exists public.unlocks cascade;
drop table if exists public.coupon_secrets cascade;
drop table if exists public.coupons cascade;

-- Recreate core app tables if your schema was removed by the reset.
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  sharer_id uuid not null references public.profiles(id) on delete cascade,
  brand text not null,
  category text not null,
  discount_text text not null,
  min_order text,
  terms text not null,
  expires_on date,
  has_no_expiry boolean not null default false,
  tier text not null default 'normal' check (tier in ('normal','premium')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','reserved','unlocked','expired','closed')),
  reserved_by uuid references public.profiles(id),
  reserved_until timestamptz,
  rejection_reason text,
  code_hash text not null unique,
  source text,
  where_to_use text,
  offer_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coupons_expiry_state_check check (
    (has_no_expiry = true and expires_on is null)
    or (has_no_expiry = false and expires_on is not null)
  )
);

create table public.coupon_secrets (
  coupon_id uuid primary key references public.coupons(id) on delete cascade,
  code text not null,
  pin text,
  redeem_link text,
  screenshot_path text not null
);

create table public.unlocks (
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

create table public.proofs (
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

create table public.coin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null,
  reason text not null,
  unlock_id uuid references public.unlocks(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint coin_transactions_unique_unlock_reason unique (unlock_id, reason)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  target_id uuid,
  note text,
  created_at timestamptz not null default now()
);

-- Reset app balances and blocks; keep existing profiles/admin roles.
update public.profiles
set coin_balance = 0,
    is_blocked = false;

commit;
