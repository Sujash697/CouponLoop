import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { CoverCropModal } from '../components/CoverCropModal';
import { CustomSelect } from '../components/CustomSelect';
import { Modal } from '../components/Modal';
import { CATEGORIES } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import { getBrandInitial, getCategoryCoverPalette, getPublicCoverUrl, prepareCoverUpload } from '../lib/covers';
import { supabase } from '../lib/supabase';
import { useLiveRefresh } from '../lib/useLiveRefresh';

type AdminTab = 'pending' | 'all' | 'reports' | 'common' | 'users';

interface AllCouponRow {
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
  rejection_reason: string | null;
  unlock_count: number;
  has_been_unlocked: boolean;
  created_at: string;
  updated_at: string;
  cover_path?: string | null;
  pending_cover_path?: string | null;
  screenshot_path?: string | null;
}

interface CouponHistoryUnlock {
  id: string;
  receiver_id: string;
  receiver_name: string | null;
  method: 'ad' | 'coins';
  coins_paid: number;
  report_status: string;
  decision: string | null;
  created_at: string;
  closed_at: string | null;
  refunded: boolean;
}

interface CouponHistoryAction {
  id: string;
  admin_name: string | null;
  action: string;
  target_id: string | null;
  note: string | null;
  created_at: string;
}

interface CouponHistoryTransaction {
  id: string;
  user_name: string | null;
  amount: number;
  reason: string;
  unlock_id: string | null;
  created_at: string;
}

interface CouponHistoryData {
  unlocks: CouponHistoryUnlock[];
  admin_actions: CouponHistoryAction[];
  coin_transactions: CouponHistoryTransaction[];
}

interface RevealedSecret {
  code: string;
  pin: string | null;
  redeem_link: string | null;
  screenshot_path: string | null;
}

interface AdminUser {
  id: string;
  name: string | null;
  role: 'user' | 'admin';
  coin_balance: number;
  is_blocked: boolean;
  created_at: string;
}

interface AdminReport {
  unlock_id: string;
  coupon_id: string;
  brand: string;
  receiver_name: string | null;
  sharer_name: string | null;
  report_status: 'worked' | 'failed';
  coupon_kind: 'protected' | 'common';
  reason: string | null;
  note: string | null;
  screenshot_path: string | null;
  file_hash: string | null;
  coins_paid: number;
  created_at: string;
}

interface CommonAdminCoupon {
  id: string;
  brand: string;
  discount_text: string;
  terms: string;
  expires_on: string | null;
  has_no_expiry: boolean;
  where_to_use: string | null;
  failure_count: number;
}

interface PendingCoupon {
  id: string;
  brand: string;
  category: string;
  discount_text: string;
  min_order: string | null;
  terms: string;
  expires_on: string | null;
  has_no_expiry: boolean;
  status: string;
  coupon_kind: 'protected' | 'common';
  sharer_name: string | null;
  screenshot_path: string;
  code: string;
  pin: string | null;
  redeem_link: string | null;
  source: string | null;
  where_to_use: string | null;
  offer_type: string | null;
  created_at: string;
  pending_cover_path?: string | null;
}

