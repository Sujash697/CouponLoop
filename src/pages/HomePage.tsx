import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CouponTicket } from '../components/CouponTicket';
import { CATEGORIES, SITE } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import type { Coupon } from '../lib/types';
import { supabase } from '../lib/supabase';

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

  const loadCoupons = async () => {
    if (!navigator.onLine) {
      setLoading(false);
      setLiveCoupons([]);
      setLoadError('You are offline. Reconnect to view live coupons.');
      return;
    }

    setLoading(true);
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
      })));
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!authLoading && configured) void loadCoupons();
  }, [authLoading, configured, category, tier, couponKind]);

  useEffect(() => {
    const retryOnline = () => {
      if (configured && !authLoading) void loadCoupons();
    };
    window.addEventListener('online', retryOnline);
    return () => window.removeEventListener('online', retryOnline);
  }, [configured, authLoading, category, tier]);

  const coupons = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return liveCoupons;
    return liveCoupons.filter((coupon) => (
      `${coupon.brand} ${coupon.discountText} ${coupon.category} ${coupon.terms}`
        .toLowerCase()
        .includes(q)
    ));
  }, [query, liveCoupons]);

  return (
    <div className="space-y-6">
      <section className="rounded-[8px] border-2 border-line-dark bg-paper px-5 py-6 sm:px-7 sm:py-7">
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">
          The coupon bazaar
        </p>
        <h1 className="mt-2 max-w-2xl font-heading text-[34px] font-extrabold leading-[1.05] text-ink sm:text-[44px]">
          Got a coupon you won&apos;t use?{' '}
          <span className="text-tomato">Pass it on.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-ink-muted">
          {SITE.description} Browse public coupon previews without an account. Sign in only when you want to share or unlock.
        </p>
        <div className="mt-5 flex flex-wrap gap-3 text-[13px] font-semibold text-ink-muted">
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-cream px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
            Real people, real coupons
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-cream px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-marigold" aria-hidden="true" />
            No money needed
          </span>
        </div>
        <div className="mt-5 flex flex-wrap gap-4 text-[14px] font-bold">
          <Link to="/how-it-works" className="text-tomato">How it works →</Link>
          <Link to="/faq" className="text-tomato">Frequently asked questions →</Link>
        </div>
      </section>

      <section aria-label="Find a coupon" className="space-y-4">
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
            <select
              id="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-[6px] border-2 border-line bg-paper px-3.5 py-3 text-[15px] text-ink"
            >
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Coupon type category">
          {([
            { value: 'protected', label: 'Protected' },
            { value: 'common', label: 'Common' },
          ] as const).map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={couponKind === tab.value}
              onClick={() => {
                setCouponKind(tab.value);
                setTier('all');
              }}
              className={[
                'rounded-full border-2 px-4 py-2 text-[14px] font-bold',
                couponKind === tab.value
                  ? 'border-tomato bg-tomato-soft text-tomato'
                  : 'border-line bg-paper text-ink-muted hover:border-line-dark',
              ].join(' ')}
            >
              {tab.label}
            </button>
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
            <button
              key={opt.value}
              type="button"
              aria-pressed={tier === opt.value}
              onClick={() => setTier(opt.value)}
              className={[
                'rounded-full border-2 px-3.5 py-1.5 text-[13px] font-semibold transition-colors',
                tier === opt.value
                  ? 'border-tomato bg-tomato-soft text-tomato'
                  : 'border-line bg-paper text-ink-muted hover:border-line-dark hover:text-ink',
              ].join(' ')}
            >
              {opt.label}
            </button>
          )) : <span className="text-[13px] text-ink-muted">Common coupons: 5 coins or test ad per unlock</span>}
          <button type="button" onClick={() => void loadCoupons()} className="ml-auto text-[13px] font-semibold text-tomato">
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </section>

      {loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">
          <span>{loadError}</span>
          <button
            type="button"
            className="rounded-[5px] border border-line-dark bg-paper px-3 py-1.5 font-semibold text-ink"
            onClick={() => void loadCoupons()}
          >
            Retry
          </button>
        </div>
      ) : null}

      <section aria-label="Available coupons">
        {loading ? (
          <div className="rounded-[8px] border-2 border-line bg-paper px-6 py-10 text-center text-[15px] text-ink-muted">Loading coupons…</div>
        ) : coupons.length > 0 ? (
          <div className="grid gap-4">
            {coupons.map((coupon) => <CouponTicket key={coupon.id} coupon={coupon} />)}
          </div>
        ) : (
          <div className="rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-12 text-center">
            <p className="font-heading text-2xl font-bold text-ink">No coupons match that</p>
            <p className="mt-2 text-[15px] text-ink-muted">Try a different search or clear the filters.</p>
            <button
              type="button"
              className="mt-4 text-[15px] font-semibold text-tomato underline underline-offset-2"
              onClick={() => { setQuery(''); setCategory('all'); setTier('all'); }}
            >
              Clear filters
            </button>
          </div>
        )}
      </section>

      {!authLoading && !user ? (
        <p className="text-[12px] leading-relaxed text-ink-muted">Sign in to share or unlock coupons. You can browse previews only while signed out.</p>
      ) : null}
    </div>
  );
}
