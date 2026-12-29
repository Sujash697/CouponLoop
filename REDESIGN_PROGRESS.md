# Redesign progress

## Status
- Done: **Step 1 (Theme)**, **Step 2 (Buttons)**, **Step 3 (Header and navigation)**, **Step 4 (Home top section)**, **Step 5 (Coupon cards)**, and **Step 6 (Cursor light)** from `REDESIGN_PROMPT.md`, plus the requested refinements below.
- **Refinements applied after Step 6 (per user requests):**
  - "Get a coupon" smooth-scrolls to `#coupon-list` (instant jump on reduced motion).
  - CursorLight uses Stitch-style dot highlighting (`.cursor-light` + `::after` mask at `--x`/`--y` of `#D8C7AE`/`#D98E04` dots every 22px, no big glow circle; stays lit on rest, off only when mouse leaves window; body duplicate dot pattern removed; off on touch/reduced motion).
  - Compact `CouponTicket`: small brand, 28px 3-line offer with explicit white/dark text on coloured top, 2-line terms with `…`, small `Checked` stamp (no "Working is not guaranteed" line on cards — disclaimer stays on Terms, FAQ, details page and footer), combined expiry+unlock footer row, then "View coupon".
  - Footer sticks to bottom via shared `Layout` flex column `min-h-dvh`, `main` `flex-1`, footer in normal flow with phone safe-area bottom padding so fixed bottom nav never covers it.
  - Dark mode fully removed (`theme.ts` deleted, theme toggle button removed, dark CSS variables/rules removed; site is light-only).
  - Get page Refresh button restyled as a clean bordered pill with spinning icon and disabled/loading state.
- `npm run build` passes (`tsc -b && vite build`).
- Not committed, not pushed, not deployed. No SQL, migration, Supabase call, login, coin rule, unlock, report logic or route changes. No new routes added (`Common` stays as the Home page tab). No features, options, tabs, buttons, fields or pages removed or hidden. No sample coupons hardcoded. No new libraries.

## What is done

### Step 1: Theme
- Theme tokens in one place in `src/index.css` (`:root`, with `--color-common` also mapped in `@theme inline`):
  - Cream `#FBF5EA` (`--color-cream`), dark brown text `#2A1B14` (`--color-ink`), muted `#6B564A` (`--color-ink-muted`), tomato `#C8372D` (`--color-tomato`), marigold `#F2B134` (`--color-marigold`), Common green `#1F5C46` (`--color-common`), dots/dashed `#D8C7AE` (`--color-line`).
- Fonts: headings `'Bricolage Grotesque', system-ui, -apple-system, 'Segoe UI', sans-serif` (weight `800`); body `'DM Sans', system-ui, -apple-system, 'Segoe UI', sans-serif` (weight `400`, `700` bold supported). Loaded in `index.html` (`Bricolage+Grotesque:wght@800` and `DM+Sans:wght@400;700`). No purple.

### Step 2: Buttons
- Shared `src/components/Button.tsx` + `.app-button-*` styles in `src/index.css` (`@layer components`):
  - Pill shape (`999px`), `min-height: 48px`, default side padding `24px` (`10px 24px`), bold text.
  - `primary` tomato `#C8372D` with white text; `secondary` `#2A1B14` border; kept `ghost` and `danger`, plus `success` (`#2f7a4f`) for green approve buttons. Legacy button CSS blocks kept.
  - Hover lift 3px (`translateY(-3px)`) with marigold bottom shadow; active press back to `translateY(0)`; visible tomato focus outline; disabled faded (`opacity: 0.45`) with no movement.
  - **Padding root cause fixed:** unlayered `button { padding: 0 }` overrode Tailwind v4 `@layer utilities` classes. Moved `button` reset and `:focus-visible` into `@layer base`, `.app-button-*` into `@layer components`.
- All raw `<button>` elements replaced with shared `<Button>` keeping identical click handlers, `disabled`, `role` and `aria-*` attributes.

### Step 3: Header and navigation (`src/components/Layout.tsx`)
- Large `"CouponLoop"` name (`28px` phones, `36px` `sm:` and up, Bricolage Grotesque 800 tomato), round `%` badge and tagline kept.
- Marigold coin pill (`bg-marigold`, dark `₹` circle, coin count and `"coins"` label) visible on phones and desktop.
- Clear rounded-pill desktop nav links: `Get`, `Share`, `My coupons`, `Wallet`, `Notifications` (to existing `/notifications`) and `Admin` (to existing `/admin`, admins only), `flex-wrap` so they wrap rather than overflow.
- Kept header notification bell (`/notifications`), Install app, theme toggle, Sign in (`handleSignIn`), account menu and Sign out (`signOut`), footer links, footer Sign in, and the 4-item mobile bottom nav. Added `Notifications` and `Admin` (admins only) to the account dropdown for easy phone access.
- `"Common"` stays on the Home page tab only — no Common nav route added.
- Base `a` and heading rules moved to `@layer base` in `src/index.css` so nav/link-button colours render correctly.

