// CouponLoop: self-service account & data deletion.
// Secrets required in Supabase Edge Function Secrets (never in frontend/git):
//   - SERVICE_ROLE_KEY  (custom secret; Supabase reserves SUPABASE_ prefix)
// Built-in env vars provided by Supabase:
//   - SUPABASE_URL
//   - SUPABASE_ANON_KEY
//
// Privacy guarantee: never logs user emails, codes, PINs, or screenshot paths.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const STORAGE_BUCKET = 'coupon-screenshots';
const REMOVE_BATCH_SIZE = 100;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function listAllUserFiles(
  // deno-lint-ignore no-explicit-any
  admin: any,
  prefix: string,
): Promise<string[]> {
  const paths: string[] = [];
  const queue: string[] = [prefix];

  while (queue.length > 0) {
    const current = queue.shift()!;
    let offset = 0;

    while (true) {
      const { data, error } = await admin.storage
        .from(STORAGE_BUCKET)
        .list(current, { limit: 100, offset });

      if (error) {
        throw new Error('Could not list stored files for deletion.');
      }
      if (!data || data.length === 0) break;

      for (const item of data) {
        if (!item?.name) continue;
        const fullPath = `${current}/${item.name}`;
        // In Supabase Storage, folder entries have id === null / no metadata.
        if (item.id === null || item.metadata === null) {
          queue.push(fullPath);
        } else {
          paths.push(fullPath);
        }
      }

      if (data.length < 100) break;
      offset += data.length;
    }
  }

  return paths;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Account deletion is temporarily unavailable.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Sign in required.' }, 401);
  }
  const jwt = authHeader.slice('Bearer '.length).trim();
  if (!jwt) {
    return jsonResponse({ error: 'Sign in required.' }, 401);
  }

  // Verify the caller's JWT with the anon client.
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Invalid or expired session. Please sign in again.' }, 401);
  }

  const userId = userData.user.id;
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Block admin self-deletion to protect audit logs.
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();

  if (profileError) {
    return jsonResponse({ error: 'Could not verify account role.' }, 500);
  }
  if (profile?.role === 'admin') {
    return jsonResponse(
      { error: 'Admin accounts cannot be self-deleted to protect audit logs.' },
      403,
    );
  }

  // Remove all private Storage files under <user_id>/ in coupon-screenshots.
  try {
    const filePaths = await listAllUserFiles(admin, userId);
    for (let i = 0; i < filePaths.length; i += REMOVE_BATCH_SIZE) {
      const batch = filePaths.slice(i, i + REMOVE_BATCH_SIZE);
      const { error: removeError } = await admin.storage
        .from(STORAGE_BUCKET)
        .remove(batch);
      if (removeError) {
        return jsonResponse({ error: 'Could not remove uploaded screenshots.' }, 500);
      }
    }
  } catch {
    return jsonResponse({ error: 'Could not clean up stored files.' }, 500);
  }

  // Release any coupons currently reserved by this user so the foreign key
  // (reserved_by without ON DELETE SET NULL) does not block deletion.
  const { error: releaseError } = await admin
    .from('coupons')
    .update({ status: 'approved', reserved_by: null, reserved_until: null })
    .eq('status', 'reserved')
    .eq('reserved_by', userId);

  if (releaseError) {
    return jsonResponse({ error: 'Could not release active coupon reservations.' }, 500);
  }

  const { error: clearReservedError } = await admin
    .from('coupons')
    .update({ reserved_by: null, reserved_until: null })
    .eq('reserved_by', userId);

  if (clearReservedError) {
    return jsonResponse({ error: 'Could not clear reservation references.' }, 500);
  }

  // Remove any public cover photos for coupons owned by this user.
  const { data: userCoupons } = await admin
    .from('coupons')
    .select('id')
    .eq('sharer_id', userId);

  for (const row of userCoupons ?? []) {
    if (!row?.id) continue;
    const { data: coverFiles } = await admin.storage.from('coupon-covers').list(row.id, { limit: 50 });
    const coverTargets = (coverFiles ?? [])
      .filter((f: { name?: string; id?: string | null }) => f.name && f.id !== null)
      .map((f: { name: string }) => `${row.id}/${f.name}`);
    if (coverTargets.length > 0) {
      await admin.storage.from('coupon-covers').remove(coverTargets);
    }
  }

  // Delete the auth user; foreign keys cascade to profiles, coupons, secrets,
  // unlocks, unlock_attempts, proofs, notifications, coin_transactions, autofill_usage.
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    return jsonResponse({ error: 'Could not delete account right now.' }, 500);
  }

  return jsonResponse({ deleted: true });
});
