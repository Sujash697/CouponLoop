// CouponLoop: admin-only public cover publishing & cleanup.
// Keeps cropped covers private in `coupon-screenshots` until the admin approves.
// Full screenshots NEVER leave `coupon-screenshots`.
// Secrets required in Supabase Edge Function Secrets:
//   - SERVICE_ROLE_KEY  (custom secret; Supabase reserves SUPABASE_ prefix)
// Built-in env vars:
//   - SUPABASE_URL
//   - SUPABASE_ANON_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PRIVATE_BUCKET = 'coupon-screenshots';
const PUBLIC_BUCKET = 'coupon-covers';

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function deleteFolder(
  // deno-lint-ignore no-explicit-any
  admin: any,
  bucket: string,
  prefix: string,
): Promise<void> {
  const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 100 });
  if (error || !data || data.length === 0) return;
  const targets = data
    .filter((item: { name?: string; id?: string | null }) => item.name && item.id !== null)
    .map((item: { name: string }) => `${prefix}/${item.name}`);
  if (targets.length > 0) {
    await admin.storage.from(bucket).remove(targets);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Cover service is not configured.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!jwt) {
    return jsonResponse({ error: 'Sign in required.' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Invalid session.' }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Strict server-side admin check.
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, is_blocked')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profileError || !profile || profile.role !== 'admin' || profile.is_blocked) {
    return jsonResponse({ error: 'Admin access required.' }, 403);
  }

  let body: { action?: string; couponId?: string; removeOldPath?: string | null };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body.' }, 400);
  }

  const couponId = typeof body.couponId === 'string' ? body.couponId.trim() : '';
  if (!/^[0-9a-f-]{36}$/i.test(couponId)) {
    return jsonResponse({ error: 'Invalid coupon ID.' }, 400);
  }

  if (body.action === 'publish') {
    const { data: coupon } = await admin
      .from('coupons')
      .select('id, status, cover_path')
      .eq('id', couponId)
      .maybeSingle();

    if (!coupon || coupon.status !== 'approved') {
      return jsonResponse({ error: 'Only approved coupons can have public covers.' }, 400);
    }

    const { data: secret } = await admin
      .from('coupon_secrets')
      .select('pending_cover_path')
      .eq('coupon_id', couponId)
      .maybeSingle();

    const pendingPath = secret?.pending_cover_path;
    if (!pendingPath) {
      return jsonResponse({ published: false, coverPath: coupon.cover_path ?? null });
    }

    const { data: fileBlob, error: downloadError } = await admin.storage
      .from(PRIVATE_BUCKET)
      .download(pendingPath);

    if (downloadError || !fileBlob) {
      return jsonResponse({ error: 'Could not read private cover image.' }, 500);
    }

    const extMatch = pendingPath.match(/\.(jpg|jpeg|png|webp)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const publicPath = `${couponId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await admin.storage
      .from(PUBLIC_BUCKET)
      .upload(publicPath, fileBlob, {
        contentType,
        cacheControl: '86400',
        upsert: false,
      });

    if (uploadError) {
      return jsonResponse({ error: 'Could not publish cover image.' }, 500);
    }

    const { error: updateError } = await admin
      .from('coupons')
      .update({ cover_path: publicPath, updated_at: new Date().toISOString() })
      .eq('id', couponId);

    if (updateError) {
      await admin.storage.from(PUBLIC_BUCKET).remove([publicPath]);
      return jsonResponse({ error: 'Could not save cover reference.' }, 500);
    }

    if (coupon.cover_path && coupon.cover_path !== publicPath) {
      await admin.storage.from(PUBLIC_BUCKET).remove([coupon.cover_path]);
    }

    return jsonResponse({ published: true, coverPath: publicPath });
  }

  if (body.action === 'delete_public') {
    await deleteFolder(admin, PUBLIC_BUCKET, couponId);
    return jsonResponse({ deleted: true });
  }

  if (body.action === 'delete_old') {
    const oldPath = typeof body.removeOldPath === 'string' ? body.removeOldPath.trim() : '';
    if (oldPath && oldPath.startsWith(`${couponId}/`) && !oldPath.includes('..')) {
      await admin.storage.from(PUBLIC_BUCKET).remove([oldPath]);
    }
    return jsonResponse({ deleted: true });
  }

  return jsonResponse({ error: 'Unknown action.' }, 400);
});