### Step 4: Home top section (`src/pages/HomePage.tsx`)
- Only the top hero `<section>` changed (search, category filter, Protected/Common tabs, tier filters, Refresh, Retry, Clear filters and coupon list below untouched).
- Headline `"Unused coupon?"` then `"Pass it on."` (tomato) at `clamp(40px, 7vw, 76px)`, line `"Share what you won't use. Pick up what you will."`, floating marigold `₹` coin (`.coin-float`, off with reduced motion, `pointer-events: none`), and `"How it works"` steps (`Share`, `Unlock`, `Report and earn coins`) plus kept `/how-it-works` and `/faq` links and info pills.
- `"Share a coupon"` secondary button-link goes to existing `/share`.

### Extra requested fix: "Get a coupon" smooth scroll (`src/pages/HomePage.tsx`)
- `"Get a coupon"` is now a shared `<Button type="button" onClick={scrollToCouponList}>` that scrolls to the coupon list `<section id="coupon-list">` on the same page via `target.scrollIntoView({ behavior, block: 'start' })`.
- Checks `window.matchMedia('(prefers-reduced-motion: reduce)').matches`: uses `'smooth'` normally and `'auto'` (instant jump, no smooth scrolling) when reduced motion is on.
- Coupon list section has `scroll-mt-6` so it stops slightly below the top edge with breathing room.

### Step 5: Coupon cards (`src/components/CouponTicket.tsx`, grid in `src/pages/HomePage.tsx`, styles in `src/index.css`)
- **White ticket card:** `bg-white`, `20px` corners (`rounded-[20px]`), soft drop shadow (`0 10px 26px -14px rgba(42,27,20,0.2)`). Extra rule keeps white ticket surface and dark readable text colours in dark mode too.
- **Coloured top with type and large offer:**
  - Protected: tomato `#C8372D` with white text.
  - Premium: marigold `#F2B134` with dark `#2A1B14` text.
  - Common: green `#1F5C46` with white text.
  - Shows type pill (`Protected` / `Premium` / `Common`), full `coupon.discountText` as large heading (`32px`–`36px`, weight 800), brand and category.
- **Dashed tear line:** horizontal `2px` dashed line (`border-line` `#D8C7AE`) with side ticket notches separating coloured top from white body.
- **Below tear line:**
  - Conditions: `coupon.minOrder` (bold, e.g. minimum order price text from real data) and full `coupon.terms` (no longer clamped to 2 lines), plus the existing `Stamp` (`label="Checked"`, same note, still only when `showStamp` and `status === 'approved'`).
  - Expiry: `Valid till` showing `No expiry` when `coupon.hasNoExpiry` is true, otherwise `formatExpiry(coupon.expiresOn)`, with the existing `expiringSoon` warning and `(today)` / `(N days left)` text kept.
  - Existing price/unlock text from real data kept verbatim: `Unlock:` label and the exact existing per-kind/per-tier contents (`Watch test ad or <CoinBadge NORMAL_UNLOCK_COST>` for normal protected and Common coupons, `<CoinBadge PREMIUM_UNLOCK_COST>` for Premium), using `COINS.NORMAL_UNLOCK_COST` and `COINS.PREMIUM_UNLOCK_COST` constants.
  - Existing action kept: entire card remains a `<Link to={href}>` (`to` prop or default `/coupon/${coupon.id}`), now with a clear `"View coupon →"` footer affordance.
- **Grid (`src/pages/HomePage.tsx`):** `grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-3` — 1 column on phones, 2 on `sm` and 3 on `lg` (2–3 on wider screens). `CouponTicket` is only rendered on `HomePage` (checked with grep).
- **Hover and load animations:**
  - Hover (mouse/fine pointer only): lifts `10px` and tilts slightly (`translateY(-10px) rotate(-1.4deg)`) with a deeper soft shadow.
  - On load: `.coupon-ticket-enter` fades and slides up (`opacity: 0, translateY(20px)` → `opacity: 1, translateY(0)`), one after another using `animationDelay` derived from optional `index` prop (`55ms` stagger, capped). Entrance runs on `<article>` and hover transform on inner `<Link>` so they never conflict after load.
  - Reduced motion: explicitly disables entrance animation and hover lift/tilt.

### Step 6: Cursor light (`src/components/CursorLight.tsx`, mounted in `src/components/Layout.tsx`, styles in `src/index.css`)
- One small component `src/components/CursorLight.tsx` rendering a fixed, non-interactive layer (`pointer-events: none`, `aria-hidden="true"`, `z-index: 0`) with two parts:
  - **Dotted background:** `.cursor-light-dots` uses `radial-gradient(circle, #D8C7AE 1.2px, transparent 1.2px)` with `background-size: 22px 22px` (`1.2px` `#D8C7AE` dots on a `22px` grid).
  - **Soft marigold light:** `.cursor-light-glow` is a `560px × 560px` circle (`280px` radius) with a soft marigold radial gradient fading from `rgba(242, 177, 52, 0.34)` to transparent.
