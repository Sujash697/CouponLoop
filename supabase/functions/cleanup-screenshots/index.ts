// CouponLoop: scheduled screenshot retention cleanup.
// Deploy as a Supabase Edge Function and schedule it daily.
// SUPABASE_SERVICE_ROLE_KEY must exist only in Supabase secrets, never in VITE_ env vars.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

Deno.serve(async () => {
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response('Missing server configuration', { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Expire dated coupons. No-expiry coupons are deliberately excluded.
  await admin.rpc('expire_coupons');

  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);

  const removablePaths: string[] = [];

  // Closed unlock/proof screenshots: 30 days after admin closure.
  const { data: closedUnlocks } = await admin
    .from('unlocks')
    .select('id,closed_at')
    .not('closed_at', 'is', null)
    .lte('closed_at', cutoff.toISOString());

  for (const unlock of closedUnlocks ?? []) {
    const { data: proofs } = await admin
      .from('proofs')
      .select('screenshot_path')
      .eq('unlock_id', unlock.id);
    for (const proof of proofs ?? []) {
      if (proof.screenshot_path) removablePaths.push(proof.screenshot_path);
    }
  }

  // Unused coupon screenshots: 30 days after expiry.
  const { data: expiredCoupons } = await admin
    .from('coupons')
    .select('id,expires_on,has_no_expiry,status')
    .eq('status', 'expired')
    .eq('has_no_expiry', false);

  for (const coupon of expiredCoupons ?? []) {
    if (!coupon.expires_on) continue;
    const expiry = new Date(`${coupon.expires_on}T23:59:59Z`);
    const removeAfter = new Date(expiry);
    removeAfter.setUTCDate(removeAfter.getUTCDate() + 30);
    if (removeAfter > new Date()) continue;

    const { data: secret } = await admin
      .from('coupon_secrets')
      .select('screenshot_path')
      .eq('coupon_id', coupon.id)
      .maybeSingle();
    if (secret?.screenshot_path) removablePaths.push(secret.screenshot_path);
  }

  const uniquePaths = [...new Set(removablePaths)].slice(0, 500);
  if (uniquePaths.length > 0) {
    await admin.storage.from('coupon-screenshots').remove(uniquePaths);
  }

  return new Response(JSON.stringify({ removed: uniquePaths.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
