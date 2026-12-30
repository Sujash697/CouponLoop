# CouponLoop

CouponLoop is an installable React/PWA for sharing unused personal one-time coupons and unlocking coupons without payment.

## Development status

Phases 1–6 are implemented in code:
- React/Tailwind PWA shell and live routing
- Supabase Google sign-in
- RLS tables and private storage
- Coupon sharing, screenshot upload and admin review
- Live normal/premium feed
- 2-minute reservations, coins/ad unlock, and secret reveal
- Worked/failed/not-used reports and admin proof decisions
- Real shared/unlocked lists, wallet and notifications
- Block/unblock and admin coin controls

Phase 7 adds testing, PWA install/offline/update polish and deployment steps.

## Requirements

- Node.js 20 or newer
- A Supabase project
- Google OAuth configured in Supabase
- Cloudflare Pages account for deployment

## Install and run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:5173`.

Fill `.env.local`:

```env
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

Never put the Supabase service-role key in a `VITE_*` variable or in browser code.

## Supabase setup

1. Create the project and run migrations in numeric order:
   - `supabase/migrations/0001_phase2_schema.sql`
   - `0002` through `0010`
   - **Skip `0011_reset_app_data.sql`** (it is a destructive reset script and omits RLS/policies/indexes)
   - `0012_public_previews.sql` through `0018_ensure_rls_and_indexes.sql`
2. Create/confirm the private bucket `coupon-screenshots`.
3. Enable Google provider in Supabase Authentication.
4. Set local URL configuration:
   - Site URL: `http://localhost:5173`
   - Redirect URL: `http://localhost:5173/**`
5. Set your admin profile role manually in the database using SQL, and confirm the profile row is `admin`.
6. Optional: run `supabase/tests/verify_rules.sql` in SQL Editor (read-only checks) to confirm RLS, policies, indexes, constraints, and function permissions.

No migration should be run again unless a migration change is specifically needed. Never re-run `0011_reset_app_data.sql`.

## Tests

Unit tests:

```bash
npm test
```

Lint:

```bash
npm run lint
```

Production build:

```bash
npm run build
npm run preview
```

Browser smoke tests:

```bash
npx playwright install
npm run test:e2e
```

## PWA install

- Android/Chrome: browser menu → Install app / Add to Home screen
- iPhone/Safari: Share → Add to Home Screen
- Desktop: browser install icon or menu option

The app uses a service worker and app manifest. Supabase APIs and screenshots are not cached by the PWA runtime cache. Offline mode shows a clear connection warning; private coupon data should not be expected to work offline.

## Cloudflare Pages deployment

In Cloudflare Pages:

- Framework preset: Vite
- Build command: `npm run build`
- Build output directory: `dist`
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables

Supabase Authentication URL Configuration must include your production domain:

- Site URL: `https://your-domain.pages.dev`
- Redirect URL: `https://your-domain.pages.dev/**`

For Cloudflare SPA routing, fallback routing to `/index.html` is used through the PWA navigation fallback.

## Free-plan operations

- Supabase free projects can pause after inactivity. Resume it from the Supabase dashboard.
- Export/back up important database data before making schema changes.
- Free-plan limits and Cloudflare/Supabase terms can change; check current official plans before launch.
- Screenshot cleanup and scheduled expiry require deploying `supabase/functions/cleanup-screenshots` and scheduling `supabase/scripts/schedule_cleanup.sql` as shown below.

## Known limitations

- Real ad network is not added; normal coupons use a labelled test ad.
- Browser ad completion is not cryptographically verifiable.
- Google OAuth testing mode limits sign-ins until the Google app is published/verified.
- Legal/privacy text is draft and needs review before public launch.
- Database tests and full concurrency test automation require additional setup in a real Supabase test project.

## Applying for real rewarded ads (later, not active)

Before connecting a real ad network:

1. Choose a provider and review its India, COPPA, consent and child-safety policies.
2. Review rewarded-ad and GDPR/DPDP consent requirements with legal counsel.
3. Add only a provider behind `src/ads/types.ts`; keep the interface unchanged.
4. Implement `showRewardedAd` for reward/error/close events.
5. Unlock only on an explicit `completed: true` reward event.
6. Never unlock on close or error.
7. Show a friendly no-ad message and preserve/return the 2-minute reservation.
8. Add provider cookies/identifiers to the Privacy Policy and consent UI.
9. Test real close, error, timeout and reward-completed flows.
10. Do not add ad SDK code until the app owner approves the provider.

## Daily expiry and screenshot cleanup

The cleanup function expires dated coupons and removes old private screenshots.

1. Install the Supabase CLI locally.
2. Link the project:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
```

3. Set the service-role secret only in Supabase secrets (note: Supabase reserves the `SUPABASE_` prefix, so the function reads `SERVICE_ROLE_KEY`):

```bash
supabase secrets set SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

4. Deploy the function:

```bash
supabase functions deploy cleanup-screenshots --no-verify-jwt
```

5. In Supabase Dashboard, review `supabase/scripts/schedule_cleanup.sql`, replace the project URL and authorization secret placeholders, then run it manually in SQL Editor.

The scheduled job runs daily at 03:00 UTC. Cleanup screenshots:
- 30 days after a closed report/case
- 30 days after an unused coupon expires

No-expiry coupons are not expired automatically.

Do not put the service-role key in `.env.local`, Cloudflare variables, or GitHub.

## Project structure

```text
src/
  components/ shared UI
  features/auth/ Supabase auth context
  pages/ app pages
  lib/ Supabase, validation, image, theme helpers
  config/ site/coin/limit constants
supabase/
  migrations/ SQL migrations
  functions/ Edge cleanup function
  tests/ database tests (planned)
tests/ Playwright smoke tests
```
