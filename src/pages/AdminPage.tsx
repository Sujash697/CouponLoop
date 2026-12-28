import { useEffect, useState } from 'react';
import { useAuth } from '../features/auth/useAuth';
import { supabase } from '../lib/supabase';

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
  const [removeReason, setRemoveReason] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError(null);
    if (!supabase) {
      setLoading(false);
      setError('Supabase is not configured.');
      return;
    }
    const { data, error: rpcError } = await supabase.rpc('admin_list_pending_coupons');
    if (rpcError) setError(rpcError.message);
    else setItems((data ?? []) as PendingCoupon[]);
    setLoading(false);
  };

  const loadUsers = async () => {
    if (!supabase) return;
    setUsersLoading(true);
    const { data, error: rpcError } = await supabase.rpc('admin_list_users');
    if (rpcError) setError(rpcError.message);
    else setUsers((data ?? []) as AdminUser[]);
    setUsersLoading(false);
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

  const loadCommonCoupons = async () => {
    if (!supabase) return;
    setCommonLoading(true);
    const { data, error: rpcError } = await supabase.rpc('admin_list_common_coupons');
    if (rpcError) setError(rpcError.message);
    else setCommonCoupons((data ?? []) as CommonAdminCoupon[]);
    setCommonLoading(false);
  };

  const removeCommonCoupon = async (coupon: CommonAdminCoupon) => {
    if (!supabase) return;
    const reason = (removeReason[coupon.id] ?? '').trim();
    if (!reason) {
      setError('Enter a reason to remove this Common coupon.');
      return;
    }
    setBusy(coupon.id);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_remove_common_coupon', {
      p_coupon_id: coupon.id,
      p_reason: reason,
    });
    if (rpcError) setError(rpcError.message);
    else {
      setCommonCoupons((current) => current.filter((item) => item.id !== coupon.id));
      setRemoveReason((current) => ({ ...current, [coupon.id]: '' }));
    }
    setBusy(null);
  };

  const loadReports = async () => {
    if (!supabase) return;
    setReportsLoading(true);
    const { data, error: rpcError } = await supabase.rpc('list_admin_reports');
    if (rpcError) setError(rpcError.message);
    else setReports((data ?? []) as AdminReport[]);
    setReportsLoading(false);
  };

  useEffect(() => { if (configured && user && isAdmin) void loadReports(); }, [configured, user, isAdmin]);
  useEffect(() => { if (configured && user && isAdmin) void loadCommonCoupons(); }, [configured, user, isAdmin]);
  useEffect(() => { if (configured && user && isAdmin) void loadUsers(); }, [configured, user, isAdmin]);

  useEffect(() => { if (configured && user && isAdmin) void load(); }, [configured, user, isAdmin]);

  const review = async (coupon: PendingCoupon, decision: 'approved' | 'rejected') => {
    if (!supabase) return;
    if (decision === 'rejected' && !reason[coupon.id]?.trim()) {
      setError('Enter a reason before rejecting this coupon.');
      return;
    }

    setBusy(coupon.id);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_review_coupon', {
      p_coupon_id: coupon.id,
      p_decision: decision,
      p_tier: tier[coupon.id] ?? 'normal',
      p_rejection_reason: decision === 'rejected' ? reason[coupon.id] : null,
      p_coupon_kind: couponKind[coupon.id] ?? 'protected',
    });
    if (rpcError) setError(rpcError.message);
    else {
      setItems((current) => current.filter((item) => item.id !== coupon.id));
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
      setReports((current) => current.filter((report) => report.unlock_id !== unlockId));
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
        <button
          type="button"
          className="admin-refresh-button"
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
        </button>
      </div>

      {error ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">{error}</div> : null}

      <section className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold text-ink">Users</h2>
          <button type="button" className="admin-refresh-button" onClick={() => void loadUsers()} disabled={usersLoading}>Refresh users</button>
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

      <section className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold text-ink">Active Common coupons</h2>
          <button type="button" className="admin-refresh-button" onClick={() => void loadCommonCoupons()} disabled={commonLoading}>Refresh Common</button>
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
                  <input
                    value={removeReason[coupon.id] ?? ''}
                    onChange={(event) => setRemoveReason((current) => ({ ...current, [coupon.id]: event.target.value }))}
                    placeholder="Reason for removal"
                    aria-label={`Reason for removing ${coupon.brand} Common coupon`}
                    className="min-w-[220px] flex-1 rounded-[6px] border-2 border-line bg-paper px-3 py-2 text-[14px]"
                  />
                  <button type="button" className="admin-reject-button" disabled={busy === coupon.id} onClick={() => void removeCommonCoupon(coupon)}>Remove Common coupon</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-[8px] border-2 border-line-dark bg-paper p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-[20px] font-bold text-ink">Proof reports</h2>
          <button type="button" className="admin-refresh-button" onClick={() => void loadReports()} disabled={reportsLoading}>Refresh reports</button>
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
                  <button type="button" className="admin-approve-button" disabled={busy === report.unlock_id} onClick={() => void decideReport(report.unlock_id, 'proof_approved')}>
                    {report.coupon_kind === 'common' ? 'Approve proof (no sharer coins)' : 'Proof approved (+10)'}
                  </button>
                  <button type="button" className="admin-reject-button" disabled={busy === report.unlock_id} onClick={() => void decideReport(report.unlock_id, 'fake_used_invalid')}>Fake/used/invalid</button>
                  <button type="button" className="app-button app-button-secondary" disabled={busy === report.unlock_id} onClick={() => void decideReport(report.unlock_id, 'receiver_mistake')}>Receiver mistake</button>
                  <button type="button" className="app-button app-button-secondary" disabled={busy === report.unlock_id} onClick={() => void decideReport(report.unlock_id, 'cannot_tell')}>Cannot tell</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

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
            <article key={coupon.id} className="overflow-hidden rounded-[8px] border-2 border-line-dark bg-paper">
              {/* Summary */}
              <section className="border-b border-line bg-cream-deep px-5 py-4 sm:px-6">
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
                        <select
                          id={`kind-${coupon.id}`}
                          value={couponKind[coupon.id] ?? 'protected'}
                          onChange={(e) => {
                            const nextKind = e.target.value as 'protected' | 'common';
                            setCouponKind((current) => ({ ...current, [coupon.id]: nextKind }));
                            if (nextKind === 'common') setTier((current) => ({ ...current, [coupon.id]: 'normal' }));
                          }}
                          className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2.5 text-[14px]"
                        >
                          <option value="protected">Protected (one receiver; 2-minute reservation)</option>
                          <option value="common">Common (public/multi-use codes; many receivers; no coins awarded to sharer)</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[13px] font-semibold text-ink" htmlFor={`tier-${coupon.id}`}>Protected tier</label>
                        <select
                          id={`tier-${coupon.id}`}
                          value={couponKind[coupon.id] === 'common' ? 'normal' : tier[coupon.id] ?? 'normal'}
                          onChange={(e) => setTier((current) => ({ ...current, [coupon.id]: e.target.value as 'normal' | 'premium' }))}
                          disabled={couponKind[coupon.id] === 'common'}
                          className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2.5 text-[14px] disabled:opacity-60"
                        >
                          <option value="normal">Normal (5 coins or ad)</option>
                          <option value="premium">Premium (50 coins, no ad)</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-[13px] font-semibold text-ink" htmlFor={`reason-${coupon.id}`}>Rejection reason (required to reject)</label>
                        <input
                          id={`reason-${coupon.id}`}
                          value={reason[coupon.id] ?? ''}
                          onChange={(e) => setReason((current) => ({ ...current, [coupon.id]: e.target.value }))}
                          placeholder="e.g. Details are incomplete"
                          className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2.5 text-[14px]"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap justify-end gap-3">
                      {(() => {
                        const rejectionReason = (reason[coupon.id] ?? '').trim();
                        const rejectDisabled = busy === coupon.id || rejectionReason.length === 0;
                        const approveDisabled = busy === coupon.id || rejectionReason.length > 0;
                        return (
                          <>
                            <button
                              type="button"
                              className="admin-reject-button"
                              disabled={rejectDisabled}
                              onClick={() => void review(coupon, 'rejected')}
                            >
                              <span aria-hidden="true">×</span>
                              Reject
                            </button>
                            <button
                              type="button"
                              className="admin-approve-button"
                              disabled={approveDisabled}
                              onClick={() => void review(coupon, 'approved')}
                            >
                              <span aria-hidden="true">✓</span>
                              {busy === coupon.id ? 'Saving…' : 'Approve'}
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  </section>
                </div>

                {/* Screenshot */}
                <section className="border-t border-line bg-cream px-5 py-5 lg:border-t-0 lg:border-l sm:px-6">
                  <SectionHeading>Screenshot</SectionHeading>
                  <div className="mt-3">
                    <ScreenshotPreview path={coupon.screenshot_path} />
                  </div>
                </section>
              </div>
            </article>
          ))}
        </div>
      )}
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
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="shrink-0 rounded-[5px] border border-line-dark bg-paper px-2.5 py-1.5 text-[12px] font-bold text-tomato hover:bg-tomato-soft"
        aria-label={`Copy ${label}`}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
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
            <button type="button" className="app-button app-button-secondary" disabled={busy} onClick={() => onUnblock()}>Unblock user</button>
          ) : (
            <button type="button" className="admin-reject-button" disabled={busy} onClick={() => onBlock()}>Block user</button>
          )}
          <button
            type="button"
            className="app-button app-button-secondary"
            disabled={busy || Number(coinAmount) === 0 || coinAmount === '' || Number.isNaN(Number(coinAmount))}
            onClick={() => onAdjust(Number(coinAmount), reason)}
          >
            Adjust coins
          </button>
          <button
            type="button"
            className="admin-reject-button"
            disabled={busy || target.coin_balance === 0}
            onClick={() => onSetZero(reason)}
          >
            Set coins to zero
          </button>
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
