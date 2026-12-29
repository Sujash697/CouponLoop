## Tasks

- [x] 1. Every ad unlock needs a new ad: start time saved on the server only when the ad starts, full countdown checked, record deleted after use.
- [x] 2. Revoke execute from public, anon and authenticated on internal helper functions the app never calls.
- [x] 3. Reject failure reports with a null, empty or unknown reason.
- [x] 4. Block a new unlock while a held coupon is unreported. "Not used yet" counts as reported, maximum 2 unused. Ignore expired ones and unused no-expiry ones older than 30 days.
- [x] 5. Admin-only "All coupons" tab: current and past coupons, search, filters, history, edit details, mark removed (never delete), restore if never unlocked, refund once if paid and unreported, "Show code" button that is logged. Check is_admin() on the server.
