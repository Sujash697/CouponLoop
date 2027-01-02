// CouponLoop: scheduled screenshot retention cleanup.
// Deploy as a Supabase Edge Function and schedule it daily.
// Set the custom secret SERVICE_ROLE_KEY only in Supabase secrets
// (never in VITE_ env vars, Cloudflare Pages, or GitHub).
// Note: Supabase reserves the SUPABASE_ prefix for built-in env vars.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY');

Deno.serve(async () => {
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: 'Missing server configuration (SUPABASE_URL or SERVICE_ROLE_KEY)' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Expire dated coupons. No-expiry coupons are deliberately excluded.
  const { data: expiredCount, error: expireError } = await admin.rpc('expire_coupons');
  if (expireError) {
    return new Response(
      JSON.stringify({ error: `expire_coupons failed: ${expireError.message}` }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }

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
    const { error: removeError } = await admin.storage
      .from('coupon-screenshots')
      .remove(uniquePaths);
    if (removeError) {
      return new Response(
        JSON.stringify({ error: `storage cleanup failed: ${removeError.message}`, expired: expiredCount ?? 0 }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      );
    }
  }

  // Sweep public coupon covers for expired, closed, removed, deleted, or replaced coupons.
  let coversRemoved = 0;
  const { data: coverFolders } = await admin.storage.from('coupon-covers').list('', { limit: 500 });
  for (const folder of coverFolders ?? []) {
    if (!folder?.name || !/^[0-9a-f-]{36}$/i.test(folder.name)) continue;
    const { data: couponRow } = await admin
      .from('coupons')
      .select('status, cover_path')
      .eq('id', folder.name)
      .maybeSingle();

    const { data: files } = await admin.storage.from('coupon-covers').list(folder.name, { limit: 50 });
    const staleFiles = (files ?? [])
      .filter((file) => {
        if (!file?.name || file.id === null) return false;
        const fullPath = `${folder.name}/${file.name}`;
        if (!couponRow || !['approved', 'reserved', 'unlocked'].includes(couponRow.status)) return true;
        return couponRow.cover_path !== fullPath;
      })
      .map((file) => `${folder.name}/${file.name}`);

    if (staleFiles.length > 0) {
      const { error: coverRemoveError } = await admin.storage.from('coupon-covers').remove(staleFiles);
      if (!coverRemoveError) coversRemoved += staleFiles.length;
    }
  }

  return new Response(
    JSON.stringify({ expired: expiredCount ?? 0, removed: uniquePaths.length, coversRemoved }),
    { headers: { 'Content-Type': 'application/json' } },
  );
});
