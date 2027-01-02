import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { GuestSignInCard } from '../components/SignInPrompt';
import { SITE } from '../config/site';
import { useAuth } from '../features/auth/useAuth';
import { supabase } from '../lib/supabase';

const ADMIN_BLOCK_MESSAGE = 'Admin accounts cannot be self-deleted to protect audit logs.';

function buildDeletionMailtoUrl(email: string | undefined): string {
  const subject = encodeURIComponent(`${SITE.name} account deletion request`);
  const accountLine = email?.trim()
    ? `Google account email: ${email.trim()}`
    : 'Google account email: (please include the email you signed in with)';
  const body = encodeURIComponent(
    [
      `Hello ${SITE.name} team,`,
      '',
      'Please permanently delete my CouponLoop account and associated data.',
      accountLine,
      '',
      'Thank you.',
    ].join('\n'),
  );
  return `mailto:${SITE.contactEmail}?subject=${subject}&body=${body}`;
}

function clearLocalAppState(): void {
  try {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('couponloop:')) localStorage.removeItem(key);
    });
  } catch {
    // Ignore storage access errors.
  }
  try {
    Object.keys(sessionStorage).forEach((key) => {
      if (key.startsWith('couponloop:')) sessionStorage.removeItem(key);
    });
  } catch {
    // Ignore storage access errors.
  }
}

