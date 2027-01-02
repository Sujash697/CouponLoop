import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { CustomSelect } from '../components/CustomSelect';
import { Modal } from '../components/Modal';
import { GuestSignInCard } from '../components/SignInPrompt';
import { CATEGORIES, LIMITS } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import { prepareCouponImage } from '../lib/image';
import { supabase } from '../lib/supabase';
import { useLiveRefresh } from '../lib/useLiveRefresh';

type Tab = 'shared' | 'unlocked';

interface SharedRow {
  id: string;
  brand: string;
  category: string;
  discount_text: string;
  expires_on: string | null;
  has_no_expiry: boolean;
  tier: 'normal' | 'premium';
  status: string;
  rejection_reason: string | null;
  update_request_note: string | null;
  created_at: string;
}

interface EditableCouponRow {
  id: string;
  brand: string;
  category: string;
  discount_text: string;
  min_order: string | null;
  terms: string;
  expires_on: string | null;
  has_no_expiry: boolean;
  source: string | null;
  where_to_use: string | null;
  offer_type: string | null;
  code: string;
  pin: string | null;
  redeem_link: string | null;
  update_request_note: string | null;
}

interface UnlockedRow {
  unlock_id: string;
  coupon_id: string;
  brand: string;
  discount_text: string;
  expires_on: string | null;
  has_no_expiry: boolean;
  tier: 'normal' | 'premium';
  method: 'ad' | 'coins';
  coins_paid: number;
  report_status: string;
  decision: string | null;
  unlocked_at: string;
}

function formatDate(value: string | null, noExpiry = false) {
  if (noExpiry || !value) return 'No expiry';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: 'Pending review',
    approved: 'Approved — live',
    rejected: 'Rejected',
    needs_update: 'Needs update — action required',
    reserved: 'Reserved',
    unlocked: 'Unlocked',
    expired: 'Expired',
    closed: 'Closed',
    removed: 'Closed',
  };
  return labels[status] ?? status;
}