export function AdminPage() {
  const { configured, user, isAdmin } = useAuth();
  const [items, setItems] = useState<PendingCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tier, setTier] = useState<Record<string, 'normal' | 'premium'>>({});
  const [couponKind, setCouponKind] = useState<Record<string, 'protected' | 'common'>>({});
  const [commonCoupons, setCommonCoupons] = useState<CommonAdminCoupon[]>([]);
  const [commonLoading, setCommonLoading] = useState(true);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('pending');
  const [notice, setNotice] = useState<string | null>(null);
  const [allCoupons, setAllCoupons] = useState<AllCouponRow[]>([]);
  const [allCouponsLoading, setAllCouponsLoading] = useState(true);
  const [allSearch, setAllSearch] = useState('');
  const [allStatus, setAllStatus] = useState('all');
  const [allKind, setAllKind] = useState('all');
  const [allTier, setAllTier] = useState('all');
  const [revealedCodes, setRevealedCodes] = useState<Record<string, RevealedSecret>>({});
  const [editTarget, setEditTarget] = useState<AllCouponRow | null>(null);
  const [editForm, setEditForm] = useState({
    brand: '',
    category: '',
    discount_text: '',
    min_order: '',
    terms: '',
    where_to_use: '',
    source: '',
    offer_type: '',
    expires_on: '',
    has_no_expiry: false,
  });
  const [historyTarget, setHistoryTarget] = useState<AllCouponRow | null>(null);
  const [historyData, setHistoryData] = useState<CouponHistoryData | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [cropTarget, setCropTarget] = useState<{
    mode: 'pending' | 'approved';
    couponId: string;
    brand: string;
    screenshotPath: string;
  } | null>(null);
  const [coverKept, setCoverKept] = useState<Record<string, boolean>>({});

  const load = async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    if (!supabase) {
      setLoading(false);
      setError('Supabase is not configured.');
      return;
    }
    const { data, error: rpcError } = await supabase.rpc('admin_list_pending_coupons');
    if (rpcError) setError(rpcError.message);
    else setItems((data ?? []) as PendingCoupon[]);
    if (!silent) setLoading(false);
  };

  const loadUsers = async (silent = false) => {
    if (!supabase) return;
    if (!silent) setUsersLoading(true);
    const { data, error: rpcError } = await supabase.rpc('admin_list_users');
    if (rpcError) setError(rpcError.message);
    else setUsers((data ?? []) as AdminUser[]);
    if (!silent) setUsersLoading(false);
  };

  const loadAllCoupons = async (silent = false) => {
    if (!supabase) return;
    if (!silent) setAllCouponsLoading(true);
    const { data, error: rpcError } = await supabase.rpc('admin_list_all_coupons', {
      p_search: allSearch.trim() || null,
      p_status: allStatus,
      p_kind: allKind,
      p_tier: allTier,
    });
    if (rpcError) setError(rpcError.message);
    else setAllCoupons((data ?? []) as AllCouponRow[]);
    if (!silent) setAllCouponsLoading(false);
  };

  const openHistory = async (coupon: AllCouponRow) => {
    if (!supabase) return;
    setHistoryTarget(coupon);
    setHistoryData(null);
    setHistoryLoading(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('admin_get_coupon_history', {
      p_coupon_id: coupon.id,
    });
    if (rpcError) setError(rpcError.message);
    else setHistoryData((data ?? { unlocks: [], admin_actions: [], coin_transactions: [] }) as CouponHistoryData);
    setHistoryLoading(false);
  };

  const revealCode = async (coupon: AllCouponRow) => {
    if (!supabase) return;
    if (revealedCodes[coupon.id]) {
      setRevealedCodes((current) => {
        const next = { ...current };
        delete next[coupon.id];
        return next;
      });
      return;
    }
    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    const { data, error: rpcError } = await supabase.rpc('admin_reveal_coupon_code', {
      p_coupon_id: coupon.id,
    });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      const rows = (data ?? []) as RevealedSecret[];
      if (rows[0]) {
        setRevealedCodes((current) => ({ ...current, [coupon.id]: rows[0] }));
        setNotice(`Code viewed for ${coupon.brand} and logged in history.`);
      } else {
        setError('No secret record found for this coupon.');
      }
    }
    setBusy(null);
  };

  const callManageCover = async (body: { action: 'publish' | 'delete_public' | 'delete_old'; couponId: string; removeOldPath?: string | null }) => {
    if (!supabase) return;
    try {
      await supabase.functions.invoke('manage-cover', { body });
    } catch {
      // cleanup-screenshots sweeps stale/orphaned files daily as a safety net.
    }
  };

  const uploadPendingCover = async (coupon: PendingCoupon, file: File) => {
    if (!supabase || !user) return;
    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    try {
      const prepared = await prepareCoverUpload(file);
      const path = `${user.id}/covers/${crypto.randomUUID()}.jpg`;
      const upload = await supabase.storage.from('coupon-screenshots').upload(path, prepared, {
        contentType: 'image/jpeg',
        cacheControl: '3600',
        upsert: false,
      });
      if (upload.error) throw new Error(upload.error.message);

      const { error: rpcError } = await supabase.rpc('admin_set_pending_cover', {
        p_coupon_id: coupon.id,
        p_pending_cover_path: path,
      });
      if (rpcError) {
        await supabase.storage.from('coupon-screenshots').remove([path]);
        throw new Error(rpcError.message);
      }

      setItems((current) =>
        current.map((item) => (item.id === coupon.id ? { ...item, pending_cover_path: path } : item)),
      );
      setCoverKept((current) => ({ ...current, [coupon.id]: true }));
      setNotice(`Updated pending cover for "${coupon.brand}". It stays private until approved.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update cover.');
    } finally {
      setBusy(null);
    }
  };

  const removePendingCover = async (coupon: PendingCoupon) => {
    if (!supabase) return;
    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    const oldPath = coupon.pending_cover_path;
    const { error: rpcError } = await supabase.rpc('admin_set_pending_cover', {
      p_coupon_id: coupon.id,
      p_pending_cover_path: null,
    });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      if (oldPath) {
        await supabase.storage.from('coupon-screenshots').remove([oldPath]);
      }
      setItems((current) =>
        current.map((item) => (item.id === coupon.id ? { ...item, pending_cover_path: null } : item)),
      );
      setCoverKept((current) => {
        const next = { ...current };
        delete next[coupon.id];
        return next;
      });
      setNotice(`Removed pending cover for "${coupon.brand}".`);
    }
    setBusy(null);
  };

  const uploadApprovedCover = async (coupon: AllCouponRow, file: File) => {
    if (!supabase) return;
    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    try {
      const prepared = await prepareCoverUpload(file);
      const path = `${coupon.id}/${crypto.randomUUID()}.jpg`;
      const upload = await supabase.storage.from('coupon-covers').upload(path, prepared, {
        contentType: 'image/jpeg',
        cacheControl: '86400',
        upsert: false,
      });
      if (upload.error) throw new Error(upload.error.message);

      const { data: oldPath, error: rpcError } = await supabase.rpc('admin_set_coupon_cover', {
        p_coupon_id: coupon.id,
        p_cover_path: path,
      });
      if (rpcError) {
        await supabase.storage.from('coupon-covers').remove([path]);
        throw new Error(rpcError.message);
      }

      if (typeof oldPath === 'string' && oldPath && oldPath !== path) {
        await callManageCover({ action: 'delete_old', couponId: coupon.id, removeOldPath: oldPath });
      }
      setAllCoupons((current) =>
        current.map((item) => (item.id === coupon.id ? { ...item, cover_path: path } : item)),
      );
      setNotice(`Updated public cover for "${coupon.brand}".`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not upload cover.');
    } finally {
      setBusy(null);
    }
  };

  const removeApprovedCover = async (coupon: AllCouponRow) => {
    if (!supabase) return;
    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_remove_coupon_cover', {
      p_coupon_id: coupon.id,
    });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      await callManageCover({ action: 'delete_public', couponId: coupon.id });
      setAllCoupons((current) =>
        current.map((item) => (item.id === coupon.id ? { ...item, cover_path: null, pending_cover_path: null } : item)),
      );
      setNotice(`Removed cover for "${coupon.brand}".`);
    }
    setBusy(null);
  };

  const markRemoved = async (coupon: AllCouponRow) => {
    if (!supabase) return;
    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_mark_coupon_removed', {
      p_coupon_id: coupon.id,
      p_reason: null,
    });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      await callManageCover({ action: 'delete_public', couponId: coupon.id });
      setNotice(`Marked "${coupon.brand}" as removed.`);
      await Promise.all([loadAllCoupons(), loadCommonCoupons(), load()]);
    }
    setBusy(null);
  };

  const bringBackFresh = async (couponId: string, brand: string) => {
    if (!supabase) return;
    const ok = window.confirm(
      `Bring "${brand}" back to Home as a fresh live coupon?\n\nPast unlock history and coin records stay saved. Note: if someone already unlocked it, they may still know the code.`,
    );
    if (!ok) return;
    setBusy(couponId);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_relist_coupon_fresh', {
      p_coupon_id: couponId,
      p_note: null,
    });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      setNotice(`"${brand}" is back on Home as a fresh live coupon with all controls.`);
      setReports((current) => current.filter((r) => r.coupon_id !== couponId));
      await Promise.all([loadAllCoupons(true), loadCommonCoupons(true), load(true)]);
      if (historyTarget?.id === couponId) {
        await openHistory({ ...historyTarget, status: 'approved' });
      }
    }
    setBusy(null);
  };

  const restoreCoupon = async (coupon: AllCouponRow) => {
    if (!supabase) return;
    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_restore_coupon', {
      p_coupon_id: coupon.id,
    });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      setNotice(`Restored "${coupon.brand}" to approved.`);
      await Promise.all([loadAllCoupons(), loadCommonCoupons(), load()]);
    }
    setBusy(null);
  };

  const refundUnlock = async (unlockId: string) => {
    if (!supabase || !historyTarget) return;
    setBusy(unlockId);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_refund_coupon_unlock', {
      p_unlock_id: unlockId,
    });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      setNotice('Coins refunded once and unlock closed.');
      await Promise.all([openHistory(historyTarget), loadUsers()]);
    }
    setBusy(null);
  };

  const openEditDetails = (coupon: AllCouponRow) => {
    setError(null);
    setEditTarget(coupon);
    setEditForm({
      brand: coupon.brand,
      category: coupon.category,
      discount_text: coupon.discount_text,
      min_order: coupon.min_order ?? '',
      terms: coupon.terms,
      where_to_use: coupon.where_to_use ?? '',
      source: coupon.source ?? '',
      offer_type: coupon.offer_type ?? '',
      expires_on: coupon.expires_on ?? '',
      has_no_expiry: coupon.has_no_expiry,
    });
  };

  const saveEditDetails = async () => {
    if (!supabase || !editTarget) return;
    setBusy(editTarget.id);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_update_coupon_details', {
      p_coupon_id: editTarget.id,
      p_brand: editForm.brand,
      p_category: editForm.category,
      p_discount_text: editForm.discount_text,
      p_min_order: editForm.min_order || null,
      p_terms: editForm.terms,
      p_where_to_use: editForm.where_to_use,
      p_source: editForm.source || null,
      p_offer_type: editForm.offer_type || null,
      p_expires_on: editForm.has_no_expiry ? null : (editForm.expires_on || null),
      p_has_no_expiry: editForm.has_no_expiry,
    });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      setNotice(`Updated details for "${editForm.brand.trim()}".`);
      setEditTarget(null);
      await loadAllCoupons();
    }
    setBusy(null);
  };

  const setUserBlock = async (target: AdminUser, blocked: boolean) => {
    if (!supabase) return;
    setBusy(target.id);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_set_block', {
      p_user_id: target.id,
      p_blocked: blocked,
      p_reason: blocked ? 'Blocked by admin' : 'Unblocked by admin',
    });
    if (rpcError) setError(rpcError.message);
    else await loadUsers();
    setBusy(null);
  };

  const setCoinsZero = async (target: AdminUser, reason: string) => {
    if (!supabase) return;
    if (!reason.trim()) {
      setError('A reason is required to reset coins to zero.');
      return;
    }
    setBusy(target.id);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_set_coins_zero', {
      p_user_id: target.id,
      p_reason: reason.trim(),
    });
    if (rpcError) setError(rpcError.message);
    else await loadUsers();
    setBusy(null);
  };

  const adjustCoins = async (target: AdminUser, amount: number, reason: string) => {
    if (!supabase) return;
    if (amount === 0) {
      setError('Coin amount cannot be zero.');
      return;
    }
    if (!reason.trim()) {
      setError('A reason is required for a coin adjustment.');
      return;
    }
    setBusy(target.id);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_adjust_coins', {
      p_user_id: target.id,
      p_amount: amount,
      p_reason: reason.trim(),
    });
    if (rpcError) setError(rpcError.message);
    else await loadUsers();
    setBusy(null);
  };

  const loadCommonCoupons = async (silent = false) => {
    if (!supabase) return;
    if (!silent) setCommonLoading(true);
    const { data, error: rpcError } = await supabase.rpc('admin_list_common_coupons');
    if (rpcError) setError(rpcError.message);
    else setCommonCoupons((data ?? []) as CommonAdminCoupon[]);
    if (!silent) setCommonLoading(false);
  };

  const removeCommonCoupon = async (coupon: CommonAdminCoupon) => {
    if (!supabase) return;
    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_remove_common_coupon', {
      p_coupon_id: coupon.id,
      p_reason: null,
    });
    if (rpcError) setError(rpcError.message);
    else {
      await callManageCover({ action: 'delete_public', couponId: coupon.id });
      setCommonCoupons((current) => current.filter((item) => item.id !== coupon.id));
      setNotice(`Removed "${coupon.brand}" Common coupon.`);
      await loadAllCoupons();
    }
    setBusy(null);
  };

  const loadReports = async (silent = false) => {
    if (!supabase) return;
    if (!silent) setReportsLoading(true);
    const { data, error: rpcError } = await supabase.rpc('list_admin_reports');
    if (rpcError) setError(rpcError.message);
    else setReports((data ?? []) as AdminReport[]);
    if (!silent) setReportsLoading(false);
  };

  useEffect(() => { if (configured && user && isAdmin) void loadReports(); }, [configured, user, isAdmin]);
  useEffect(() => { if (configured && user && isAdmin) void loadCommonCoupons(); }, [configured, user, isAdmin]);
  useEffect(() => { if (configured && user && isAdmin) void loadUsers(); }, [configured, user, isAdmin]);

  useEffect(() => { if (configured && user && isAdmin) void load(); }, [configured, user, isAdmin]);
  useEffect(() => { if (configured && user && isAdmin) void loadAllCoupons(); }, [configured, user, isAdmin, allSearch, allStatus, allKind, allTier]);

  useLiveRefresh(() => {
    if (busy || editTarget || historyTarget) return;
    void Promise.all([
      load(true),
      loadAllCoupons(true),
      loadReports(true),
      loadCommonCoupons(true),
      loadUsers(true),
    ]);
  }, Boolean(configured && user && isAdmin));

  const review = async (coupon: PendingCoupon, decision: 'approved' | 'rejected' | 'needs_update') => {
    if (!supabase) return;
    const note = (reason[coupon.id] ?? '').trim();
    if (decision === 'rejected' && note.length < 3) {
      setError('Enter a reason (at least 3 characters) before rejecting this coupon.');
      return;
    }
    if (decision === 'needs_update' && note.length < 3) {
      setError('Tell the sharer what to update (at least 3 characters).');
      return;
    }

    setBusy(coupon.id);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc('admin_review_coupon', {
      p_coupon_id: coupon.id,
      p_decision: decision,
      p_tier: tier[coupon.id] ?? 'normal',
      p_rejection_reason: decision === 'approved' ? null : note,
      p_coupon_kind: couponKind[coupon.id] ?? 'protected',
    });
    if (rpcError) setError(rpcError.message);
    else {
      if (decision === 'approved' && coupon.pending_cover_path) {
        await callManageCover({ action: 'publish', couponId: coupon.id });
      }
      setItems((current) => current.filter((item) => item.id !== coupon.id));
      setReason((current) => ({ ...current, [coupon.id]: '' }));
      setNotice(
        decision === 'needs_update'
          ? `Asked sharer to update "${coupon.brand}".`
          : decision === 'approved'
            ? `Approved "${coupon.brand}".`
            : `Rejected "${coupon.brand}".`,
      );
      void Promise.all([loadAllCoupons(true), loadCommonCoupons(true)]);
    }
    setBusy(null);
  };

  const decideReport = async (unlockId: string, decision: 'proof_approved' | 'fake_used_invalid' | 'receiver_mistake' | 'cannot_tell') => {
    if (!supabase) return;
    setBusy(unlockId);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_decide_report', {
      p_unlock_id: unlockId,
      p_decision: decision,
      p_note: null,
    });
    if (rpcError) setError(rpcError.message);
    else {
      const closedReport = reports.find((r) => r.unlock_id === unlockId);
      if (closedReport && closedReport.coupon_kind !== 'common') {
        await callManageCover({ action: 'delete_public', couponId: closedReport.coupon_id });
      }
      setReports((current) => current.filter((report) => report.unlock_id !== unlockId));
      void Promise.all([loadAllCoupons(true), loadCommonCoupons(true), loadUsers(true)]);
    }
    setBusy(null);
  };

  if (!configured) return <p className="text-[15px] text-ink-muted">Connect Supabase to use admin features.</p>;
  if (!user) return <p className="text-[15px] text-ink-muted">Sign in to continue.</p>;
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-10 text-center">
        <h1 className="font-heading text-2xl font-bold text-ink">Admin only</h1>
        <p className="mt-2 text-[15px] text-ink-muted">This page is for the admin account.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Admin</p>
          <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Pending coupons</h1>
          <p className="mt-2 text-[15px] text-ink-muted">Review details and mark normal/premium. Approval does not guarantee the code works.</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void load()}
          disabled={loading}
          aria-label={loading ? 'Refreshing coupon list' : 'Refresh coupon list'}
        >
          <svg
            className={loading ? 'admin-refresh-icon is-loading' : 'admin-refresh-icon'}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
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

      {error ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">{error}</div> : null}
      {notice ? <div className="rounded-[6px] border border-success/30 bg-success-soft px-4 py-3 text-[14px] text-success" role="status">{notice}</div> : null}

      <div className="no-scrollbar -mx-4 flex flex-nowrap gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" role="tablist" aria-label="Admin sections">
        {([
          { id: 'pending', label: `Pending (${items.length})` },
          { id: 'all', label: `All coupons (${allCoupons.length})` },
          { id: 'reports', label: `Proof reports (${reports.length})` },
          { id: 'common', label: `Active Common (${commonCoupons.length})` },
          { id: 'users', label: `Users (${users.length})` },
        ] as const).map((tab) => (
          <Button
            key={tab.id}
            type="button"
            variant="ghost"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setError(null);
              setNotice(null);
            }}
            className={[
              'shrink-0 whitespace-nowrap rounded-full border-2 px-4 py-2 text-[14px] font-bold',
              activeTab === tab.id
                ? 'border-tomato bg-tomato-soft text-tomato hover:bg-tomato-soft'
                : 'border-line bg-paper text-ink-muted hover:border-line-dark hover:bg-paper',
            ].join(' ')}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {activeTab === 'users' ? (
      <section className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold text-ink">Users</h2>
          <Button type="button" variant="secondary" onClick={() => void loadUsers()} disabled={usersLoading}>Refresh users</Button>
        </div>
        {usersLoading ? (
          <p className="mt-4 text-[14px] text-ink-muted">Loading users…</p>
        ) : users.length === 0 ? (
          <p className="mt-4 text-[14px] text-ink-muted">No users found.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {users.map((target) => (
              <AdminUserRow
                key={target.id}
                target={target}
                busy={busy === target.id}
                onBlock={() => void setUserBlock(target, true)}
                onUnblock={() => void setUserBlock(target, false)}
                onAdjust={(amount, reason) => void adjustCoins(target, amount, reason)}
                onSetZero={(reason) => void setCoinsZero(target, reason)}
              />
            ))}
          </div>
        )}
      </section>
      ) : null}

      {activeTab === 'common' ? (
      <section className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold text-ink">Active Common coupons</h2>
          <Button type="button" variant="secondary" onClick={() => void loadCommonCoupons()} disabled={commonLoading}>Refresh Common</Button>
        </div>
        <p className="mt-2 text-[13px] text-ink-muted">Common codes can be unlocked by multiple different receivers. No coins will be awarded for sharing Common coupons.</p>
        {commonLoading ? (
          <p className="mt-4 text-[14px] text-ink-muted">Loading Common coupons…</p>
        ) : commonCoupons.length === 0 ? (
          <p className="mt-4 text-[14px] text-ink-muted">No active Common coupons.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {commonCoupons.map((coupon) => (
              <article key={coupon.id} className="rounded-[6px] border border-line bg-cream p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-heading text-[18px] font-bold text-ink">{coupon.brand} · {coupon.discount_text}</p>
                    <p className="mt-1 text-[13px] text-ink-muted">Conditions: {coupon.terms}</p>
                    <p className="mt-1 text-[13px] text-ink-muted">Where to use: {coupon.where_to_use || 'Not specified'} · Expires: {formatDate(coupon.expires_on, coupon.has_no_expiry)}</p>
                  </div>
                  <span className="rounded-full border border-danger/40 bg-danger-soft px-3 py-1 text-[13px] font-bold text-danger">
                    {coupon.failure_count} failed report{coupon.failure_count === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="danger" disabled={busy === coupon.id} onClick={() => void removeCommonCoupon(coupon)}>Remove Common coupon</Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      ) : null}

      {activeTab === 'all' ? (
      <section className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-[20px] font-bold text-ink">All coupons</h2>
            <p className="mt-1 text-[13px] text-ink-muted">Current and past coupons. Coupons are never deleted — mark removed or restore if never unlocked.</p>
          </div>
          <Button type="button" variant="secondary" onClick={() => void loadAllCoupons()} disabled={allCouponsLoading}>Refresh</Button>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input
            value={allSearch}
            onChange={(e) => setAllSearch(e.target.value)}
            placeholder="Search brand, offer, terms, sharer"
            aria-label="Search all coupons"
            className="rounded-[6px] border-2 border-line bg-cream px-3 py-2 text-[14px] sm:col-span-2 lg:col-span-1"
          />
          <CustomSelect
            value={allStatus}
            onChange={setAllStatus}
            ariaLabel="Filter by status"
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'needs_update', label: 'Needs update' },
              { value: 'approved', label: 'Approved' },
              { value: 'reserved', label: 'Reserved' },
              { value: 'unlocked', label: 'Unlocked' },
              { value: 'closed', label: 'Closed' },
              { value: 'expired', label: 'Expired' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'removed', label: 'Removed' },
            ]}
          />
          <CustomSelect
            value={allKind}
            onChange={setAllKind}
            ariaLabel="Filter by kind"
            options={[
              { value: 'all', label: 'All kinds' },
              { value: 'protected', label: 'Protected' },
              { value: 'common', label: 'Common' },
            ]}
          />
          <CustomSelect
            value={allTier}
            onChange={setAllTier}
            ariaLabel="Filter by tier"
            options={[
              { value: 'all', label: 'All tiers' },
              { value: 'normal', label: 'Normal' },
              { value: 'premium', label: 'Premium' },
            ]}
          />
        </div>

        {allCouponsLoading ? (
          <p className="mt-4 text-[14px] text-ink-muted">Loading coupons…</p>
        ) : allCoupons.length === 0 ? (
          <p className="mt-4 text-[14px] text-ink-muted">No coupons match these filters.</p>
        ) : (() => {
          const closedStatuses = new Set(['closed', 'removed', 'expired', 'rejected']);
          const waitingStatuses = new Set(['needs_update', 'pending']);
          const waitingList = allCoupons.filter((c) => waitingStatuses.has(c.status));
          const liveList = allCoupons.filter((c) => !closedStatuses.has(c.status) && !waitingStatuses.has(c.status));
          const closedList = allCoupons.filter((c) => closedStatuses.has(c.status));

          const renderCard = (c: AllCouponRow) => {
            const revealed = revealedCodes[c.id];
            const publicCoverUrl = getPublicCoverUrl(c.cover_path);
            const palette = getCategoryCoverPalette(c.category);
            return (
              <article key={c.id} className="rounded-[6px] border border-line bg-cream p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div
                      className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-line"
                      style={{ backgroundColor: palette.bg }}
                    >
                      {publicCoverUrl ? (
                        <img src={publicCoverUrl} alt={`${c.brand} cover`} className="h-full w-full object-cover" />
                      ) : (
                        <span
                          className="flex h-9 w-9 items-center justify-center rounded-full font-heading text-[18px] font-extrabold text-white"
                          style={{ backgroundColor: palette.accent }}
                          aria-hidden="true"
                        >
                          {getBrandInitial(c.brand)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-heading text-[18px] font-bold text-ink">{c.brand} · <span className="text-tomato">{c.discount_text}</span></p>
                      <p className="mt-1 text-[13px] text-ink-muted">
                        {c.category} · Sharer: {c.sharer_name ?? 'Unknown'} · Expires: {formatDate(c.expires_on, c.has_no_expiry)}
                      </p>
                      <p className="mt-1 text-[13px] text-ink-muted">
                        Where to use: {c.where_to_use || 'Not provided'} · Unlocks: {c.unlock_count} · Created: {new Date(c.created_at).toLocaleDateString('en-IN')}
                      </p>
                      {c.rejection_reason ? (
                        <p className="mt-1 text-[13px] text-danger">Rejection reason: {c.rejection_reason}</p>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-bold uppercase tracking-[0.06em]">
                    <span className="rounded-full border border-line-dark bg-paper px-2.5 py-1 text-ink">{c.status.replace('_', ' ')}</span>
                    <span className="rounded-full border border-line bg-paper px-2.5 py-1 text-ink-muted">{c.coupon_kind}</span>
                    <span className="rounded-full border border-line bg-paper px-2.5 py-1 text-ink-muted">{c.tier}</span>
                  </div>
                </div>

                {revealed ? (
                  <div className="mt-3 space-y-2 rounded-[6px] border border-marigold bg-marigold-soft p-3">
                    <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-[#5a3e00]">Revealed code (logged)</p>
                    <CopyValue label="Coupon code" value={revealed.code} mono />
                    {revealed.pin?.trim() ? <CopyValue label="PIN" value={revealed.pin.trim()} mono /> : null}
                    {revealed.redeem_link?.trim() ? <CopyValue label="Redemption link" value={revealed.redeem_link.trim()} fullText={revealed.redeem_link.trim()} shorten /> : null}
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" disabled={busy === c.id} onClick={() => void openHistory(c)}>History</Button>
                  <Button type="button" variant="secondary" disabled={busy === c.id} onClick={() => openEditDetails(c)}>Edit details</Button>
                  <Button type="button" variant="secondary" disabled={busy === c.id} onClick={() => void revealCode(c)}>
                    {revealed ? 'Hide code' : 'Show code'}
                  </Button>
                  {['approved', 'reserved', 'unlocked'].includes(c.status) ? (
                    <>
                      <label className="app-button-base app-button-secondary cursor-pointer px-4 text-[14px]">
                        <span>{c.cover_path ? 'Change cover' : 'Upload cover'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          disabled={busy === c.id}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) void uploadApprovedCover(c, file);
                          }}
                        />
                      </label>
                      {c.screenshot_path ? (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy === c.id}
                          onClick={() =>
                            setCropTarget({
                              mode: 'approved',
                              couponId: c.id,
                              brand: c.brand,
                              screenshotPath: c.screenshot_path!,
                            })
                          }
                        >
                          Adjust crop
                        </Button>
                      ) : null}
                      {c.cover_path ? (
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={busy === c.id}
                          className="border border-danger/40 text-danger hover:bg-danger-soft"
                          onClick={() => void removeApprovedCover(c)}
                        >
                          Remove cover
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                  {c.status !== 'removed' && c.status !== 'closed' ? (
                    <Button
                      type="button"
                      variant="danger"
                      disabled={busy === c.id}
                      onClick={() => void markRemoved(c)}
                    >
                      Mark removed
                    </Button>
                  ) : null}
                  {c.status !== 'approved' && c.status !== 'pending' && c.status !== 'needs_update' && c.status !== 'expired' ? (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy === c.id}
                      className="border-[#b8860b] bg-marigold-soft text-[#5a3e00] hover:bg-marigold/35"
                      onClick={() => void bringBackFresh(c.id, c.brand)}
                    >
                      Bring back fresh
                    </Button>
                  ) : null}
                  {c.status === 'removed' && !c.has_been_unlocked ? (
                    <Button
                      type="button"
                      variant="success"
                      disabled={busy === c.id}
                      title="Restore coupon to approved"
                      onClick={() => void restoreCoupon(c)}
                    >
                      Restore
                    </Button>
                  ) : null}
                </div>
                {c.status === 'removed' && c.has_been_unlocked ? (
                  <p className="mt-2 text-[12px] text-ink-muted">Restore disabled because this coupon has already been unlocked.</p>
                ) : null}
              </article>
            );
          };

          return (
            <div className="mt-5 space-y-6">
              {waitingList.length > 0 ? (
                <div>
                  <h3 className="font-heading text-[16px] font-bold uppercase tracking-[0.06em] text-[#8a6100]">
                    Pending / Needs update ({waitingList.length})
                  </h3>
                  <p className="mt-1 text-[12px] text-ink-muted">Not visible to users on the Home page until approved.</p>
                  <div className="mt-3 space-y-3">{waitingList.map(renderCard)}</div>
                </div>
              ) : null}

              <div className={waitingList.length > 0 ? 'border-t-2 border-dashed border-line pt-5' : ''}>
                <h3 className="font-heading text-[16px] font-bold uppercase tracking-[0.06em] text-success">
                  Live ({liveList.length})
                </h3>
                {liveList.length === 0 ? (
                  <p className="mt-2 text-[14px] text-ink-muted">No live coupons match these filters.</p>
                ) : (
                  <div className="mt-3 space-y-3">{liveList.map(renderCard)}</div>
                )}
              </div>

              <div className="border-t-2 border-dashed border-line pt-5">
                <h3 className="font-heading text-[16px] font-bold uppercase tracking-[0.06em] text-ink-muted">
                  Closed ({closedList.length})
                </h3>
                {closedList.length === 0 ? (
                  <p className="mt-2 text-[14px] text-ink-muted">No closed coupons match these filters.</p>
                ) : (
                  <div className="mt-3 space-y-3">{closedList.map(renderCard)}</div>
                )}
              </div>
            </div>
          );
        })()}
      </section>
      ) : null}

      {activeTab === 'reports' ? (
      <section className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold text-ink">Proof reports</h2>
          <Button type="button" variant="secondary" onClick={() => void loadReports()} disabled={reportsLoading}>Refresh reports</Button>
        </div>
        {reportsLoading ? (
          <p className="mt-4 text-[14px] text-ink-muted">Loading reports…</p>
        ) : reports.length === 0 ? (
          <p className="mt-4 text-[14px] text-ink-muted">No open proof reports.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {reports.map((report) => (
              <article key={report.unlock_id} className="rounded-[6px] border border-line bg-cream p-4">
                <p className="font-heading text-[18px] font-bold text-ink">{report.brand}</p>
                <p className="mt-1 text-[13px] text-ink-muted">
                  {report.coupon_kind === 'common' ? 'Common coupon' : 'Protected coupon'} · Receiver: {report.receiver_name ?? 'Unknown'} · {report.report_status === 'worked' ? 'Worked' : 'Did not work'}
                </p>
                {report.reason ? <p className="mt-2 text-[14px] text-ink">Reason: {report.reason.replaceAll('_', ' ')}</p> : null}
                {report.note ? <p className="mt-1 text-[14px] text-ink-muted">Note: {report.note}</p> : null}
                {report.screenshot_path ? <ProofScreenshot path={report.screenshot_path} /> : null}
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="success" disabled={busy === report.unlock_id} onClick={() => void decideReport(report.unlock_id, 'proof_approved')}>
                    {report.coupon_kind === 'common' ? 'Approve proof (no sharer coins)' : 'Proof approved (+10)'}
                  </Button>
                  <Button type="button" variant="danger" disabled={busy === report.unlock_id} onClick={() => void decideReport(report.unlock_id, 'fake_used_invalid')}>Fake/used/invalid</Button>
                  <Button type="button" variant="secondary" disabled={busy === report.unlock_id} onClick={() => void decideReport(report.unlock_id, 'receiver_mistake')}>Receiver mistake</Button>
                  <Button type="button" variant="secondary" disabled={busy === report.unlock_id} onClick={() => void decideReport(report.unlock_id, 'cannot_tell')}>Cannot tell</Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy === report.coupon_id || busy === report.unlock_id}
                    className="border-[#b8860b] bg-marigold-soft text-[#5a3e00] hover:bg-marigold/35"
                    onClick={() => void bringBackFresh(report.coupon_id, report.brand)}
                  >
                    Bring back fresh
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      ) : null}

      {activeTab === 'pending' ? (
      <>

      {loading ? (
        <div className="rounded-[8px] border-2 border-line bg-paper px-6 py-10 text-center text-[15px] text-ink-muted">Loading pending coupons…</div>
      ) : items.length === 0 ? (
        <div className="rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-10 text-center">
          <p className="font-heading text-xl font-bold text-ink">No coupons waiting</p>
          <p className="mt-2 text-[14px] text-ink-muted">New submissions will appear here.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((coupon) => (
            <article key={coupon.id} className="rounded-[8px] border-2 border-line-dark bg-paper">
              {/* Summary */}
              <section className="rounded-t-[6px] border-b border-line bg-cream-deep px-5 py-4 sm:px-6">
                <p className="font-heading text-[12px] font-bold uppercase tracking-[0.12em] text-ink-muted">
                  {coupon.category} · submitted by {coupon.sharer_name ?? 'Unknown'}
                </p>
                <h2 className="mt-1 font-heading text-[26px] font-extrabold text-ink">
                  {coupon.brand}
                </h2>
                <div className="mt-2 flex flex-wrap gap-2 text-[13px]">
                  <span className="rounded-full border border-line-dark bg-paper px-3 py-1 font-semibold text-ink">
                    What you get: {coupon.discount_text}
                  </span>
                  <span className="rounded-full border border-line-dark bg-paper px-3 py-1 font-semibold text-ink">
                    Expires: {formatDate(coupon.expires_on, coupon.has_no_expiry)}
                  </span>
                </div>
              </section>

              <div className="grid gap-0 lg:grid-cols-[minmax(0,1.05fr)_minmax(280px,.95fr)]">
                <div className="min-w-0 px-5 py-5 sm:px-6">
                  {/* Offer details */}
                  <SectionHeading>Offer details</SectionHeading>
                  <dl className="mt-3 grid grid-cols-1 gap-3 text-[14px] sm:grid-cols-2">
                    <Detail label="Source" value={coupon.source || 'Not provided'} />
                    <Detail label="Offer type" value={coupon.offer_type || 'Not provided'} />
                    <Detail label="Where to use" value={coupon.where_to_use || 'Not provided'} />
                    <Detail label="Minimum order" value={labelAmount(coupon.min_order, 'No minimum order')} />
                    <Detail label="What you get" value={coupon.discount_text} wide />
                    <Detail label="Expiry date" value={formatDate(coupon.expires_on, coupon.has_no_expiry)} wide />
                  </dl>

                  <div className="mt-4 rounded-[6px] border border-line bg-cream px-4 py-3">
                    <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-ink-muted">Terms</p>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-ink">{coupon.terms}</p>
                  </div>

                  {/* Coupon code and link */}
                  <SectionHeading className="mt-5">Coupon code and link</SectionHeading>
                  <div className="mt-3 space-y-3">
                    <CopyValue label="Coupon code" value={coupon.code} mono />
                    {coupon.pin?.trim() ? <CopyValue label="PIN" value={coupon.pin.trim()} /> : null}
                    <CopyValue
                      label="Redemption link"
                      value={coupon.redeem_link || 'No redemption link'}
                      fullText={coupon.redeem_link || undefined}
                      shorten
                    />
                  </div>

                  {/* Decision */}
                  <section className="mt-5 border-t border-dashed border-line pt-5">
                    <SectionHeading>Decision</SectionHeading>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-[13px] font-semibold text-ink" htmlFor={`kind-${coupon.id}`}>Listing kind</label>
                        <CustomSelect
                          id={`kind-${coupon.id}`}
                          value={couponKind[coupon.id] ?? 'protected'}
                          onChange={(value) => {
                            const nextKind = value as 'protected' | 'common';
                            setCouponKind((current) => ({ ...current, [coupon.id]: nextKind }));
                            if (nextKind === 'common') setTier((current) => ({ ...current, [coupon.id]: 'normal' }));
                          }}
                          ariaLabel="Listing kind"
                          options={[
                            { value: 'protected', label: 'Protected (one receiver; 2-minute reservation)' },
                            { value: 'common', label: 'Common (public/multi-use; no sharer coins)' },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[13px] font-semibold text-ink" htmlFor={`tier-${coupon.id}`}>Protected tier</label>
                        <CustomSelect
                          id={`tier-${coupon.id}`}
                          value={couponKind[coupon.id] === 'common' ? 'normal' : tier[coupon.id] ?? 'normal'}
                          onChange={(value) => setTier((current) => ({ ...current, [coupon.id]: value as 'normal' | 'premium' }))}
                          disabled={couponKind[coupon.id] === 'common'}
                          ariaLabel="Protected tier"
                          options={[
                            { value: 'normal', label: 'Normal (5 coins or ad)' },
                            { value: 'premium', label: 'Premium (50 coins, no ad)' },
                          ]}
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[13px] font-semibold text-ink" htmlFor={`reason-${coupon.id}`}>Note / reason (for Request update or Reject)</label>
                        <input
                          id={`reason-${coupon.id}`}
                          value={reason[coupon.id] ?? ''}
                          onChange={(e) => setReason((current) => ({ ...current, [coupon.id]: e.target.value }))}
                          placeholder="e.g. Fix the expiry date or minimum order"
                          className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2.5 text-[14px]"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap justify-end gap-3">
                      {(() => {
                        const noteText = (reason[coupon.id] ?? '').trim();
                        const needsNoteDisabled = busy === coupon.id || noteText.length < 3;
                        const approveDisabled = busy === coupon.id || noteText.length > 0;
                        return (
                          <>
                            <Button
                              type="button"
                              variant="danger"
                              disabled={needsNoteDisabled}
                              onClick={() => void review(coupon, 'rejected')}
                            >
                              <span aria-hidden="true">×</span>
                              Reject
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={needsNoteDisabled}
                              className="border-[#b8860b] bg-marigold-soft text-[#5a3e00] hover:bg-marigold/35"
                              onClick={() => void review(coupon, 'needs_update')}
                            >
                              <span aria-hidden="true">✎</span>
                              Request update
                            </Button>
                            <Button
                              type="button"
                              variant="success"
                              disabled={approveDisabled}
                              onClick={() => void review(coupon, 'approved')}
                            >
                              <span aria-hidden="true">✓</span>
                              {busy === coupon.id ? 'Saving…' : 'Approve'}
                            </Button>
                          </>
                        );
                      })()}
                    </div>
                  </section>
                </div>

                {/* Screenshot & cover photo */}
                <section className="space-y-5 border-t border-line bg-cream px-5 py-5 lg:border-t-0 lg:border-l sm:px-6">
                  <div>
                    <SectionHeading>Cover photo (private until approved)</SectionHeading>
                    <div className="mt-3 rounded-[8px] border border-line-dark bg-paper p-3">
                      <PendingCoverPreview
                        path={coupon.pending_cover_path ?? null}
                        brand={coupon.brand}
                        category={coupon.category}
                      />
                      {coverKept[coupon.id] && coupon.pending_cover_path ? (
                        <p className="mt-2 text-[12px] font-semibold text-success">
                          Marked to keep — will be published on approval.
                        </p>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="success"
                          disabled={busy === coupon.id || !coupon.pending_cover_path}
                          onClick={() => {
                            setCoverKept((current) => ({ ...current, [coupon.id]: true }));
                            setNotice(`Keeping cover for "${coupon.brand}". It will go live when approved.`);
                          }}
                          className="min-h-9 px-3 py-1.5 text-[13px]"
                        >
                          Keep
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          disabled={busy === coupon.id || !coupon.pending_cover_path}
                          onClick={() => void removePendingCover(coupon)}
                          className="min-h-9 px-3 py-1.5 text-[13px]"
                        >
                          Remove
                        </Button>
                        <label className="app-button-base app-button-secondary min-h-9 cursor-pointer px-3 py-1.5 text-[13px]">
                          <span>Upload my own</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            disabled={busy === coupon.id}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) void uploadPendingCover(coupon, file);
                            }}
                          />
                        </label>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy === coupon.id || !coupon.screenshot_path}
                          onClick={() =>
                            setCropTarget({
                              mode: 'pending',
                              couponId: coupon.id,
                              brand: coupon.brand,
                              screenshotPath: coupon.screenshot_path,
                            })
                          }
                          className="min-h-9 px-3 py-1.5 text-[13px]"
                        >
                          Adjust crop
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <SectionHeading>Full screenshot (always private)</SectionHeading>
                    <div className="mt-3">
                      <ScreenshotPreview path={coupon.screenshot_path} />
                    </div>
                  </div>
                </section>
              </div>
            </article>
          ))}
        </div>
      )}
      </>
      ) : null}

      <Modal
        open={Boolean(editTarget)}
        title={`Edit coupon: ${editTarget?.brand ?? ''}`}
        onClose={() => setEditTarget(null)}
        actions={(
          <>
            <Button variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button disabled={!editTarget || busy === editTarget.id} onClick={() => void saveEditDetails()}>
              {editTarget && busy === editTarget.id ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        )}
      >
        <div className="space-y-3 text-[14px]">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-brand" className="mb-1 block text-[12px] font-semibold text-ink">Brand</label>
              <input id="edit-brand" value={editForm.brand} onChange={(e) => setEditForm((f) => ({ ...f, brand: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
            </div>
            <div>
              <label htmlFor="edit-category" className="mb-1 block text-[12px] font-semibold text-ink">Category</label>
              <CustomSelect
                id="edit-category"
                value={editForm.category}
                onChange={(value) => setEditForm((f) => ({ ...f, category: value }))}
                ariaLabel="Category"
                options={CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
              />
            </div>
          </div>
          <div>
            <label htmlFor="edit-discount" className="mb-1 block text-[12px] font-semibold text-ink">Offer details</label>
            <input id="edit-discount" value={editForm.discount_text} onChange={(e) => setEditForm((f) => ({ ...f, discount_text: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-min-order" className="mb-1 block text-[12px] font-semibold text-ink">Minimum order</label>
              <input id="edit-min-order" value={editForm.min_order} onChange={(e) => setEditForm((f) => ({ ...f, min_order: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
            </div>
            <div>
              <label htmlFor="edit-where" className="mb-1 block text-[12px] font-semibold text-ink">Where to use</label>
              <input id="edit-where" value={editForm.where_to_use} onChange={(e) => setEditForm((f) => ({ ...f, where_to_use: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-source" className="mb-1 block text-[12px] font-semibold text-ink">Source</label>
              <CustomSelect
                id="edit-source"
                value={editForm.source}
                onChange={(value) => setEditForm((f) => ({ ...f, source: value }))}
                ariaLabel="Source"
                options={[
                  { value: '', label: 'Not specified' },
                  { value: 'Google Pay', label: 'Google Pay' },
                  { value: 'PhonePe', label: 'PhonePe' },
                  { value: 'Paytm', label: 'Paytm' },
                  { value: 'Amazon', label: 'Amazon' },
                  { value: 'Brand/Store', label: 'Brand/Store' },
                  { value: 'Other', label: 'Other' },
                ]}
              />
            </div>
            <div>
              <label htmlFor="edit-offer-type" className="mb-1 block text-[12px] font-semibold text-ink">Offer type</label>
              <CustomSelect
                id="edit-offer-type"
                value={editForm.offer_type}
                onChange={(value) => setEditForm((f) => ({ ...f, offer_type: value }))}
                ariaLabel="Offer type"
                options={[
                  { value: '', label: 'Not specified' },
                  { value: 'Discount', label: 'Discount' },
                  { value: 'Fixed price', label: 'Fixed price' },
                  { value: 'Free item', label: 'Free item' },
                ]}
              />
            </div>
          </div>
          <div>
            <label htmlFor="edit-terms" className="mb-1 block text-[12px] font-semibold text-ink">Terms</label>
            <textarea id="edit-terms" rows={3} value={editForm.terms} onChange={(e) => setEditForm((f) => ({ ...f, terms: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
          </div>
          <div>
            <label htmlFor="edit-expiry" className="mb-1 block text-[12px] font-semibold text-ink">Expiry date</label>
            <input
              id="edit-expiry"
              type="date"
              disabled={editForm.has_no_expiry}
              value={editForm.has_no_expiry ? '' : editForm.expires_on}
              onChange={(e) => setEditForm((f) => ({ ...f, expires_on: e.target.value }))}
              className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2 disabled:opacity-60"
            />
            <label className="mt-2 flex items-center gap-2 text-[13px] text-ink-muted">
              <input
                type="checkbox"
                checked={editForm.has_no_expiry}
                onChange={(e) => setEditForm((f) => ({ ...f, has_no_expiry: e.target.checked, expires_on: e.target.checked ? '' : f.expires_on }))}
                className="h-4 w-4 accent-[#c93a2b]"
              />
              No expiry
            </label>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(historyTarget)}
        title={`History: ${historyTarget?.brand ?? ''}`}
        onClose={() => {
          setHistoryTarget(null);
          setHistoryData(null);
        }}
        actions={
          historyTarget &&
          historyTarget.status !== 'approved' &&
          historyTarget.status !== 'pending' &&
          historyTarget.status !== 'needs_update' &&
          historyTarget.status !== 'expired' ? (
            <>
              <Button
                type="button"
                variant="secondary"
                className="border-[#b8860b] bg-marigold-soft text-[#5a3e00] hover:bg-marigold/35"
                disabled={busy === historyTarget.id}
                onClick={() => void bringBackFresh(historyTarget.id, historyTarget.brand)}
              >
                Bring back fresh
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setHistoryTarget(null);
                  setHistoryData(null);
                }}
              >
                Close
              </Button>
            </>
          ) : undefined
        }
      >
        {historyLoading ? (
          <p className="text-[14px] text-ink-muted">Loading history…</p>
        ) : !historyData ? (
          <p className="text-[14px] text-ink-muted">No history available.</p>
        ) : (
          <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1 text-[14px]">
            <section>
              <h3 className="font-heading text-[14px] font-bold uppercase tracking-[0.06em] text-ink">Unlocks ({historyData.unlocks.length})</h3>
              {historyData.unlocks.length === 0 ? (
                <p className="mt-2 text-[13px] text-ink-muted">Never unlocked.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {historyData.unlocks.map((u) => {
                    const canRefund = u.coins_paid > 0
                      && (u.report_status === 'none' || u.report_status === 'not_used')
                      && !u.closed_at
                      && !u.refunded;
                    return (
                      <li key={u.id} className="rounded-[6px] border border-line bg-cream p-3">
                        <p className="font-semibold text-ink">{u.receiver_name ?? 'Unknown'} · {u.method === 'coins' ? `${u.coins_paid} coins` : 'Test ad'}</p>
                        <p className="mt-0.5 text-[12px] text-ink-muted">
                          Report: {u.report_status} · Decision: {u.decision ?? 'open'} · {new Date(u.created_at).toLocaleString('en-IN')}
                        </p>
                        {u.refunded ? <p className="mt-1 text-[12px] font-semibold text-success">Refunded</p> : null}
                        {canRefund ? (
                          <Button
                            type="button"
                            variant="danger"
                            className="mt-2 min-h-9 px-3 py-1 text-[12px]"
                            disabled={busy === u.id}
                            onClick={() => void refundUnlock(u.id)}
                          >
                            Refund {u.coins_paid} coins (once)
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section>
              <h3 className="font-heading text-[14px] font-bold uppercase tracking-[0.06em] text-ink">Admin actions ({historyData.admin_actions.length})</h3>
              {historyData.admin_actions.length === 0 ? (
                <p className="mt-2 text-[13px] text-ink-muted">No admin actions recorded yet.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {historyData.admin_actions.map((a) => (
                    <li key={a.id} className="rounded-[6px] border border-line bg-cream p-3">
                      <p className="font-semibold text-ink">{a.action.replaceAll('_', ' ')}</p>
                      <p className="mt-0.5 text-[12px] text-ink-muted">{a.admin_name ?? 'Admin'} · {new Date(a.created_at).toLocaleString('en-IN')}</p>
                      {a.note ? <p className="mt-1 text-[13px] text-ink">{a.note}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="font-heading text-[14px] font-bold uppercase tracking-[0.06em] text-ink">Coin transactions ({historyData.coin_transactions.length})</h3>
              {historyData.coin_transactions.length === 0 ? (
                <p className="mt-2 text-[13px] text-ink-muted">No coin transactions linked to this coupon.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {historyData.coin_transactions.map((tx) => (
                    <li key={tx.id} className="rounded-[6px] border border-line bg-cream p-3">
                      <p className="font-semibold text-ink">{tx.user_name ?? 'User'} · {tx.amount > 0 ? `+${tx.amount}` : tx.amount} coins</p>
                      <p className="mt-0.5 text-[12px] text-ink-muted">{tx.reason} · {new Date(tx.created_at).toLocaleString('en-IN')}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </Modal>

      <CoverCropModal
        open={Boolean(cropTarget)}
        screenshotPath={cropTarget?.screenshotPath ?? null}
        brand={cropTarget?.brand ?? ''}
        onClose={() => setCropTarget(null)}
        onSave={async (croppedFile) => {
          if (!cropTarget) return;
          if (cropTarget.mode === 'pending') {
            const pendingItem = items.find((item) => item.id === cropTarget.couponId);
            if (pendingItem) await uploadPendingCover(pendingItem, croppedFile);
          } else {
            const allItem = allCoupons.find((item) => item.id === cropTarget.couponId);
            if (allItem) await uploadApprovedCover(allItem, croppedFile);
          }
        }}
      />
    </div>
  );
}

function formatDate(value: string | null, hasNoExpiry = false): string {
  if (hasNoExpiry || !value) return 'No expiry';
  if (!value) return 'No expiry date';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function labelAmount(value: string | null, fallback: string): string {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  const lower = trimmed.toLowerCase();
  if (trimmed.startsWith('₹') || lower.includes('rupee') || lower.includes('cost')) return trimmed;
  return `Amount: ${trimmed}`;
}

function SectionHeading({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <h3 className={[
      'font-heading text-[15px] font-bold uppercase tracking-[0.08em] text-ink',
      className,
    ].join(' ')}>
      {children}
    </h3>
  );
}

function Detail({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={[
      'rounded-[6px] border border-line bg-cream px-3 py-2.5',
      wide ? 'sm:col-span-2' : '',
    ].join(' ')}>
      <dt className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-muted">{label}</dt>
      <dd className="mt-1 break-words text-[14px] font-semibold text-ink">{value}</dd>
    </div>
  );
}

async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}

function CopyValue({
  label,
  value,
  fullText,
  shorten = false,
  mono = false,
}: {
  label: string;
  value: string;
  fullText?: string;
  shorten?: boolean;
  mono?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const display = shorten && value.length > 52
    ? `${value.slice(0, 28)}…${value.slice(-16)}`
    : value;

  const handleCopy = async () => {
    try {
      await copyText(fullText ?? value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex min-w-0 items-center gap-2 rounded-[6px] border border-line bg-cream px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-muted">{label}</p>
        <p className={[
          'mt-1 break-all text-[14px] text-ink',
          mono ? 'font-mono font-semibold' : 'font-medium',
        ].join(' ')} title={fullText ?? value}>
          {display}
        </p>
      </div>
      <Button
        type="button"
        variant="secondary"
        onClick={() => void handleCopy()}
        className="min-h-9 shrink-0 px-2.5 py-1.5 text-[12px] text-tomato"
        aria-label={`Copy ${label}`}
      >
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

function AdminUserRow({
  target,
  busy,
  onBlock,
  onUnblock,
  onAdjust,
  onSetZero,
}: {
  target: AdminUser;
  busy: boolean;
  onBlock: () => void;
  onUnblock: () => void;
  onAdjust: (amount: number, reason: string) => void;
  onSetZero: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [coinAmount, setCoinAmount] = useState('');

  return (
    <article className="rounded-[6px] border border-line bg-cream p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-heading text-[18px] font-bold text-ink">{target.name || 'Unnamed user'}</p>
          <p className="mt-1 text-[13px] text-ink-muted">
            {target.role === 'admin' ? 'Admin' : 'User'} · {target.coin_balance} coins · {target.is_blocked ? 'Blocked' : 'Active'}
          </p>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="flex items-end">
          <p className="rounded-[6px] border border-line bg-paper px-3 py-2.5 text-[13px] text-ink-muted">
            Blocking and unblocking do not require a reason.
          </p>
        </div>
        <div>
          <label className="mb-1.5 block text-[12px] font-semibold text-ink" htmlFor={`coins-${target.id}`}>Coin adjustment (+ or -) + required reason</label>
          <input
            id={`coins-${target.id}`}
            type="number"
            value={coinAmount}
            onChange={(event) => setCoinAmount(event.target.value)}
            placeholder="e.g. 10 or -5"
            className="w-full rounded-[6px] border-2 border-line bg-paper px-3 py-2.5 text-[14px]"
          />
          <label className="mb-1.5 mt-3 block text-[12px] font-semibold text-ink" htmlFor={`coin-reason-${target.id}`}>Required reason for adjustment/reset</label>
          <input
            id={`coin-reason-${target.id}`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Why are coins changing?"
            className="w-full rounded-[6px] border-2 border-line bg-paper px-3 py-2.5 text-[14px]"
          />
        </div>
      </div>

      {target.role !== 'admin' ? (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {target.is_blocked ? (
            <Button type="button" variant="secondary" disabled={busy} onClick={() => onUnblock()}>Unblock user</Button>
          ) : (
            <Button type="button" variant="danger" disabled={busy} onClick={() => onBlock()}>Block user</Button>
          )}
          <Button
            type="button"
            variant="secondary"
            disabled={busy || Number(coinAmount) === 0 || coinAmount === '' || Number.isNaN(Number(coinAmount))}
            onClick={() => onAdjust(Number(coinAmount), reason)}
          >
            Adjust coins
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={busy || target.coin_balance === 0}
            onClick={() => onSetZero(reason)}
          >
            Set coins to zero
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-[12px] text-ink-muted">Admin accounts cannot be blocked or adjusted here.</p>
      )}
    </article>
  );
}

function ProofScreenshot({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!supabase) return;
    void supabase.storage.from('coupon-screenshots').createSignedUrl(path, 300).then(({ data }) => {
      if (active) setUrl(data?.signedUrl ?? null);
    });
    return () => { active = false; };
  }, [path]);

  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-block max-w-full rounded-[6px] border-2 border-line bg-paper">
      <img src={url} alt="Receiver proof screenshot" className="max-h-72 w-full object-contain" />
    </a>
  ) : <p className="mt-3 text-[13px] text-ink-muted">Loading proof screenshot…</p>;
}

function PendingCoverPreview({
  path,
  brand,
  category,
}: {
  path: string | null;
  brand: string;
  category: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const palette = getCategoryCoverPalette(category);

  useEffect(() => {
    if (!path || !supabase) {
      setUrl(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    void supabase.storage
      .from('coupon-screenshots')
      .createSignedUrl(path, 300)
      .then(({ data }) => {
        if (!active) return;
        setUrl(data?.signedUrl ?? null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path]);

  if (loading) {
    return (
      <div className="flex h-28 items-center justify-center rounded-[6px] border border-line bg-cream text-[13px] text-ink-muted">
        Loading cover preview…
      </div>
    );
  }

  if (url) {
    return (
      <div className="h-32 overflow-hidden rounded-[6px] border border-line bg-cream">
        <img src={url} alt={`${brand} pending cover`} className="h-full w-full object-cover" />
      </div>
    );
  }

  return (
    <div
      className="flex h-28 flex-col items-center justify-center gap-1 rounded-[6px] border border-dashed border-line-dark"
      style={{ backgroundColor: palette.bg }}
    >
      <span
        className="flex h-12 w-12 items-center justify-center rounded-full font-heading text-[24px] font-extrabold text-white"
        style={{ backgroundColor: palette.accent }}
        aria-hidden="true"
      >
        {getBrandInitial(brand)}
      </span>
      <span className="text-[11px] font-semibold" style={{ color: palette.text }}>
        No cover — category colour fallback
      </span>
    </div>
  );
}

function ScreenshotPreview({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!supabase) return;
    void supabase.storage.from('coupon-screenshots').createSignedUrl(path, 300).then(({ data }) => {
      if (active) {
        setUrl(data?.signedUrl ?? null);
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [path]);

  return (
    <div>
      {loading ? <p className="text-[13px] text-ink-muted">Loading screenshot…</p> : url ? (
        <a href={url} target="_blank" rel="noreferrer" className="inline-block max-w-full rounded-[6px] border-2 border-line bg-cream">
          <img src={url} alt="Submitted coupon screenshot" className="max-h-[520px] w-full object-contain" />
        </a>
      ) : <p className="text-[13px] text-danger">Could not load screenshot.</p>}
    </div>
  );
}