function defaultOpenMailto(url: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export interface DeleteAccountPageProps {
  openMailto?: (url: string) => void;
}

export function DeleteAccountPage({ openMailto = defaultOpenMailto }: DeleteAccountPageProps = {}) {
  const { configured, loading, user, profile, isAdmin, signOut } = useAuth();
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const isConfirmed = confirmText.trim().toUpperCase() === 'DELETE';

  const copySupportEmail = async () => {
    try {
      await navigator.clipboard.writeText(SITE.contactEmail);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      setError(`Copy ${SITE.contactEmail} manually from below.`);
    }
  };

  const triggerEmailFallbackAndSignOut = async () => {
    const mailtoUrl = buildDeletionMailtoUrl(user?.email);
    openMailto(mailtoUrl);
    clearLocalAppState();
    await signOut({ redirectTo: '/?notice=deletion_requested' });
  };

  const handleDeleteAccount = async () => {
    if (!isConfirmed || busy || !user) return;
    setError(null);
    setBusy(true);

    if (isAdmin || profile?.role === 'admin') {
      setError(ADMIN_BLOCK_MESSAGE);
      setBusy(false);
      return;
    }

    if (!configured || !supabase) {
      await triggerEmailFallbackAndSignOut();
      return;
    }

    try {
      const { data, error: fnError } = await supabase.functions.invoke<{
        deleted?: boolean;
        error?: string;
      }>('delete-account', {
        method: 'POST',
      });

      if (fnError) {
        // Respect explicit 403 admin self-delete guard from the server.
        const ctx = (fnError as { context?: Response }).context;
        if (ctx && ctx.status === 403) {
          try {
            const body = (await ctx.json()) as { error?: string };
            setError(body.error || ADMIN_BLOCK_MESSAGE);
          } catch {
            setError(ADMIN_BLOCK_MESSAGE);
          }
          setBusy(false);
          return;
        }
        await triggerEmailFallbackAndSignOut();
        return;
      }

      if (!data?.deleted) {
        await triggerEmailFallbackAndSignOut();
        return;
      }

      clearLocalAppState();
      await signOut({ redirectTo: '/?notice=account_deleted' });
    } catch {
      await triggerEmailFallbackAndSignOut();
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl rounded-[8px] border-2 border-line bg-paper px-6 py-10 text-center text-[15px] text-ink-muted">
        Loading account details…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Account</p>
          <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Delete account &amp; data</h1>
        </div>
        <GuestSignInCard
          title="Sign in to delete your account"
          subtitle="You must be signed in with your Google account to verify ownership and permanently delete your CouponLoop data."
          benefits={[
            'Removes your profile, coin balance, and history',
            'Deletes uploaded coupon codes and screenshots',
            'Or email support if you can no longer sign in',
          ]}
        />
        <div className="rounded-[8px] border-2 border-line bg-paper p-5">
          <p className="text-[14px] leading-relaxed text-ink-muted">
            Can&apos;t sign in? Email us at{' '}
            <a href={`mailto:${SITE.contactEmail}`} className="font-semibold text-ink underline">
              {SITE.contactEmail}
            </a>{' '}
            from your Google account email and we will delete your data.
          </p>
          <div className="mt-3">
            <Button type="button" variant="secondary" onClick={() => void copySupportEmail()}>
              {copiedEmail ? 'Copied!' : `Copy ${SITE.contactEmail}`}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (isAdmin || profile?.role === 'admin') {
    return (
      <article className="mx-auto max-w-2xl space-y-5">
        <div>
          <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Account</p>
          <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Delete account &amp; data</h1>
        </div>
        <div
          className="rounded-[8px] border-2 border-marigold bg-marigold-soft p-5 sm:p-6"
          role="alert"
        >
          <h2 className="font-heading text-[20px] font-bold text-[#5a3e00]">
            Self-deletion disabled for admins
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#5a3e00]">
            {ADMIN_BLOCK_MESSAGE}
          </p>
          <p className="mt-3 text-[13px] leading-relaxed text-[#5a3e00]">
            If you need to retire an admin account, transfer admin access first or contact{' '}
            <a href={`mailto:${SITE.contactEmail}`} className="font-semibold underline">
              {SITE.contactEmail}
            </a>.
          </p>
        </div>
        <Link to="/" className="app-button-base app-button-secondary px-5 no-underline">
          Back to coupons
        </Link>
      </article>
    );
  }

  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="font-heading text-[13px] font-bold uppercase tracking-[0.16em] text-tomato">Account</p>
        <h1 className="mt-2 font-heading text-[34px] font-extrabold text-ink">Delete account &amp; data</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
          Signed in as <strong className="text-ink">{user.email || profile?.name || 'your account'}</strong>.
        </p>
      </div>

      <section className="rounded-[8px] border-2 border-danger/40 bg-paper p-5 sm:p-6">
        <h2 className="font-heading text-[20px] font-bold text-ink">What will be permanently deleted</h2>
        <ul className="mt-3 space-y-2 text-[15px] leading-relaxed text-ink-muted">
          <li className="flex items-start gap-2.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
            <span>Your Google profile record and coin balance</span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
            <span>Your shared coupons and private codes, PINs, and links</span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
            <span>Your unlock history, proofs, coin history, and notifications</span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
            <span>All screenshots you uploaded to private storage</span>
          </li>
        </ul>

        <div className="mt-5 rounded-[6px] border border-danger/30 bg-danger-soft/60 px-4 py-3 text-[13px] leading-relaxed text-ink">
          <strong>This cannot be undone.</strong> Deleting your account removes all data above permanently.
        </div>

        <div className="mt-5">
          <label htmlFor="delete-confirm-input" className="mb-1.5 block text-[14px] font-bold text-ink">
            Type <span className="font-mono text-danger">DELETE</span> to confirm
          </label>
          <input
            id="delete-confirm-input"
            type="text"
            value={confirmText}
            onChange={(e) => {
              setConfirmText(e.target.value);
              if (error) setError(null);
            }}
            placeholder="DELETE"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={busy}
            className="min-h-[46px] w-full rounded-[6px] border-2 border-line-dark bg-cream px-3.5 py-2.5 font-mono text-[16px] text-ink placeholder:text-ink-muted/60 focus:border-danger focus:outline-none"
          />
        </div>

        {error ? (
          <p className="mt-4 rounded-[6px] border border-danger/40 bg-danger-soft px-3.5 py-2.5 text-[14px] font-medium text-danger" role="alert">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <Button
            type="button"
            variant="danger"
            disabled={!isConfirmed || busy}
            onClick={() => void handleDeleteAccount()}
            className="min-h-[46px] w-full sm:w-auto"
          >
            {busy ? 'Deleting account…' : 'Permanently delete my account'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => void triggerEmailFallbackAndSignOut()}
            className="min-h-[46px] w-full sm:w-auto"
          >
            Request deletion by email
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => void copySupportEmail()}
            className="min-h-[44px] w-full border border-line-dark bg-cream text-ink hover:bg-cream-deep sm:w-auto"
          >
            {copiedEmail ? 'Copied!' : `Copy ${SITE.contactEmail}`}
          </Button>
        </div>

        <p className="mt-4 text-[13px] leading-relaxed text-ink-muted">
          You will be signed out right away. Once deleted, signing back in with Google creates a brand-new account.
        </p>
      </section>

      <div className="text-[13px] text-ink-muted">
        Changed your mind?{' '}
        <Link to="/" className="font-semibold text-tomato underline">
          Return to coupons
        </Link>
        {' · '}
        <Link to="/privacy" className="font-semibold text-ink underline">
          Privacy policy
        </Link>
      </div>
    </article>
  );
}
