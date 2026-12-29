import { useState } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';
import { useAuth } from '../features/auth/useAuth';

function GoogleMark() {
  return (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white shadow-xs" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 24 24">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z" />
        <path fill="#FBBC05" d="M5.27 14.29A7.18 7.18 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.98 11.98 0 0 0 0 12c0 1.92.46 3.74 1.29 5.38l3.98-3.09Z" />
        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z" />
      </svg>
    </span>
  );
}

interface GuestSignInCardProps {
  title: string;
  subtitle: string;
  benefits: readonly string[];
  compact?: boolean;
}

export function GuestSignInCard({ title, subtitle, benefits, compact = false }: GuestSignInCardProps) {
  const { signInWithGoogle, configured } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    const res = await signInWithGoogle();
    if (res.error) setError(res.error);
    setBusy(false);
  };

  if (compact) {
    return (
      <section
        className="rounded-[18px] border-2 border-marigold bg-marigold-soft px-4 py-4 shadow-[0_10px_24px_-16px_rgba(42,27,20,0.22)] sm:px-6 sm:py-5"
        aria-label={title}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-heading text-[20px] font-extrabold text-ink">{title}</p>
            <p className="mt-1 text-[14px] leading-relaxed text-[#5a3e00]">{subtitle}</p>
            {benefits.length > 0 ? (
              <ul className="mt-2.5 flex flex-wrap gap-2 text-[12px] font-semibold text-ink">
                {benefits.map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5 rounded-full border border-marigold/60 bg-paper px-2.5 py-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-tomato" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          {configured ? (
            <Button type="button" onClick={() => void handleSignIn()} disabled={busy} className="w-full shrink-0 sm:w-auto">
              <GoogleMark />
              <span>{busy ? 'Opening Google…' : 'Sign in with Google'}</span>
            </Button>
          ) : null}
        </div>
        {error ? <p className="mt-2 text-[13px] font-semibold text-danger" role="alert">{error}</p> : null}
      </section>
    );
  }

  return (
    <section
      className="mx-auto max-w-xl rounded-[20px] border-2 border-line-dark bg-paper px-5 py-7 text-center shadow-[0_14px_30px_-18px_rgba(42,27,20,0.22)] sm:px-8 sm:py-9"
      aria-label={title}
    >
      <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full border-2 border-marigold bg-marigold-soft font-heading text-[26px] font-extrabold text-ink">
        %
      </div>
      <h1 className="mt-4 font-heading text-[28px] font-extrabold text-ink sm:text-[32px]">{title}</h1>
      <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-ink-muted">{subtitle}</p>

      {benefits.length > 0 ? (
        <ul className="mx-auto mt-5 max-w-sm space-y-2 text-left text-[14px] text-ink">
          {benefits.map((item) => (
            <li key={item} className="flex items-start gap-2.5 rounded-[10px] border border-line bg-cream px-3.5 py-2.5">
              <span className="mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-tomato text-[10px] font-bold text-white" aria-hidden="true">
                ✓
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {configured ? (
        <Button type="button" size="lg" onClick={() => void handleSignIn()} disabled={busy} className="mt-6 w-full sm:w-auto">
          <GoogleMark />
          <span>{busy ? 'Opening Google…' : 'Continue with Google'}</span>
        </Button>
      ) : (
        <p className="mt-5 text-[13px] text-ink-muted">Supabase is not configured yet.</p>
      )}

      {error ? <p className="mt-3 text-[13px] font-semibold text-danger" role="alert">{error}</p> : null}
    </section>
  );
}

interface SignInModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description: string;
}

export function SignInModal({
  open,
  onClose,
  title = 'Sign in to continue',
  description,
}: SignInModalProps) {
  const { signInWithGoogle, configured } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    const res = await signInWithGoogle();
    if (res.error) setError(res.error);
    setBusy(false);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>Maybe later</Button>
          {configured ? (
            <Button onClick={() => void handleSignIn()} disabled={busy}>
              <GoogleMark />
              <span>{busy ? 'Opening Google…' : 'Continue with Google'}</span>
            </Button>
          ) : null}
        </>
      }
    >
      <p className="text-[15px] leading-relaxed text-ink-muted">{description}</p>
      <ul className="mt-4 space-y-2 text-[14px] text-ink">
        <li className="flex items-center gap-2 rounded-[10px] border border-line bg-cream px-3 py-2">
          <span className="h-2 w-2 rounded-full bg-tomato" aria-hidden="true" />
          Reveal the hidden coupon code, PIN &amp; link
        </li>
        <li className="flex items-center gap-2 rounded-[10px] border border-line bg-cream px-3 py-2">
          <span className="h-2 w-2 rounded-full bg-marigold" aria-hidden="true" />
          Unlock with a 5-second test ad or coins
        </li>
        <li className="flex items-center gap-2 rounded-[10px] border border-line bg-cream px-3 py-2">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          Share coupons &amp; earn 10 coins per approved proof
        </li>
      </ul>
      {error ? <p className="mt-3 text-[13px] font-semibold text-danger" role="alert">{error}</p> : null}
    </Modal>
  );
}

const DISMISS_KEY = 'couponloop:signin-banner-dismissed';

export function GuestSignInBanner() {
  const { configured, loading, user, signInWithGoogle } = useAuth();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);

  if (!configured || loading || user || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage restrictions.
    }
  };

  const handleSignIn = async () => {
    setBusy(true);
    await signInWithGoogle();
    setBusy(false);
  };

  return (
    <div
      className="relative z-10 border-b border-marigold/60 bg-marigold-soft/95 px-4 py-2.5 text-ink"
      role="region"
      aria-label="Sign in reminder"
    >
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marigold font-heading text-[15px] font-extrabold text-ink" aria-hidden="true">
            ₹
          </span>
          <p className="truncate text-[13px] font-medium text-[#5a3e00] sm:text-[14px]">
            <strong className="font-bold text-ink">Browsing as guest.</strong>{' '}
            <span className="hidden min-[400px]:inline">Sign in to unlock coupon codes &amp; earn coins.</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => void handleSignIn()}
            disabled={busy}
            className="min-h-9 shrink-0 px-3 py-1.5 text-[13px]"
          >
            <GoogleMark />
            <span>{busy ? '…' : 'Sign in'}</span>
          </Button>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss sign-in reminder"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[18px] font-bold text-[#5a3e00] hover:bg-marigold/40 hover:text-ink"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}