export function MyCouponsPage() {
  const { configured, user } = useAuth();
  const [tab, setTab] = useState<Tab>('shared');
  const [shared, setShared] = useState<SharedRow[]>([]);
  const [unlocked, setUnlocked] = useState<UnlockedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editTargetId, setEditTargetId] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editNewFile, setEditNewFile] = useState<File | null>(null);
  const [editForm, setEditForm] = useState({
    brand: '',
    category: '',
    discount_text: '',
    min_order: '',
    terms: '',
    expires_on: '',
    has_no_expiry: false,
    source: '',
    where_to_use: '',
    offer_type: '',
    code: '',
    pin: '',
    redeem_link: '',
    update_request_note: '',
  });

  const openEditModal = async (couponId: string) => {
    if (!supabase) return;
    setEditTargetId(couponId);
    setEditLoading(true);
    setEditError(null);
    setEditNewFile(null);
    const { data, error: rpcError } = await supabase.rpc('get_my_coupon_for_edit', {
      p_coupon_id: couponId,
    });
    if (rpcError) {
      setEditError(rpcError.message);
      setEditLoading(false);
      return;
    }
    const row = ((data ?? []) as EditableCouponRow[])[0];
    if (!row) {
      setEditError('This coupon can no longer be edited.');
      setEditLoading(false);
      return;
    }
    setEditForm({
      brand: row.brand,
      category: row.category,
      discount_text: row.discount_text,
      min_order: row.min_order ?? '',
      terms: row.terms,
      expires_on: row.expires_on ?? '',
      has_no_expiry: row.has_no_expiry,
      source: row.source ?? '',
      where_to_use: row.where_to_use ?? '',
      offer_type: row.offer_type ?? '',
      code: row.code,
      pin: row.pin ?? '',
      redeem_link: row.redeem_link ?? '',
      update_request_note: row.update_request_note ?? '',
    });
    setEditLoading(false);
  };

  const submitResubmit = async () => {
    if (!supabase || !user || !editTargetId || editBusy) return;
    setEditBusy(true);
    setEditError(null);
    let uploadedPath: string | null = null;
    try {
      if (editNewFile) {
        const prepared = await prepareCouponImage(editNewFile);
        const ext = prepared.type === 'image/png' ? 'png' : 'jpg';
        uploadedPath = `${user.id}/coupons/${crypto.randomUUID()}.${ext}`;
        const upload = await supabase.storage
          .from('coupon-screenshots')
          .upload(uploadedPath, prepared, {
            cacheControl: '3600',
            contentType: prepared.type,
            upsert: false,
          });
        if (upload.error) throw new Error(upload.error.message);
      }

      const { error: rpcError } = await supabase.rpc('resubmit_coupon', {
        p_coupon_id: editTargetId,
        p_brand: editForm.brand,
        p_category: editForm.category,
        p_discount_text: editForm.discount_text,
        p_min_order: editForm.min_order,
        p_terms: editForm.terms,
        p_expires_on: editForm.has_no_expiry ? null : editForm.expires_on,
        p_code: editForm.code,
        p_pin: editForm.pin,
        p_redeem_link: editForm.redeem_link,
        p_source: editForm.source,
        p_where_to_use: editForm.where_to_use,
        p_offer_type: editForm.offer_type,
        p_has_no_expiry: editForm.has_no_expiry,
        p_screenshot_path: uploadedPath,
      });

      if (rpcError) {
        if (uploadedPath) await supabase.storage.from('coupon-screenshots').remove([uploadedPath]);
        throw new Error(rpcError.message);
      }

      setEditTargetId(null);
      setEditNewFile(null);
      setNotice('Updated coupon resubmitted for review.');
      await load(true);
    } catch (caught) {
      setEditError(caught instanceof Error ? caught.message : 'Could not resubmit coupon.');
    } finally {
      setEditBusy(false);
    }
  };

  const load = async (silent = false) => {
    if (!configured || !supabase || !user) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError(null);

    const [sharedResult, unlockedResult] = await Promise.all([
      supabase.rpc('list_my_shared_coupons'),
      supabase.rpc('list_my_unlocked_coupons'),
    ]);

    if (sharedResult.error) setError(sharedResult.error.message);
    else setShared((sharedResult.data ?? []) as SharedRow[]);

    if (unlockedResult.error) setError(unlockedResult.error.message);
    else setUnlocked((unlockedResult.data ?? []) as UnlockedRow[]);

    if (!silent) setLoading(false);
  };

  useEffect(() => {
    if (configured && user) void load();
  }, [configured, user]);

  useLiveRefresh(() => {
    void load(true);
  }, Boolean(configured && user));

  if (!configured) return <p className="text-[15px] text-ink-muted">Connect Supabase to see your coupons.</p>;
  if (!user) {
    return (
      <GuestSignInCard
        title="Sign in to view My coupons"
        subtitle="Everything you share and unlock is saved safely to your account."
        benefits={[
          'Check approval status of coupons you shared',
          'See every coupon you unlocked anytime',
          'Report Worked, Did not work, or Not used yet',
        ]}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">My coupons</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Your shared and unlocked coupons</h1>
        <p className="mt-2 text-[15px] text-ink-muted">Track what you shared and report what happened to coupons you unlocked.</p>
      </div>

      {error ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-4 py-3 text-[14px] text-danger" role="alert">{error}</div> : null}
      {notice ? <div className="rounded-[6px] border border-success/30 bg-success-soft px-4 py-3 text-[14px] text-success" role="status">{notice}</div> : null}

      <div className="flex gap-2" role="tablist" aria-label="Coupon lists">
        {(['shared', 'unlocked'] as const).map((tabName) => (
          <Button
            key={tabName}
            type="button"
            variant="ghost"
            role="tab"
            aria-selected={tab === tabName}
            onClick={() => setTab(tabName)}
            className={[
              'rounded-full border-2 px-4 py-2 text-[14px] font-semibold',
              tab === tabName
                ? 'border-tomato bg-tomato-soft text-tomato hover:bg-tomato-soft'
                : 'border-line bg-paper text-ink-muted hover:border-line-dark hover:bg-paper',
            ].join(' ')}
          >
            {tabName === 'shared' ? 'Shared by me' : 'Unlocked by me'}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-[8px] border-2 border-line bg-paper px-6 py-10 text-center text-ink-muted">Loading your coupons…</div>
      ) : tab === 'shared' ? (
        shared.length ? (
          <ul className="space-y-3">
            {shared.map((coupon) => (
              <li key={coupon.id} className="rounded-[8px] border-2 border-line bg-paper px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-heading text-[18px] font-bold text-ink">
                      {coupon.brand} <span className="text-tomato">{coupon.discount_text}</span>
                    </p>
                    <p className={[
                      'mt-1 text-[13px] font-semibold',
                      coupon.status === 'approved' ? 'text-success' : coupon.status === 'rejected' ? 'text-danger' : 'text-[#9a6700]',
                    ].join(' ')}>
                      {statusLabel(coupon.status)}
                    </p>
                    {coupon.status === 'rejected' && coupon.rejection_reason ? (
                      <p className="mt-2 text-[13px] text-ink-muted">Reason: {coupon.rejection_reason}</p>
                    ) : null}
                    {coupon.status === 'needs_update' ? (
                      <div className="mt-3 rounded-[8px] border border-marigold bg-marigold-soft p-3">
                        <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-[#5a3e00]">Admin requested an update</p>
                        <p className="mt-1 text-[14px] text-ink">{coupon.update_request_note || 'Please review and update your coupon details.'}</p>
                        <Button
                          type="button"
                          className="mt-3 min-h-10 px-4 py-2 text-[13px]"
                          onClick={() => void openEditModal(coupon.id)}
                        >
                          Edit &amp; resubmit
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="text-right text-[12px] text-ink-muted">
                    <p>{coupon.tier === 'premium' ? 'Premium' : 'Normal'}</p>
                    <p>{formatDate(coupon.expires_on, coupon.has_no_expiry)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState tab="shared" />
        )
      ) : (
        unlocked.length ? (
          <ul className="space-y-3">
            {unlocked.map((unlock) => (
              <li key={unlock.unlock_id} className="rounded-[8px] border-2 border-line bg-paper px-4 py-4">
                <UnlockedCouponCard unlock={unlock} onChanged={() => void load()} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState tab="unlocked" />
        )
      )}

      <Modal
        open={Boolean(editTargetId)}
        title="Edit & resubmit coupon"
        onClose={() => {
          if (!editBusy) setEditTargetId(null);
        }}
        actions={(
          <>
            <Button variant="secondary" disabled={editBusy} onClick={() => setEditTargetId(null)}>Cancel</Button>
            <Button disabled={editLoading || editBusy} onClick={() => void submitResubmit()}>
              {editBusy ? 'Resubmitting…' : 'Resubmit for review'}
            </Button>
          </>
        )}
      >
        {editLoading ? (
          <p className="text-[14px] text-ink-muted">Loading your coupon…</p>
        ) : (
          <div className="max-h-[62vh] space-y-3 overflow-y-auto pr-1 text-[14px]">
            {editForm.update_request_note ? (
              <div className="rounded-[8px] border border-marigold bg-marigold-soft p-3 text-[#5a3e00]">
                <p className="text-[11px] font-bold uppercase tracking-[0.06em]">What to update</p>
                <p className="mt-1 text-[14px] font-semibold text-ink">{editForm.update_request_note}</p>
              </div>
            ) : null}
            {editError ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger" role="alert">{editError}</div> : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="resub-brand" className="mb-1 block text-[12px] font-semibold text-ink">Brand *</label>
                <input id="resub-brand" value={editForm.brand} onChange={(e) => setEditForm((f) => ({ ...f, brand: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
              </div>
              <div>
                <label htmlFor="resub-category" className="mb-1 block text-[12px] font-semibold text-ink">Category *</label>
                <CustomSelect
                  id="resub-category"
                  value={editForm.category}
                  onChange={(value) => setEditForm((f) => ({ ...f, category: value }))}
                  ariaLabel="Category"
                  options={CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="resub-discount" className="mb-1 block text-[12px] font-semibold text-ink">What you get *</label>
                <input id="resub-discount" value={editForm.discount_text} onChange={(e) => setEditForm((f) => ({ ...f, discount_text: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
              </div>
              <div>
                <label htmlFor="resub-min" className="mb-1 block text-[12px] font-semibold text-ink">Minimum order</label>
                <input id="resub-min" value={editForm.min_order} onChange={(e) => setEditForm((f) => ({ ...f, min_order: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="resub-source" className="mb-1 block text-[12px] font-semibold text-ink">Source *</label>
                <CustomSelect
                  id="resub-source"
                  value={editForm.source}
                  onChange={(value) => setEditForm((f) => ({ ...f, source: value }))}
                  ariaLabel="Source"
                  options={[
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
                <label htmlFor="resub-offer-type" className="mb-1 block text-[12px] font-semibold text-ink">Offer type *</label>
                <CustomSelect
                  id="resub-offer-type"
                  value={editForm.offer_type}
                  onChange={(value) => setEditForm((f) => ({ ...f, offer_type: value }))}
                  ariaLabel="Offer type"
                  options={[
                    { value: 'Discount', label: 'Discount' },
                    { value: 'Fixed price', label: 'Fixed price' },
                    { value: 'Free item', label: 'Free item' },
                  ]}
                />
              </div>
            </div>

            <div>
              <label htmlFor="resub-where" className="mb-1 block text-[12px] font-semibold text-ink">Where to use *</label>
              <input id="resub-where" value={editForm.where_to_use} onChange={(e) => setEditForm((f) => ({ ...f, where_to_use: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
            </div>

            <div>
              <label htmlFor="resub-expiry" className="mb-1 block text-[12px] font-semibold text-ink">Expiry date</label>
              <input
                id="resub-expiry"
                type="date"
                disabled={editForm.has_no_expiry}
                value={editForm.has_no_expiry ? '' : editForm.expires_on}
                onChange={(e) => setEditForm((f) => ({ ...f, expires_on: e.target.value }))}
                className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2 disabled:opacity-60"
              />
              <label className="mt-1.5 flex items-center gap-2 text-[12px] text-ink-muted">
                <input
                  type="checkbox"
                  checked={editForm.has_no_expiry}
                  onChange={(e) => setEditForm((f) => ({ ...f, has_no_expiry: e.target.checked, expires_on: e.target.checked ? '' : f.expires_on }))}
                  className="h-4 w-4 accent-[#c93a2b]"
                />
                This coupon has no expiry
              </label>
            </div>

            <div>
              <label htmlFor="resub-terms" className="mb-1 block text-[12px] font-semibold text-ink">Terms *</label>
              <textarea id="resub-terms" rows={3} value={editForm.terms} onChange={(e) => setEditForm((f) => ({ ...f, terms: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
            </div>

            <div>
              <label htmlFor="resub-code" className="mb-1 block text-[12px] font-semibold text-ink">Coupon code *</label>
              <input id="resub-code" value={editForm.code} onChange={(e) => setEditForm((f) => ({ ...f, code: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2 font-mono" autoComplete="off" />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="resub-pin" className="mb-1 block text-[12px] font-semibold text-ink">PIN (optional)</label>
                <input id="resub-pin" value={editForm.pin} onChange={(e) => setEditForm((f) => ({ ...f, pin: e.target.value }))} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" autoComplete="off" />
              </div>
              <div>
                <label htmlFor="resub-link" className="mb-1 block text-[12px] font-semibold text-ink">Redeem button link (if any)</label>
                <input id="resub-link" type="url" value={editForm.redeem_link} onChange={(e) => setEditForm((f) => ({ ...f, redeem_link: e.target.value }))} placeholder="https://..." className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2" />
                <p className="mt-1 text-[11px] text-ink-muted">Tap Redeem → open in browser → copy and paste the link.</p>
              </div>
            </div>

            <div>
              <label htmlFor="resub-screenshot" className="mb-1 block text-[12px] font-semibold text-ink">Replace screenshot (optional)</label>
              <input
                id="resub-screenshot"
                type="file"
                accept={LIMITS.ACCEPTED_IMAGE_TYPES.join(',')}
                onChange={(e) => setEditNewFile(e.target.files?.[0] ?? null)}
                className="block w-full text-[13px] text-ink file:mr-3 file:rounded-[6px] file:border file:border-line-dark file:bg-cream file:px-3 file:py-1.5 file:text-[12px] file:font-semibold"
              />
              <p className="mt-1 text-[11px] text-ink-muted">Leave empty to keep your previous screenshot.</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function EmptyState({ tab }: { tab: Tab }) {
  return (
    <div className="rounded-[8px] border-2 border-dashed border-line-dark bg-paper px-6 py-10 text-center">
      <p className="font-heading text-xl font-bold text-ink">Nothing here yet</p>
      <p className="mt-2 text-[14px] text-ink-muted">
        {tab === 'shared' ? 'Coupons you share will show up here.' : 'Coupons you unlock will show up here.'}
      </p>
      <Link to={tab === 'shared' ? '/share' : '/'} className="mt-3 inline-block font-semibold text-tomato">
        {tab === 'shared' ? 'Share a coupon' : 'Find a coupon'}
      </Link>
    </div>
  );
}

function UnlockedCouponCard({ unlock, onChanged }: { unlock: UnlockedRow; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<'worked' | 'failed' | 'not_used'>('not_used');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsProof = report === 'worked' || report === 'failed';
  const canSubmit = report === 'not_used' || (
    report === 'worked'
      ? Boolean(file)
      : Boolean(file && reason)
  );

  const submit = async () => {
    if (!canSubmit || !supabase) return;
    setBusy(true);
    setError(null);

    try {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;
      if (!uid) throw new Error('Sign in again before reporting.');

      let path: string | null = null;
      let hash: string | null = null;

      if (file) {
        const prepared = await prepareCouponImage(file);
        const ext = prepared.type === 'image/png' ? 'png' : 'jpg';
        path = `${uid}/proofs/${unlock.unlock_id}/${crypto.randomUUID()}.${ext}`;
        const bytes = await prepared.arrayBuffer();
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        hash = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');

        const upload = await supabase.storage.from('coupon-screenshots').upload(path, prepared, {
          cacheControl: '3600',
          contentType: prepared.type,
          upsert: false,
        });
        if (upload.error) throw new Error(upload.error.message);
      }

      const result = await supabase.rpc('submit_report', {
        p_unlock_id: unlock.unlock_id,
        p_report_status: report,
        p_reason: report === 'failed' ? reason : null,
        p_note: note.trim() || null,
        p_screenshot_path: path,
        p_file_hash: hash,
      });

      if (result.error) {
        if (path) await supabase.storage.from('coupon-screenshots').remove([path]);
        throw new Error(result.error.message);
      }

      setOpen(false);
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not submit report.');
    } finally {
      setBusy(false);
    }
  };

  const statusText = unlock.decision
    ? `Closed: ${unlock.decision}`
    : unlock.report_status === 'none'
      ? 'Report needed'
      : unlock.report_status === 'not_used'
        ? 'Not used yet'
        : unlock.report_status === 'worked'
          ? 'Worked — proof submitted'
          : 'Did not work — report submitted';

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-heading text-[18px] font-bold text-ink">
            {unlock.brand} <span className="text-tomato">{unlock.discount_text}</span>
          </p>
          <p className="mt-1 text-[13px] font-semibold text-[#9a6700]">{statusText}</p>
          <p className="mt-1 text-[12px] text-ink-muted">
            {unlock.method === 'coins' ? `Unlocked with ${unlock.coins_paid} coins` : 'Unlocked with test ad'} · {formatDate(unlock.expires_on, unlock.has_no_expiry)}
          </p>
        </div>
        {!unlock.decision && unlock.report_status !== 'worked' && unlock.report_status !== 'failed' ? (
          <Button type="button" onClick={() => setOpen((value) => !value)}>
            {open ? 'Close report' : 'Report result'}
          </Button>
        ) : null}
      </div>

      {open ? (
        <div className="mt-4 space-y-4 border-t border-dashed border-line pt-4">
          {error ? <div className="rounded-[6px] border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger" role="alert">{error}</div> : null}
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold text-ink">How did the coupon go?</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {([
                ['worked', 'Worked'],
                ['failed', 'Did not work'],
                ['not_used', 'Not used yet'],
              ] as const).map(([value, label]) => (
                <label key={value} className={[
                  'flex min-h-[44px] items-center gap-2 rounded-[6px] border-2 px-3 py-2 text-[14px] font-semibold',
                  report === value ? 'border-tomato bg-tomato-soft text-tomato' : 'border-line bg-cream text-ink-muted',
                ].join(' ')}>
                  <input type="radio" name={`report-${unlock.unlock_id}`} value={value} checked={report === value} onChange={() => setReport(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          {report === 'failed' ? (
            <div>
              <label htmlFor={`reason-${unlock.unlock_id}`} className="mb-1.5 block text-[13px] font-semibold text-ink">Failure reason *</label>
              <CustomSelect
                id={`reason-${unlock.unlock_id}`}
                value={reason}
                onChange={setReason}
                ariaLabel="Failure reason"
                placeholder="Choose a reason"
                options={[
                  { value: '', label: 'Choose a reason', disabled: true },
                  { value: 'already_used', label: 'Already used' },
                  { value: 'expired', label: 'Expired' },
                  { value: 'invalid_code', label: 'Invalid code' },
                  { value: 'condition_not_met', label: 'Condition not met' },
                ]}
              />
            </div>
          ) : null}

          {needsProof ? (
            <div>
              <label htmlFor={`proof-${unlock.unlock_id}`} className="mb-1.5 block text-[13px] font-semibold text-ink">
                {report === 'worked' ? 'Screenshot showing discount applied *' : 'Screenshot of the error *'}
              </label>
              <input
                id={`proof-${unlock.unlock_id}`}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                className="block w-full text-[14px] text-ink file:mr-3 file:rounded-[6px] file:border-2 file:border-line-dark file:bg-cream file:px-3 file:py-2 file:text-[14px] file:font-semibold"
              />
              <p className="mt-1.5 text-[12px] text-ink-muted">Hide address, phone number and payment details.</p>
            </div>
          ) : null}

          {report !== 'not_used' ? (
            <div>
              <label htmlFor={`note-${unlock.unlock_id}`} className="mb-1.5 block text-[13px] font-semibold text-ink">Additional note (optional)</label>
              <textarea id={`note-${unlock.unlock_id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} className="w-full rounded-[6px] border-2 border-line bg-cream px-3 py-2.5 text-[14px]" />
            </div>
          ) : null}

          <Button type="button" disabled={!canSubmit || busy} onClick={() => void submit()}>
            {busy ? 'Submitting…' : 'Submit report'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
