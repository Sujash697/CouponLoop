import { Link } from 'react-router-dom';
import { COINS } from '../config/site';
import type { Coupon } from '../lib/types';
import { CoinBadge } from './CoinBadge';
import { Stamp } from './Stamp';

interface CouponTicketProps {
  coupon: Coupon;
  /** When true, show the "CHECKED" stamp (for approved/listed coupons). */
  showStamp?: boolean;
  /** Link to the detail page. Defaults to /coupon/:id */
  to?: string;
}

function formatExpiry(isoDate: string): string {
  const date = new Date(isoDate + 'T00:00:00');
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function daysLeft(isoDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(isoDate + 'T00:00:00');
  const diff = expiry.getTime() - today.getTime();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function CouponTicket({ coupon, showStamp = true, to }: CouponTicketProps) {
  const href = to ?? `/coupon/${coupon.id}`;
  const remaining = daysLeft(coupon.expiresOn);
  const isPremium = coupon.tier === 'premium';
  const isCommon = coupon.couponKind === 'common';
  const expiringSoon = remaining >= 0 && remaining <= 3;

  return (
    <article className="group relative" aria-label={`${coupon.brand} coupon`}>
      <Link
        to={href}
        className="block rounded-[4px] text-inherit no-underline focus-visible:outline-offset-4"
      >
        <div className="relative flex bg-paper text-ink shadow-[var(--shadow-ticket)] transition-transform duration-100 group-hover:-translate-y-0.5 group-hover:shadow-[var(--shadow-lift)]">
          {/* Left stub */}
          <div className="flex w-[92px] shrink-0 flex-col items-center justify-center gap-1 border-y-2 border-l-2 border-line-dark bg-cream-deep px-2 py-4 text-center sm:w-[104px]">
            <span className="font-heading text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">
              {coupon.category === 'Food & dining' ? 'Food' : coupon.category.split(' ')[0]}
            </span>
            <span className="font-heading text-[22px] font-extrabold leading-none text-tomato sm:text-[24px]">
              {coupon.discountText.replace(/\s*off/i, '')}
            </span>
            <span className="font-heading text-[12px] font-bold uppercase tracking-[0.1em] text-tomato">
              off
            </span>
            <span
              className={[
                'mt-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em]',
                isCommon || isPremium
                  ? 'bg-marigold text-[#5a3e00]'
                  : 'border border-line-dark bg-paper text-ink-muted',
              ].join(' ')}
            >
              {isCommon ? 'Common' : isPremium ? 'Premium' : 'Protected'}
            </span>
          </div>

          {/* Perforation */}
          <div className="relative w-0 border-l-2 border-dashed border-line-dark" aria-hidden="true">
            <span className="absolute -top-[9px] -left-[9px] h-[18px] w-[18px] rounded-full border-2 border-line-dark bg-cream" />
            <span className="absolute -bottom-[9px] -left-[9px] h-[18px] w-[18px] rounded-full border-2 border-line-dark bg-cream" />
          </div>

          {/* Main body */}
          <div className="relative flex min-w-0 flex-1 flex-col border-y-2 border-r-2 border-line-dark px-4 py-3 sm:px-5 sm:py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-heading text-[13px] font-bold uppercase tracking-[0.12em] text-ink-muted">
                  {coupon.brand}
                </p>
                <h3 className="mt-1 font-heading text-[22px] font-extrabold leading-tight text-ink sm:text-[24px]">
                  {coupon.discountText}
                </h3>
                <p className="mt-1 text-[14px] text-ink-muted">{coupon.minOrder}</p>
              </div>
              {showStamp && coupon.status === 'approved' ? (
                <div className="shrink-0 pt-1">
                  <Stamp
                    label="Checked"
                    tone="approved"
                    note="Details reviewed. Working is not guaranteed."
                  />
                </div>
              ) : null}
            </div>

            <p className="mt-3 line-clamp-2 text-[13px] leading-snug text-ink-muted">
              {coupon.terms}
            </p>

            <div className="mt-4 flex flex-wrap items-end justify-between gap-2 border-t border-dashed border-line pt-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  Valid till
                </span>
                <span
                  className={[
                    'text-[14px] font-semibold',
                    expiringSoon ? 'text-danger' : 'text-ink',
                  ].join(' ')}
                >
                  {coupon.hasNoExpiry ? 'No expiry' : formatExpiry(coupon.expiresOn)}
                  {expiringSoon && remaining >= 0 ? (
                    <span className="ml-1.5 font-medium">
                      ({remaining === 0 ? 'today' : `${remaining} day${remaining === 1 ? '' : 's'} left`})
                    </span>
                  ) : null}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[13px] text-ink-muted">Unlock:</span>
                {isCommon ? (
                  <span className="text-[13px] font-semibold text-ink">
                    Watch test ad <span className="font-normal text-ink-muted">or</span>{' '}
                    <CoinBadge amount={COINS.NORMAL_UNLOCK_COST} size="sm" />
                  </span>
                ) : isPremium ? (
                  <CoinBadge amount={COINS.PREMIUM_UNLOCK_COST} size="sm" />
                ) : (
                  <span className="text-[13px] font-semibold text-ink">
                    Watch test ad <span className="font-normal text-ink-muted">or</span>{' '}
                    <CoinBadge amount={COINS.NORMAL_UNLOCK_COST} size="sm" />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </Link>
    </article>
  );
}
