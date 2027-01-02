import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { CouponTicket } from '../components/CouponTicket';
import { CustomSelect } from '../components/CustomSelect';
import { GuestSignInCard } from '../components/SignInPrompt';
import { CATEGORIES, SITE } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import type { Coupon } from '../lib/types';
import { supabase } from '../lib/supabase';
import { useLiveRefresh } from '../lib/useLiveRefresh';

type TierFilter = 'all' | 'normal' | 'premium';

interface LiveCouponRow {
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
  sharer_name: string | null;
  created_at: string;
  reserved_until: string | null;
  cover_path?: string | null;
  is_mine?: boolean;
}

export function HomePage() {
  const { configured, loading: authLoading, user } = useAuth();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [tier, setTier] = useState<TierFilter>('all');
  const [couponKind, setCouponKind] = useState<'protected' | 'common'>('protected');
  const [liveCoupons, setLiveCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [coinSpins, setCoinSpins] = useState(0);

  const loadCoupons = async (silent = false) => {
    if (!navigator.onLine) {
      if (!silent) {
        setLoading(false);
        setLiveCoupons([]);
        setLoadError('You are offline. Reconnect to view live coupons.');
      }
      return;
    }

    if (!silent) setLoading(true);
    setLoadError(null);
    if (!supabase || !configured) {
      setLoading(false);
      setLoadError('Supabase is not connected.');
      return;
    }

    const { data, error } = await supabase.rpc('list_coupons', {
      p_search: null,
      p_category: category,
      p_tier: couponKind === 'common' ? 'all' : tier,
      p_limit: 50,
      p_offset: 0,
      p_kind: couponKind,
    });

    if (error) {
      if (!navigator.onLine) {
        setLoadError('You are offline. Reconnect to view live coupons.');
      } else {
        setLoadError('Coupons could not be loaded. Check your connection and try again.');
      }
      setLiveCoupons([]);
    } else {
      const rows = (data ?? []) as LiveCouponRow[];
      setLiveCoupons(rows.map((row) => ({
        id: row.id,
        brand: row.brand,
        category: row.category as Coupon['category'],
        discountText: row.discount_text,
        minOrder: row.min_order || 'No minimum order',
        terms: row.terms,
        expiresOn: row.expires_on || '9999-12-31',
        hasNoExpiry: row.has_no_expiry,
        tier: row.tier,
        couponKind: row.coupon_kind,
        status: 'approved',
        sharerName: row.sharer_name || 'Anonymous',
        createdAt: row.created_at,
        source: row.source || 'Not provided',
        whereToUse: row.where_to_use || 'Not provided',
        offerType: (row.offer_type === 'Discount' || row.offer_type === 'Fixed price' || row.offer_type === 'Free item'
          ? row.offer_type
          : 'Not provided') as Coupon['offerType'],
        coverPath: row.cover_path ?? null,
        isMine: Boolean(row.is_mine),
      })));
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    if (!authLoading && configured) void loadCoupons();
  }, [authLoading, configured, category, tier, couponKind]);

  useLiveRefresh(() => {
    void loadCoupons(true);
  }, !authLoading && configured);

  const coupons = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return liveCoupons;
    return liveCoupons.filter((coupon) => (
      `${coupon.brand} ${coupon.discountText} ${coupon.category} ${coupon.terms}`
        .toLowerCase()
        .includes(q)
    ));
  }, [query, liveCoupons]);

  const scrollToCouponList = () => {
    const target = document.getElementById('coupon-list');
    if (!target) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      <section className="relative rounded-[20px] border-2 border-line bg-paper px-4 py-5 sm:px-8 sm:py-10">
        <button
          type="button"
          key={coinSpins}
          onClick={() => setCoinSpins((n) => n + 1)}
          title="Tap to flip!"
          aria-label="Flip coin"
          className={[
            'coin-float coin-interactive absolute right-3 top-3 flex h-14 w-14 select-none items-center justify-center rounded-full border-[3px] border-[#d99a1b] bg-marigold font-heading font-extrabold text-ink shadow-[0_5px_0_rgba(42,27,20,0.12)] sm:right-8 sm:top-8 sm:h-28 sm:w-28 sm:border-4',
            coinSpins > 0 ? 'coin-flip-burst' : '',
          ].join(' ')}
        >
          <span className="pointer-events-none flex h-[78%] w-[78%] items-center justify-center rounded-full border-2 border-dashed border-[#d99a1b] text-[24px] leading-none sm:text-[46px]">₹</span>
        </button>

        <div className="relative pr-[72px] sm:pr-36">
          <p className="font-heading text-[12px] font-extrabold uppercase tracking-[0.16em] text-tomato sm:text-[13px]">
            The coupon bazaar
          </p>
          <h1
            className="mt-2 font-heading font-extrabold leading-[1.04] tracking-tight text-ink sm:mt-3"
            style={{ fontSize: 'clamp(36px, 7vw, 76px)' }}
          >
            <span className="block">Unused coupon?</span>
            <span className="block text-tomato">Pass it on.</span>
          </h1>
          <p className="mt-3 max-w-xl text-[16px] font-semibold leading-relaxed text-ink sm:mt-4 sm:text-[20px]">
            Share what you won&apos;t use. Pick up what you will.
          </p>
          <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-ink-muted sm:text-[15px]">
            {SITE.description} Browse public coupon previews without an account. Sign in only when you want to share or unlock.
          </p>
          <div className="mt-5 grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 sm:mt-6 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            <Button type="button" onClick={scrollToCouponList} className="w-full sm:w-auto">
              Get a coupon
            </Button>
            <Link to="/share" className="app-button-base app-button-secondary w-full sm:w-auto">
              Share a coupon
            </Link>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 text-[13px] font-semibold text-ink-muted">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-cream px-3 py-1.5">
              <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
              Real people, real coupons
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-cream px-3 py-1.5">
              <span className="h-2 w-2 rounded-full bg-marigold" aria-hidden="true" />
              No money needed
            </span>
          </div>
        </div>

        <div className="mt-7 rounded-[14px] border border-dashed border-line bg-cream px-4 py-4 sm:mt-8 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 className="font-heading text-[18px] font-extrabold text-ink">How it works</h2>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[14px] font-bold">
              <Link to="/how-it-works" className="text-tomato">How it works →</Link>
              <Link to="/faq" className="text-tomato">Frequently asked questions →</Link>
            </div>
          </div>
          <ol className="mt-3 flex flex-wrap gap-2.5 text-[14px] font-semibold text-ink sm:gap-3 sm:text-[15px]">
            {(['Share', 'Unlock', 'Report and earn coins'] as const).map((step, index) => (
              <li key={step} className="how-step-pill inline-flex items-center gap-2 rounded-full border border-line bg-paper px-3.5 py-2">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-marigold font-heading text-[13px] font-extrabold text-ink" aria-hidden="true">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-label="Find a coupon" className="relative z-20 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="search" className="mb-1.5 block text-[13px] font-semibold text-ink">Search</label>
            <input
              id="search"
              type="search"
              placeholder="Brand or offer (e.g. Zomato, ₹100 off)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-[6px] border-2 border-line bg-paper px-3.5 py-3 text-[15px] text-ink placeholder:text-[#9a8f82] focus:border-marigold"
            />
          </div>
          <div className="sm:w-52">
            <label htmlFor="category" className="mb-1.5 block text-[13px] font-semibold text-ink">Category</label>
            <CustomSelect
              id="category"
              value={category}
              onChange={setCategory}
              ariaLabel="Category"
              triggerClassName="bg-paper py-3 text-[15px] rounded-[6px]"
              options={[
                { value: 'all', label: 'All categories' },
                ...CATEGORIES.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Coupon type category">
          {([
            { value: 'protected', label: 'Protected' },
            { value: 'common', label: 'Common' },
          ] as const).map((tab) => (
            <Button
              key={tab.value}
              type="button"
              variant="ghost"
              role="tab"
              aria-selected={couponKind === tab.value}
              onClick={() => {
                setCouponKind(tab.value);
                setTier('all');
              }}
              className={[
                'rounded-full border-2 px-4 py-2 text-[14px] font-bold',
                couponKind === tab.value
                  ? 'border-tomato bg-tomato-soft text-tomato hover:bg-tomato-soft'
                  : 'border-line bg-paper text-ink-muted hover:border-line-dark hover:bg-paper',
              ].join(' ')}
            >
              {tab.label}
            </Button>
          ))}
        </div>
        {couponKind === 'common' ? (
          <p className="rounded-[6px] border border-marigold/50 bg-marigold-soft px-4 py-3 text-[13px] leading-relaxed text-[#5a3e00]">
            Common coupons may be unlocked by many people. Every unlock costs 5 coins or a completed 5-second test ad; report each unlock before unlocking another. No coins will be awarded for sharing Common coupons.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Coupon type">
          <span className="mr-1 text-[13px] font-semibold text-ink-muted">Show:</span>
          {couponKind === 'protected' ? ([
            { value: 'all', label: 'All' },
            { value: 'normal', label: 'Normal' },
            { value: 'premium', label: 'Premium' },
          ] as const).map((opt) => (
            <Button
              key={opt.value}
              type="button"
              variant="ghost"
              aria-pressed={tier === opt.value}
              onClick={() => setTier(opt.value)}
              className={[
                'rounded-full border-2 px-3.5 py-1.5 text-[13px] font-semibold transition-colors',
                tier === opt.value
                  ? 'border-tomato bg-tomato-soft text-tomato hover:bg-tomato-soft'
                  : 'border-line bg-paper text-ink-muted hover:border-line-dark hover:bg-paper hover:text-ink',
              ].join(' ')}
            >
              {opt.label}
            </Button>
          )) : <span className="text-[13px] text-ink-muted">Common coupons: 5 coins or test ad per unlock</span>}
          <Button
            type="button"
            variant="secondary"
            onClick={() => void loadCoupons()}
            disabled={loading}
            aria-busy={loading}
            aria-label={loading ? 'Refreshing coupons' : 'Refresh coupons'}
            className="ml-auto min-h-10 gap-2 rounded-full border-line-dark bg-paper px-4 py-2 text-[13px] font-semibold text-ink hover:border-tomato hover:bg-tomato-soft hover:text-tomato"
          >
            <svg
              className={loading ? 'admin-refresh-icon is-loading' : 'admin-refresh-icon'}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 11a8 8 0 1 0-2.34 5.66" />
              <path d="M20 4v7h-7" />
            </svg>
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </Button>
        </div>
      </section>

      {loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">
          <span>{loadError}</span>
          <Button
            type="button"
            variant="secondary"
            className="px-3 py-1.5 text-[14px]"
            onClick={() => void loadCoupons()}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <section id="coupon-list" aria-label="Available coupons" className="scroll-mt-6">
        {loading ? (
          <div className="rounded-[8px] border-2 border-line bg-paper px-6 py-10 text-center text-[15px] text-ink-muted">Loading coupons…</div>
        ) : coupons.length > 0 ? (
          <div className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {coupons.map((coupon, index) => <CouponTicket key={coupon.id} coupon={coupon} index={index} />)}
          </div>
        ) : (
          <div className="rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-12 text-center">
            <p className="font-heading text-2xl font-bold text-ink">No coupons match that</p>
            <p className="mt-2 text-[15px] text-ink-muted">Try a different search or clear the filters.</p>
            <Button
              type="button"
              variant="ghost"
              className="mt-4 text-[15px] font-semibold text-tomato underline underline-offset-2 hover:bg-transparent"
              onClick={() => { setQuery(''); setCategory('all'); setTier('all'); }}
            >
              Clear filters
            </Button>
          </div>
        )}
      </section>

      {!authLoading && !user ? (
        <GuestSignInCard
          compact
          title="Ready to unlock or share a coupon?"
          subtitle="You're viewing public previews. Sign in with Google in one tap to unlock hidden codes and collect coins."
          benefits={['Unlock secret codes', 'Share unused coupons', 'Earn 10 coins per approved proof']}
        />
      ) : null}
    </div>
  );
}
