import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { COINS } from '../config/site';
import { getBrandInitial, getCategoryCoverPalette, getPublicCoverUrl } from '../lib/covers';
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
  const [imgFailed, setImgFailed] = useState(false);

  const href = to ?? `/coupon/${coupon.id}`;
  const isMine = Boolean(coupon.isMine);
  const remaining = coupon.hasNoExpiry ? -1 : daysLeft(coupon.expiresOn);
  const isPremium = coupon.tier === 'premium';
  const isCommon = coupon.couponKind === 'common';
  const expiringSoon = !coupon.hasNoExpiry && remaining >= 0 && remaining <= 3;

  const coverUrl = !imgFailed ? getPublicCoverUrl(coupon.coverPath) : null;
  const palette = getCategoryCoverPalette(coupon.category);
  const initial = getBrandInitial(coupon.brand);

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
  const typePillClasses = isCommon
    ? 'border-[#1F5C46] bg-[#1F5C46] text-white'
    : isPremium
      ? 'border-[#2A1B14] bg-[#F2B134] text-[#2A1B14]'
      : 'border-[#C8372D] bg-[#C8372D] text-white';

  const cardClasses = [
    'coupon-ticket-card relative flex h-full flex-col overflow-hidden rounded-[20px] border border-[#eadfcd] bg-white text-[#2A1B14] no-underline shadow-[0_10px_26px_-14px_rgba(42,27,20,0.2)]',
    isMine ? 'cursor-default' : 'active:scale-[0.985] focus-visible:outline-offset-4',
  ].join(' ');

  const cardInner = (
    <>
      {/* Unified equal-height cover + offer header across ALL cards */}
      <div className="flex h-[242px] shrink-0 flex-col">
        <div className="relative h-36 w-full shrink-0 overflow-hidden">
          {coverUrl ? (
            <>
              <img
                src={coverUrl}
                alt={`${coupon.brand} cover`}
                loading="lazy"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[#2A1B14]/45 to-transparent"
              />
            </>
          ) : (
            /* Rich vintage-poster fallback banner matching the exact photo-card rhythm */
            <div
              className="relative flex h-full w-full items-center justify-center overflow-hidden px-4 pt-6"
              style={{
                background: `linear-gradient(135deg, ${palette.bg} 0%, ${palette.bgEnd} 100%)`,
              }}
            >
              {/* Subtle warm radial glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full opacity-25 blur-xl"
                style={{ backgroundColor: palette.accent }}
              />
              {/* Delicate dot-grid pattern */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.14]"
                style={{
                  backgroundImage: 'radial-gradient(circle, #FFFDF8 1px, transparent 1px)',
                  backgroundSize: '14px 14px',
                }}
              />
              {/* Giant subtle watermark letter */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-5 left-3 select-none font-heading text-[110px] font-extrabold leading-none text-white/[0.08]"
              >
                {initial}
              </span>
              {/* Crisp centered brand poster label */}
              <div className="relative z-10 flex max-w-full flex-col items-center text-center">
                <span
                  className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-white/30 bg-white/15 font-heading text-[20px] font-extrabold text-white shadow-sm backdrop-blur-[2px]"
                  aria-hidden="true"
                >
                  {initial}
                </span>
                <span className="mt-1.5 line-clamp-1 max-w-full font-heading text-[16px] font-extrabold tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
                  {coupon.brand}
                </span>
              </div>
              {/* Thin golden accent edge along the bottom */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] opacity-80"
                style={{ backgroundColor: palette.accent }}
              />
            </div>
          )}

          {/* Consistent readable pills on both photo and fallback banners */}
          <div className="absolute inset-x-3 top-3 z-20 flex items-center justify-between gap-2">
            <span className="inline-block truncate rounded-full border border-white/75 bg-paper/95 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-ink shadow-xs">
              {coupon.category}
            </span>
            <span
              className={[
                'inline-block shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] shadow-xs',
                typePillClasses,
              ].join(' ')}
            >
              {typeLabel}
            </span>
          </div>
        </div>

        {/* Crisp white brand + offer block — identical across every single card */}
        <div className="flex flex-1 flex-col justify-center px-4 py-2.5">
          <p className="truncate text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            {coupon.brand}
          </p>
          <h3 className="mt-0.5 line-clamp-2 font-heading text-[22px] font-extrabold leading-[1.15] tracking-tight text-ink">
            {coupon.discountText}
          </h3>
        </div>
      </div>

      {/* Dashed tear line */}
      <div className="relative flex items-center" aria-hidden="true">
        <span className="absolute -left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border border-[#eadfcd] bg-cream" />
        <div className="mx-3.5 w-full border-t-2 border-dashed border-line" />
        <span className="absolute -right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border border-[#eadfcd] bg-cream" />
      </div>

      {/* Ticket body: conditions, terms, stamp, footer row and action */}
      <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
        <p className="truncate text-[13px] font-bold text-ink">{coupon.minOrder}</p>
        <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-ink-muted" title={coupon.terms}>
          {coupon.terms}
        </p>

        {showStamp && coupon.status === 'approved' ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 pb-1">
            <span
              className="inline-block -rotate-3 rounded-[4px] border-2 border-[#2f7a4f] px-1.5 py-0.5 font-heading text-[10px] font-extrabold uppercase leading-none tracking-[0.12em] text-[#2f7a4f]"
              aria-label="Checked"
            >
              Checked
            </span>
            {isMine ? (
              <span className="inline-block rounded-full border border-line-dark bg-cream-deep px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-ink">
                Your coupon
              </span>
            ) : null}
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

          {isMine ? (
            <div className="mt-2.5 flex items-center justify-between text-[13px] font-semibold text-ink-muted">
              <span>Shared by you</span>
              <span className="text-[12px]">Can&apos;t open own</span>
            </div>
          ) : (
            <div className="mt-2.5 flex items-center justify-between text-[13px] font-bold text-tomato">
              <span>View coupon</span>
              <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-1">→</span>
            </div>
          )}
        </div>
      </div>
    </>
  );

  return (
    <article
      className="coupon-ticket-enter group relative h-full"
      style={{ animationDelay: `${Math.min(index, 12) * 55}ms` }}
      aria-label={`${coupon.brand} coupon`}
    >
      {isMine ? (
        <div className={cardClasses} aria-disabled="true">
          {cardInner}
        </div>
      ) : (
        <Link
          ref={cardRef}
          to={href}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className={cardClasses}
        >
          {cardInner}
        </Link>
      )}
    </article>
  );
}
