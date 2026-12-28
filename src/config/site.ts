/**
 * Site-wide configuration. Change these values in one place.
 */
export const SITE = {
  name: 'CouponLoop',
  tagline: 'Pass on a coupon. Pick one up.',
  description:
    'Share unused coupons and public codes, and grab one when you need it. A small bazaar of real savings.',
  contactEmail: 'sujash697@gmail.com', // public contact email
} as const;

export const COINS = {
  /** Coins earned by the sharer for Protected coupons when a proof of use is approved by admin. Common coupons award no sharer coins. */
  SHARE_REWARD: 10,
  /** Cost to unlock a normal coupon with coins. */
  NORMAL_UNLOCK_COST: 5,
  /** Cost to unlock a premium coupon with coins (no ad option). */
  PREMIUM_UNLOCK_COST: 50,
  /** How many confirmed shares to highlight progress toward a premium-feel milestone. */
  PREMIUM_PROGRESS_TARGET: 5,
} as const;

export const LIMITS = {
  /** Max coupon uploads per user per day. */
  MAX_UPLOADS_PER_DAY: 5,
  /** Max coupons a user may hold as "not used yet" at the same time. */
  MAX_HELD_UNUSED_COUPONS: 2,
  /** How long an unlock reservation lasts before it is released (minutes). */
  RESERVATION_MINUTES: 2,
  /** Days after a case closes before its screenshots are deleted. */
  SCREENSHOT_RETENTION_DAYS: 30,
  /** Accepted screenshot formats. */
  ACCEPTED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/webp'] as const,
  /** Max screenshot size before compression (bytes). 5 MB. */
  MAX_IMAGE_BYTES: 5 * 1024 * 1024,
} as const;

export const CATEGORIES = [
  'Food & dining',
  'Groceries',
  'Fashion',
  'Beauty',
  'Travel',
  'Electronics',
  'Entertainment',
  'Health',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number];
