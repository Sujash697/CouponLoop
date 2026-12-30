# CouponLoop — Project Summary (Up-to-date)

## 1. Project Overview
CouponLoop is an installable React/PWA for sharing unused personal one-time coupons (Protected) and public/widely shareable codes (Common), unlocked with coins or a 5-second test ad.
- Frontend: React 19 + TypeScript + Vite + Tailwind v4
- Backend: Supabase (Postgres, RLS, Google OAuth, private Storage, Edge Function)
- Deployment: Cloudflare Pages (`origin`: `https://github.com/Sujash697/CouponLoop.git`)

## 2. Environment
`.env.local` (never commit, never expose service-role key in browser):
```env
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```
Edge Function secret in Supabase Secrets must be named **`SERVICE_ROLE_KEY`** (Supabase reserves the `SUPABASE_` prefix).

## 3. Directory Structure
- `src/components/`: `Button`, `CoinBadge`, `CouponTicket`, `CursorLight`, `CustomSelect` (popover on desktop, bottom sheet on mobile), `Layout`, `Modal` (dialog on desktop, bottom sheet on mobile), `SeasonalAtmosphere`, `SignInPrompt`, `Stamp`
- `src/features/auth/`: `AuthProvider`, `auth-context`, `useAuth`
- `src/pages/`: `HomePage`, `CouponDetailsPage`, `SharePage`, `MyCouponsPage`, `WalletPage`, `NotificationsPage`, `AdminPage`, `StaticPages`, `PublicInfoPages`
- `src/lib/`: `image`, `installPrompt`, `pwa`, `supabase`, `types`, `useLiveRefresh`, `validation`, `validation.test`
- `src/ads/`: `types`, `TestAdProvider`
- `src/config/`: `site`
- `public/`: `favicon.svg`, `pwa-192.png`, `pwa-512.png`, `_headers`
- `supabase/migrations/`: `0001`–`0010`, `0012`–`0018` (**skip `0011_reset_app_data.sql`** — destructive reset without RLS/indexes)
- `supabase/functions/cleanup-screenshots/`: daily expiry + 30-day screenshot cleanup
- `supabase/tests/verify_rules.sql`: read-only database security/RLS verification script
- `tests/app.spec.ts`: Playwright smoke tests

## 4. Auth (`src/features/auth/AuthProvider.tsx`)
- Uses Supabase Google OAuth (`flowType: 'pkce'`).
- `isAdmin` on the client is `profile?.role === 'admin'`; blocked users are stopped by `Layout.tsx` and enforced server-side by `public.is_admin()` (`role = 'admin' and is_blocked = false`).

## 5. Types (`src/lib/types.ts`)
Defines `CouponTier`, `CouponKind`, `CouponStatus` (includes `'removed'`), `ReportStatus`, `Coupon`, `WalletEntry`, and `Notification`. Page components define their own RPC row interfaces.

## 6. Core Flows & Server Rules
- **Share:** uploads compressed screenshot to private `coupon-screenshots` bucket, calls `submit_coupon` (14-arg overload). Legacy 10-/13-arg overloads are revoked.
- **Unlock:** `start_unlock` (2-min reservation for Protected), `start_ad_unlock` (stores server `started_at` in `unlock_attempts`), `complete_unlock` (verifies `>= 5s`, deletes `unlock_attempts` on ad or coin unlock, deducts coins if needed).
- **Hold rules:** max 2 unused; blocks new unlock while an unreported (`'none'`) coupon exists; `'not_used'` counts as reported; ignores expired dated coupons and unused no-expiry coupons older than 30 days.
- **Report:** `submit_report` requires valid failure reason (`already_used`, `expired`, `invalid_code`, `condition_not_met`) + proof screenshot; rejects null/empty/unknown reasons; preserves Common coupon no-coins notification.
- **Removed coupons:** `coupons.status = 'removed'` (never deleted); no reason required; disallowed for `closed` coupons; hidden from `list_coupons`, `public_coupon_preview`, unlock RPCs, and public RLS.
- **Admin tabs (`src/pages/AdminPage.tsx`):** Pending, All coupons (split into **Live** & **Closed**, search/status/kind/tier filters, History with one-time refund, Edit details, atomic logged Show/Hide code, Mark removed, Restore if never unlocked & unexpired), Proof reports, Active Common, Users.
- **PWA / Caching:** `registerType: 'autoUpdate'`, `skipWaiting`, `clientsClaim`, `cleanupOutdatedCaches`, active update checks on load/focus/online/15m, `controllerchange` auto-reload, `public/_headers` (`no-cache` on `/*`, immutable on `/assets/*`).
- **Live refresh:** shared `useLiveRefresh` hook keeps feeds, details, lists, wallet, notifications, unread bell dot, profile coins, and admin tabs updated silently on focus, visibility change, reconnect, and every 30s while visible.

## 7. Known Limitations (External / Non-code)
- Rewarded ad is currently a labelled test ad (`TestAdProvider`); real AdMob + server-side verification (SSV) is not connected yet.
- Google OAuth testing mode limits sign-ins until published/verified in Google Cloud Console.
- Privacy Policy and Terms text are draft and need legal review before public launch.
- Playwright E2E test for `/` heading may need updating to match `"Unused coupon? Pass it on."`.
