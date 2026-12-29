import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { COINS } from '../config/site';
import type { Coupon } from '../lib/types';
import { CoinBadge } from './CoinBadge';

interface CouponTicketProps {
  coupon: Coupon;
  /** When true, show the "CHECKED" stamp (for approved/listed coupons). */
  showStamp?: boolean;
  /** Link to the detail page. Defaults to /coupon/:id */
  to?: string;
  /** Position in the list, used to stagger the fade-and-slide-in on load. */
  index?: number;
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

export function CouponTicket({ coupon, showStamp = true, to, index = 0 }: CouponTicketProps) {
  const cardRef = useRef<HTMLAnchorElement>(null);
  const href = to ?? `/coupon/${coupon.id}`;
  const remaining = coupon.hasNoExpiry ? -1 : daysLeft(coupon.expiresOn);
  const isPremium = coupon.tier === 'premium';
  const isCommon = coupon.couponKind === 'common';
  const expiringSoon = !coupon.hasNoExpiry && remaining >= 0 && remaining <= 3;

  const handlePointerMove = (event: React.PointerEvent<HTMLAnchorElement>) => {
    const el = cardRef.current;
    if (!el || event.pointerType === 'touch') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 9;
    const rx = (0.5 - py) * 8;
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--sx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--sy', `${(py * 100).toFixed(1)}%`);
  };

  const handlePointerLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  const typeLabel = isCommon ? 'Common' : isPremium ? 'Premium' : 'Protected';
  const topClasses = isCommon
    ? 'bg-[#1F5C46] text-white'
    : isPremium
      ? 'bg-[#F2B134] text-[#2A1B14]'
      : 'bg-[#C8372D] text-white';
  const headingTextClass = isPremium ? 'text-[#2A1B14]' : 'text-white';
  const typePillClasses = isPremium
    ? 'border-[#2A1B14] bg-[#2A1B14] text-[#F2B134]'
    : 'border-white/60 bg-white/15 text-white';
  const metaClasses = isPremium ? 'text-[#2A1B14]/85' : 'text-white/90';

  return (
    <article
      className="coupon-ticket-enter group relative h-full"
      style={{ animationDelay: `${Math.min(index, 12) * 55}ms` }}
      aria-label={`${coupon.brand} coupon`}
    >
      <Link
        ref={cardRef}
        to={href}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="coupon-ticket-card relative flex h-full flex-col overflow-hidden rounded-[20px] border border-[#eadfcd] bg-white text-[#2A1B14] no-underline shadow-[0_10px_26px_-14px_rgba(42,27,20,0.2)] active:scale-[0.985] focus-visible:outline-offset-4"
      >
        {/* Coloured ticket top */}
        <div className={['rounded-t-[19px] px-4 pb-4 pt-4', topClasses].join(' ')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={['text-[11px] font-bold uppercase tracking-[0.12em]', metaClasses].join(' ')}>
              {coupon.brand}
            </span>
            <span
              className={[
                'inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em]',
                typePillClasses,
              ].join(' ')}
            >
              {typeLabel}
            </span>
          </div>
          <h3 className={['mt-2 line-clamp-3 font-heading text-[28px] font-extrabold leading-[1.1] tracking-tight', headingTextClass].join(' ')}>
            {coupon.discountText}
          </h3>
          <p className={['mt-1.5 text-[11px] font-semibold', metaClasses].join(' ')}>
            {coupon.category}
          </p>
        </div>

        {/* Dashed tear line */}
        <div className="relative flex items-center" aria-hidden="true">
          <span className="absolute -left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border border-[#eadfcd] bg-cream" />
          <div className="mx-3.5 w-full border-t-2 border-dashed border-line" />
          <span className="absolute -right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border border-[#eadfcd] bg-cream" />
        </div>

        {/* Ticket body: conditions, terms, stamp, footer row and action */}
        <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
          <p className="text-[13px] font-bold text-ink">{coupon.minOrder}</p>
          <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-ink-muted" title={coupon.terms}>
            {coupon.terms}
          </p>

          {showStamp && coupon.status === 'approved' ? (
            <div className="mt-2.5 pb-1.5">
              <span
                className="inline-block -rotate-3 rounded-[4px] border-2 border-[#2f7a4f] px-1.5 py-0.5 font-heading text-[10px] font-extrabold uppercase leading-none tracking-[0.12em] text-[#2f7a4f]"
                aria-label="Checked"
              >
                Checked
              </span>
            </div>
          ) : null}

          <div className="mt-auto pt-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-dashed border-line pt-2.5 text-[12px]">
              <span className="text-ink-muted">
                Valid till{' '}
                <span className={['font-semibold', expiringSoon ? 'text-danger' : 'text-ink'].join(' ')}>
                  {coupon.hasNoExpiry ? 'No expiry' : formatExpiry(coupon.expiresOn)}
                  {expiringSoon && remaining >= 0 ? (
                    <span className="ml-1 font-medium">
                      ({remaining === 0 ? 'today' : `${remaining} day${remaining === 1 ? '' : 's'} left`})
                    </span>
                  ) : null}
                </span>
              </span>

              <span className="inline-flex flex-wrap items-center gap-1 text-ink">
                <span className="text-ink-muted">Unlock:</span>
                {isCommon ? (
                  <span className="font-semibold text-ink">
                    Watch test ad <span className="font-normal text-ink-muted">or</span>{' '}
                    <CoinBadge amount={COINS.NORMAL_UNLOCK_COST} size="sm" />
                  </span>
                ) : isPremium ? (
                  <CoinBadge amount={COINS.PREMIUM_UNLOCK_COST} size="sm" />
                ) : (
                  <span className="font-semibold text-ink">
                    Watch test ad <span className="font-normal text-ink-muted">or</span>{' '}
                    <CoinBadge amount={COINS.NORMAL_UNLOCK_COST} size="sm" />
                  </span>
                )}
              </span>
            </div>

            <div className="mt-2.5 flex items-center justify-between text-[13px] font-bold text-tomato">
              <span>View coupon</span>
              <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-1">→</span>
            </div>
          </div>
        </div>
      </Link>
    </article>
  );
}
