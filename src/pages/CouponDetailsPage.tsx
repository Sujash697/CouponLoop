import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { CoinBadge } from '../components/CoinBadge';
import { Modal } from '../components/Modal';
import { SignInModal } from '../components/SignInPrompt';
import { Stamp } from '../components/Stamp';
import { COINS } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import { supabase } from '../lib/supabase';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import { testAdProvider } from '../ads/TestAdProvider';

interface LiveCouponDetail {
  id: string;
  brand: string;
  category: string;
  discount_text: string;
  min_order: string | null;
  terms: string;
  expires_on: string | null;
  has_no_expiry: boolean;
  tier: 'normal' | 'premium';
  coupon_kind: 'protected' | 'common';
  status: string;
  source: string | null;
  where_to_use: string | null;
  offer_type: string | null;
}

function formatExpiry(isoDate: string | null, hasNoExpiry: boolean): string {
  if (hasNoExpiry || !isoDate) return 'No expiry';
  const date = new Date(isoDate + 'T00:00:00');
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function CouponDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { configured, user, profile, refreshProfile } = useAuth();
  const [coupon, setCoupon] = useState<LiveCouponDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [adOpen, setAdOpen] = useState(false);
  const [adSeconds, setAdSeconds] = useState(5);
  const [adError, setAdError] = useState<string | null>(null);
  const [reservedUntil, setReservedUntil] = useState<string | null>(null);
  const [commonUnlockReady, setCommonUnlockReady] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [secret, setSecret] = useState<{ code: string; pin: string | null; redeem_link: string | null } | null>(null);
  const secretRef = useRef<{ code: string; pin: string | null; redeem_link: string | null } | null>(null);
  const reservedRef = useRef<string | null>(null);
  const adTickHandler = useRef<((event: Event) => void) | null>(null);

  useEffect(() => {
    secretRef.current = secret;
    reservedRef.current = reservedUntil;
  }, [secret, reservedUntil]);

  useEffect(() => {
    const client = supabase;
    if (!configured || !client || !id) return;
    let active = true;
    const loadDetail = async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      const { data, error: rpcError } = await client.rpc('public_coupon_preview', {
        p_coupon_id: id,
      });
      if (!active) return;
      if (rpcError) {
        if (!silent) {
          setError(navigator.onLine
            ? 'Coupon details could not be loaded. Please retry.'
            : 'You are offline. Reconnect to view this coupon.');
        }
      } else {
        const rows = (data ?? []) as LiveCouponDetail[];
        setCoupon(rows[0] ?? null);
      }
      if (!silent) setLoading(false);
    };
    void loadDetail(false);
    return () => {
      active = false;
    };
  }, [configured, id]);

  useLiveRefresh(() => {
    if (!supabase || !id || secretRef.current || reservedRef.current) return;
    void supabase.rpc('public_coupon_preview', { p_coupon_id: id }).then(({ data, error: rpcError }) => {
      if (rpcError || secretRef.current || reservedRef.current) return;
      const rows = (data ?? []) as LiveCouponDetail[];
      setCoupon(rows[0] ?? null);
    });
  }, Boolean(configured && supabase && id));

  useEffect(() => {
    return () => {
      testAdProvider.cancel();
      if (adTickHandler.current) {
        window.removeEventListener('couponloop:test-ad-tick', adTickHandler.current);
        adTickHandler.current = null;
      }
    };
  }, []);

  const startUnlock = async () => {
    if (unlocking) return;
    setError(null);
    setMessage(null);
    if (!supabase || !id) return;
    if (!user) {
      setError('Sign in before unlocking this coupon.');
      return;
    }
    setUnlocking(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('start_unlock', { p_coupon_id: id });
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      setConfirmOpen(false);
      const unlockState = data as { coupon_kind?: 'protected' | 'common'; reserved_until?: string | null } | null;
      if (unlockState?.coupon_kind === 'common') {
        setCommonUnlockReady(true);
        setReservedUntil(null);
      } else {
        setCommonUnlockReady(false);
        setReservedUntil(unlockState?.reserved_until ?? null);
      }
    } finally {
      setUnlocking(false);
    }
  };

  const cancelUnlock = async () => {
    testAdProvider.cancel();
    if (adTickHandler.current) {
      window.removeEventListener('couponloop:test-ad-tick', adTickHandler.current);
      adTickHandler.current = null;
    }
    if (!supabase || !id) return;
    // Also clears any unused server-side ad start for Common coupons.
    await supabase.rpc('cancel_unlock', { p_coupon_id: id });
    setCommonUnlockReady(false);
    setReservedUntil(null);
    setAdOpen(false);
  };

  const completeUnlock = async (method: 'coins' | 'ad') => {
    if (unlocking || !supabase || !id) return;
    setError(null);
    setUnlocking(true);
    try {
      const { error: rpcError } = await supabase.rpc('complete_unlock', {
        p_coupon_id: id,
        p_method: method,
        p_ad_completed: method === 'ad',
      });
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      setAdOpen(false);
      setReservedUntil(null);
      setCommonUnlockReady(false);
      await refreshProfile();

      const secretResult = await supabase.rpc('get_my_coupon_secret', { p_coupon_id: id });
      if (secretResult.error) {
        setError(secretResult.error.message);
        return;
      }
      const rows = (secretResult.data ?? []) as Array<{ code: string; pin: string | null; redeem_link: string | null }>;
      setSecret(rows[0] ?? null);
      setMessage('Coupon unlocked. Use it soon and report the result later.');
    } finally {
      setUnlocking(false);
    }
  };

  const startTestAd = async () => {
    if (unlocking || adOpen || !supabase || !id) return;
    setAdError(null);
    setUnlocking(true);
    let rpcError: { message: string } | null = null;
    try {
      const result = await supabase.rpc('start_ad_unlock', { p_coupon_id: id });
      rpcError = result.error;
    } finally {
      setUnlocking(false);
    }
    if (rpcError) {
      setError(rpcError.message);
      setAdOpen(false);
      return;
    }
    setError(null);
    setAdSeconds(5);
    setAdOpen(true);

    const tick = (event: Event) => {
      const detail = (event as CustomEvent<{ seconds: number }>).detail;
      setAdSeconds(detail.seconds);
    };
    adTickHandler.current = tick;
    window.addEventListener('couponloop:test-ad-tick', tick);

    testAdProvider.showRewardedAd(
      (reward) => {
        if (adTickHandler.current) {
          window.removeEventListener('couponloop:test-ad-tick', adTickHandler.current);
          adTickHandler.current = null;
        }
        if (reward.completed) {
          setAdOpen(false);
          void completeUnlock('ad');
        }
      },
      (unavailableMessage) => {
        if (adTickHandler.current) {
          window.removeEventListener('couponloop:test-ad-tick', adTickHandler.current);
          adTickHandler.current = null;
        }
        setAdError(unavailableMessage);
        setAdOpen(false);
        void cancelUnlock();
      },
    );
  };

  if (loading) return <div className="rounded-[8px] border-2 border-line bg-paper px-6 py-10 text-center text-ink-muted">Loading coupon…</div>;

  if (!coupon) {
    return (
      <div className="mx-auto max-w-2xl rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-12 text-center">
        <p className="font-heading text-2xl font-bold text-ink">Coupon not found</p>
        <p className="mt-2 text-[15px] text-ink-muted">It may have been taken, expired, or was never approved.</p>
        <Link to="/" className="mt-4 inline-block font-semibold text-tomato">Back to coupons</Link>
      </div>
    );
  }

  const isPremium = coupon.tier === 'premium';
  const isCommon = coupon.coupon_kind === 'common';

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link to="/" className="inline-flex items-center gap-1 text-[14px] font-semibold text-ink-muted no-underline hover:text-ink"><span aria-hidden="true">←</span> Back to coupons</Link>

      <div className="overflow-hidden rounded-[8px] border-2 border-line-dark bg-paper shadow-[var(--shadow-ticket)]">
        <div className="border-b-2 border-dashed border-line bg-cream-deep px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-heading text-[13px] font-bold uppercase tracking-[0.14em] text-ink-muted">{coupon.brand} · {coupon.category}</p>
              <h1 className="mt-2 font-heading text-[36px] font-extrabold leading-none text-tomato sm:text-[42px]">{coupon.discount_text}</h1>
              <p className="mt-2 text-[16px] text-ink-muted">{coupon.min_order || 'No minimum order'}</p>
            </div>
            <div className="flex flex-col items-start gap-2">
              <span className={['inline-block rounded-full px-3 py-1 text-[12px] font-bold uppercase tracking-[0.08em]', isPremium ? 'bg-marigold text-[#5a3e00]' : 'border border-line-dark bg-paper text-ink-muted'].join(' ')}>{isPremium ? 'Premium coupon' : 'Normal coupon'}</span>
              {coupon.status === 'approved' ? <Stamp label="Checked" tone="approved" note="Details reviewed. Working is not guaranteed." /> : null}
            </div>
          </div>
        </div>

        <div className="space-y-5 px-5 py-5 sm:px-6">
          {error ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">{error}</div> : null}
          {message ? <div className="rounded-[6px] border border-success/30 bg-success-soft px-4 py-3 text-[14px] text-success" role="status">{message}</div> : null}

          {secret ? (
            <section className="rounded-[8px] border-2 border-success/40 bg-success-soft p-4">
              <p className="font-heading text-[20px] font-bold text-success">Coupon unlocked</p>
              <dl className="mt-3 space-y-3 text-[15px]">
                <div><dt className="text-[12px] font-bold uppercase text-ink-muted">Code</dt><dd className="mt-1 break-all font-mono font-bold text-ink">{secret.code}</dd></div>
                {secret.pin ? <div><dt className="text-[12px] font-bold uppercase text-ink-muted">PIN</dt><dd className="mt-1 font-mono font-bold text-ink">{secret.pin}</dd></div> : null}
                {secret.redeem_link ? <div><dt className="text-[12px] font-bold uppercase text-ink-muted">Redemption link</dt><dd className="mt-1 break-all"><a href={secret.redeem_link} target="_blank" rel="noreferrer">{secret.redeem_link}</a></dd></div> : null}
              </dl>
            </section>
          ) : null}

          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-[12px] font-bold uppercase tracking-[0.06em] text-ink-muted">Valid till</dt><dd className="mt-1 text-[16px] font-semibold text-ink">{formatExpiry(coupon.expires_on, coupon.has_no_expiry)}</dd></div>
            <div><dt className="text-[12px] font-bold uppercase tracking-[0.06em] text-ink-muted">Source</dt><dd className="mt-1 text-[16px] font-semibold text-ink">{coupon.source || 'Not provided'}</dd></div>
            <div><dt className="text-[12px] font-bold uppercase tracking-[0.06em] text-ink-muted">Where to use</dt><dd className="mt-1 text-[16px] font-semibold text-ink">{coupon.where_to_use || 'Not provided'}</dd></div>
            <div><dt className="text-[12px] font-bold uppercase tracking-[0.06em] text-ink-muted">Offer type</dt><dd className="mt-1 text-[16px] font-semibold text-ink">{coupon.offer_type || 'Not provided'}</dd></div>
          </dl>

          <div><h2 className="text-[12px] font-bold uppercase tracking-[0.06em] text-ink-muted">Terms</h2><p className="mt-1.5 text-[15px] leading-relaxed text-ink">{coupon.terms}</p></div>

          {reservedUntil || commonUnlockReady ? (
            <section className="rounded-[8px] border-2 border-marigold bg-marigold-soft p-4">
              <p className="font-heading text-[20px] font-bold text-ink">{isCommon ? 'Unlock this Common coupon' : 'Reserved for you'}</p>
              <p className="mt-1 text-[14px] text-ink-muted">
                {isCommon
                  ? 'Common coupons are not reserved. Watch a 5-second test ad or pay 5 coins each time; report each unlock before starting another. No coins will be awarded to the sharer.'
                  : 'Complete the unlock within 2 minutes. Until then, this coupon is held for you.'}
              </p>
              {isCommon ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button onClick={() => void completeUnlock('coins')} disabled={unlocking || adOpen || (profile?.coin_balance ?? 0) < COINS.NORMAL_UNLOCK_COST}>Pay {COINS.NORMAL_UNLOCK_COST} coins</Button>
                  <Button variant="secondary" onClick={() => void startTestAd()} disabled={unlocking || adOpen}>Watch test ad</Button>
                </div>
              ) : !isPremium ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button onClick={() => void completeUnlock('coins')} disabled={unlocking || adOpen || (profile?.coin_balance ?? 0) < COINS.NORMAL_UNLOCK_COST}>Pay {COINS.NORMAL_UNLOCK_COST} coins</Button>
                  <Button variant="secondary" onClick={() => void startTestAd()} disabled={unlocking || adOpen}>Watch test ad</Button>
                </div>
              ) : (
                <div className="mt-4"><Button onClick={() => void completeUnlock('coins')} disabled={unlocking || (profile?.coin_balance ?? 0) < COINS.PREMIUM_UNLOCK_COST}>Pay {COINS.PREMIUM_UNLOCK_COST} coins</Button></div>
              )}
              <Button type="button" variant="ghost" onClick={() => void cancelUnlock()} className="mt-3 text-[14px] font-semibold text-tomato underline">{isCommon ? 'Cancel' : 'Cancel reservation'}</Button>
            </section>
          ) : (
            <div className="space-y-3 border-t border-dashed border-line pt-4">
              {!user ? (
                <p className="rounded-[10px] border border-marigold/60 bg-marigold-soft px-3.5 py-2.5 text-[13px] font-semibold text-[#5a3e00]">
                  Preview mode: sign in with Google to reveal this coupon code, PIN, or link.
                </p>
              ) : null}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-[14px] text-ink-muted">
                  {isCommon ? <span>Common unlock: watch a test ad or pay <CoinBadge amount={COINS.NORMAL_UNLOCK_COST} size="sm" /></span>
                    : isPremium ? <span className="inline-flex items-center gap-2">Unlock cost: <CoinBadge amount={COINS.PREMIUM_UNLOCK_COST} size="sm" /></span>
                      : <span>Unlock: watch a test ad or pay <CoinBadge amount={COINS.NORMAL_UNLOCK_COST} size="sm" /></span>}
                </div>
                <Button size="lg" className="w-full sm:w-auto" onClick={() => {
                  if (!user) setSignInOpen(true);
                  else if (isCommon) void startUnlock();
                  else setConfirmOpen(true);
                }} disabled={unlocking}>
                  {!user ? 'Sign in to unlock' : isCommon ? 'Continue to unlock' : 'Unlock this coupon'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <SignInModal
        open={signInOpen}
        onClose={() => setSignInOpen(false)}
        title={`Sign in to unlock ${coupon.brand}`}
        description={`Sign in with Google to unlock "${coupon.discount_text}" using coins or a quick 5-second test ad.`}
      />

      <Modal open={confirmOpen && !isCommon} onClose={() => setConfirmOpen(false)} title="Reserve this coupon?" actions={<><Button variant="secondary" onClick={() => setConfirmOpen(false)}>Not now</Button><Button onClick={() => void startUnlock()}>Reserve for 2 minutes</Button></>}>
        <p>This Protected coupon is reserved for you for two minutes. Cancelling or timing out releases it without taking coins.</p>
      </Modal>

      <Modal open={adOpen} onClose={() => void cancelUnlock()} title="Test ad" actions={<Button variant="secondary" onClick={() => void cancelUnlock()}>Close ad</Button>}>
        <div className="rounded-[6px] border border-marigold/50 bg-marigold-soft p-5 text-center">
          <p className="font-heading text-[22px] font-bold text-ink">Test advertisement</p>
          <p className="mt-2 text-[14px] text-ink-muted">Clearly labelled fake ad (5 seconds). Closing or an ad error releases the reservation; only a reward-completed event unlocks.</p>
          <p className="mt-4 text-[34px] font-bold text-tomato" aria-live="polite">{adSeconds > 0 ? `${adSeconds}s` : 'Reward complete'}</p>
        </div>
      </Modal>
      {adError ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">{adError}</div> : null}
    </div>
  );
}
