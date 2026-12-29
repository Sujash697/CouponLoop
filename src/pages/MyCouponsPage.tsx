import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { CustomSelect } from '../components/CustomSelect';
import { GuestSignInCard } from '../components/SignInPrompt';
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
  created_at: string;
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