- **CSS vars `--x` and `--y`, no React state:** `window` `pointermove` listener updates `--x` and `--y` via `glowRef.current.style.setProperty(...)`; position is applied with `transform: translate3d(calc(var(--x) - 280px), calc(var(--y) - 280px), 0)` (GPU-friendly transform, centred on cursor).
- **Buttons stay clickable:** both the wrapper and child layers have `pointer-events: none` so every click, link and hover passes straight through.
- **Off on touch screens and reduced motion:**
  - CSS shows `.cursor-light-root` (`display: block`) **only** inside `@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)`; otherwise `display: none`.
  - JS handler also checks that media query matches and ignores `event.pointerType === 'touch'`, and removes the listener on unmount.
- **Text stays easy to read:** the light/dots layer sits behind content (`z-0`), while header, offline/setup banners, `<main>` and footer in `Layout.tsx` have `relative z-10` (mobile bottom nav already `z-40`, skip link `z-[100]`, modal uses native `<dialog>` top layer). Cards keep solid backgrounds and page text renders cleanly on top of the light.

## Files changed
Across Steps 1–6 (this round touched `src/pages/HomePage.tsx`, `src/components/CouponTicket.tsx`, `src/components/CursorLight.tsx` [new], `src/components/Layout.tsx`, `src/index.css`, and this file):
1. `index.html` — Google Fonts link for Bricolage Grotesque (800) and DM Sans (400, 700).
2. `src/index.css` — theme tokens; layered button reset and `.app-button-*`; base `a`/heading rules; `.coin-float`; Step 5 `.coupon-ticket-card` / `.coupon-ticket-enter` + dark-mode card readability and reduced-motion overrides; Step 6 `.cursor-light-root` / `.cursor-light-dots` / `.cursor-light-glow` with touch/reduced-motion media query.
3. `src/components/Button.tsx` — `success` variant, clean `app-button-*` classes, font-size `sizeClasses`.
4. `src/components/Layout.tsx` — `<Button>` conversions; Step 3 header/nav updates; mounted `<CursorLight />` and added `relative z-10` to content sections.
5. `src/pages/HomePage.tsx` — `<Button>` conversions; Step 4 hero; `"Get a coupon"` smooth-scroll button + `id="coupon-list"` target; Step 5 responsive 1/2/3-column coupon grid with `index` passed to `CouponTicket`.
6. `src/components/CouponTicket.tsx` — Step 5 ticket card redesign (coloured top, dashed tear line, conditions/expiry/unlock/action body, entrance animation delay prop).
7. `src/components/CursorLight.tsx` — **new** Step 6 cursor light component.
8. `src/pages/SharePage.tsx` — submit `<button>` → `<Button>`.
9. `src/pages/MyCouponsPage.tsx` — tab, report-toggle and submit-report `<button>`s → `<Button>`.
10. `src/pages/NotificationsPage.tsx` — notification mark-as-read `<button>` → `<Button>`.
11. `src/pages/CouponDetailsPage.tsx` — cancel `<button>` → `<Button>`.
12. `src/pages/AdminPage.tsx` — all 14 raw `<button>`s → `<Button>` (success/danger/secondary variants).
13. `src/components/Modal.tsx` — close `×` `<button>` → `<Button>`.
14. `src/pages/PublicInfoPages.tsx` — `app-button-base` `Link` padding aligned to `px-6`.
15. `REDESIGN_PROGRESS.md` — this file.

## What is next (not started — waiting for your go-ahead)
- **Step 7: Other pages** — apply the same colours, fonts, cards and buttons to Share, Coupon details, My coupons, Wallet, Notifications, Admin, Privacy, Terms, Contact and FAQ (the pages that exist), one page at a time, keeping every field and control and all existing handlers/logic. Note: `MyCouponsPage.tsx` renders its own card rows rather than `CouponTicket`, so it will be styled consistently when its turn comes.
- **Step 8: Final check** — verify every button and link works, no sideways scroll at `360px` width, all animations stop when reduced motion is on, `npm run build` and `npm test` pass, and list anything not finished.

## How to verify locally
- In Terminal: `cd "/Users/sujashgupta/Desktop/Coupon Loop"` then `npm run dev`, and open `http://localhost:5173` (hard refresh **Cmd + Shift + R** if the service worker serves cached assets).
- Click **"Get a coupon"** in the hero: page smooth-scrolls to the coupon list. Turn on macOS **Reduce motion** (System Settings → Accessibility → Display → Reduce motion) and confirm it jumps instantly, card entrance animations and hover tilt are off, the hero coin stops, and the cursor light disappears.
- Check coupon cards: white ticket, 20px corners, tomato/marigold/green coloured top by type, dashed tear line, conditions, expiry/`No expiry`, unlock info and click-through to `/coupon/:id`. Hover lifts 10px and tilts slightly. Grid is 1 col on phones, 2 on `sm`, 3 on `lg`.
- On a desktop browser with a mouse, move the pointer over the page: `1.2px` `#D8C7AE` dots every `22px` and a soft marigold light follow the cursor while buttons/links stay clickable and text stays crisp.
