import type { Category } from '../config/site';

export type CouponTier = 'normal' | 'premium';
export type CouponKind = 'protected' | 'common';

export type CouponStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'needs_update'
  | 'reserved'
  | 'unlocked'
  | 'expired'
  | 'closed'
  | 'removed';

export type ReportStatus = 'none' | 'not_used' | 'worked' | 'failed' | 'expired';

export interface Coupon {
  id: string;
  brand: string;
  category: Category;
  discountText: string;
  minOrder: string;
  source: string;
  whereToUse: string;
  offerType: 'Discount' | 'Fixed price' | 'Free item';
  terms: string;
  expiresOn: string; // ISO date (YYYY-MM-DD)
  tier: CouponTier;
  couponKind: CouponKind;
  status: CouponStatus;
  sharerName: string;
  createdAt: string;
  hasNoExpiry?: boolean;
  coverPath?: string | null;
  isMine?: boolean;
}

export interface WalletEntry {
  id: string;
  amount: number; // positive = earned, negative = spent
  reason: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}
