import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { SITE } from '../config/site';
import { Button } from './Button';
import { CursorLight } from './CursorLight';
import { SeasonalAtmosphere } from './SeasonalAtmosphere';
import { GuestSignInBanner } from './SignInPrompt';
import { useAuth } from '../features/auth/useAuth';
import { supabase } from '../lib/supabase';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import type { InstallPromptEvent } from '../lib/installPrompt';

const navItems = [
  { to: '/', label: 'Get', icon: TicketIcon },
  { to: '/share', label: 'Share', icon: ShareIcon },
  { to: '/my-coupons', label: 'My coupons', icon: FolderIcon },
  { to: '/wallet', label: 'Wallet', icon: WalletIcon },
] as const;

export function Layout() {
  const { configured, loading, user, profile, signInWithGoogle, signOut } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(() => {
    const notice = new URLSearchParams(window.location.search).get('notice');
    if (notice === 'account_deleted') return 'Your account and data have been deleted.';
    if (notice === 'deletion_requested') return 'Deletion request opened. You have been signed out.';
    return null;
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('notice')) return;
    params.delete('notice');
    const cleanSearch = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${location.hash}`,
    );
  }, [location.pathname, location.search, location.hash]);

  const loadUnreadCount = async () => {
    const client = supabase;
    if (!configured || !client || !user) {
      setUnreadCount(0);
      return;
    }
    const { count, error } = await client
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('is_read', false);
    if (!error) setUnreadCount(count ?? 0);
  };

  useEffect(() => {
    void loadUnreadCount();
    const onUpdated = () => void loadUnreadCount();
    window.addEventListener('couponloop:notifications-updated', onUpdated);
    return () => window.removeEventListener('couponloop:notifications-updated', onUpdated);
  }, [configured, user]);

  useLiveRefresh(() => {
    void loadUnreadCount();
  }, Boolean(configured && user));

  useEffect(() => {
    setMenuOpen(false);
    const titles: Record<string, string> = {
      '/': 'CouponLoop — pass on a coupon, pick one up',
      '/share': 'Share a coupon — CouponLoop',
      '/my-coupons': 'My coupons — CouponLoop',
      '/wallet': 'Wallet — CouponLoop',
      '/notifications': 'Notifications — CouponLoop',
      '/how-it-works': 'How it works — CouponLoop',
      '/faq': 'FAQ — CouponLoop',
      '/privacy': 'Privacy policy — CouponLoop',
      '/terms': 'Terms of use — CouponLoop',
      '/contact': 'Contact — CouponLoop',
      '/delete-account': 'Delete account & data — CouponLoop',
      '/admin': 'Admin — CouponLoop',
    };
    const nextTitle = location.pathname.startsWith('/coupon/')
      ? 'Coupon details — CouponLoop'
      : titles[location.pathname] ?? 'CouponLoop — pass on a coupon, pick one up';
    document.title = nextTitle;
  }, [location.pathname]);

  useEffect(() => {
    const updateScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, [location.pathname]);

  useEffect(() => {
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = '';
    localStorage.removeItem('couponloop-theme');
  }, []);

  useEffect(() => {
    const promptReady = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', promptReady);
    return () => window.removeEventListener('beforeinstallprompt', promptReady);
  }, []);

  useEffect(() => {
    const online = () => setIsOffline(false);
    const offline = () => setIsOffline(true);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  const displayName = profile?.name || user?.email || 'Guest';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'G';
  const coins = profile?.coin_balance ?? 0;

  const handleSignIn = async () => {
    setSignInError(null);
    const res = await signInWithGoogle();
    if (res.error) setSignInError(res.error);
  };

  const hideSignInBanner = ['/share', '/my-coupons', '/wallet', '/notifications', '/admin', '/delete-account'].includes(location.pathname);

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-cream text-ink">
      <div
        className="scroll-progress-bar"
        style={{ transform: `scaleX(${scrollProgress})` }}
        aria-hidden="true"
      />
      <SeasonalAtmosphere />
      <CursorLight />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded focus:bg-paper focus:px-4 focus:py-2 focus:text-ink focus:shadow"
      >
        Skip to content
      </a>

      {isOffline ? (
        <div className="relative z-10 border-b-2 border-marigold/50 bg-marigold-soft px-4 py-3 text-center text-[13px] text-[#5a3e00]" role="status">
          <strong>You are offline.</strong> The app shell may remain open, but coupon codes and screenshots cannot be loaded until your connection returns.
        </div>
      ) : null}

      {!configured ? (
        <div className="relative z-10 border-b-2 border-marigold/50 bg-marigold-soft px-4 py-2 text-center text-[13px] text-[#5a3e00]">
          <strong>Setup needed:</strong> Supabase isn’t connected yet. Real app features will appear after Supabase is configured.
        </div>
      ) : null}

      <header className="sticky top-0 z-50 border-b-2 border-line bg-paper/95 backdrop-blur-md sm:relative sm:z-50 sm:bg-paper sm:backdrop-blur-none">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:flex-wrap sm:gap-x-3 sm:gap-y-3 sm:px-6 sm:py-3">
          <NavLink to="/" className="group flex min-w-0 shrink items-center gap-2 no-underline sm:gap-3">
            <span className="logo-badge-spin inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-tomato bg-tomato-soft font-heading text-[16px] font-extrabold text-tomato sm:h-11 sm:w-11 sm:text-[22px]" aria-hidden="true">
              %
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-heading text-[21px] font-extrabold leading-none tracking-tight text-tomato min-[390px]:text-[24px] sm:text-[36px]">
                {SITE.name}
              </span>
              <span className="mt-1 hidden text-[12px] font-semibold tracking-[0.04em] text-ink-muted sm:block">
                {SITE.tagline}
              </span>
            </span>
          </NavLink>

          <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-3">
            {installPrompt ? (
              <Button
                type="button"
                variant="secondary"
                className="hidden min-h-10 px-3 text-[13px] text-ink hover:bg-cream-deep sm:inline-flex"
                onClick={async () => {
                  await installPrompt.prompt();
                  await installPrompt.userChoice;
                  setInstallPrompt(null);
                }}
              >
                Install app
              </Button>
            ) : null}
            <NavLink
              to="/notifications"
              className={({ isActive }) =>
                [
                  'bell-hover relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors sm:h-10 sm:w-10',
                  isActive
                    ? 'border-tomato bg-tomato-soft text-tomato'
                    : 'border-line bg-cream text-ink-muted hover:border-line-dark hover:text-ink',
                ].join(' ')
              }
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              title={unreadCount > 0 ? `${unreadCount} unread` : 'Notifications'}
            >
              <BellIcon />
              {user && unreadCount > 0 ? (
                <span
                  className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-tomato sm:right-1.5 sm:top-1.5"
                  aria-hidden="true"
                />
              ) : null}
            </NavLink>

            <div
              key={coins}
              className="coin-pill-interactive coin-pop flex items-center gap-1.5 rounded-full border-2 border-marigold bg-marigold px-2 py-1 text-ink sm:gap-2 sm:px-3 sm:py-1.5"
              aria-label={`Coin balance: ${coins} coins`}
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-marigold sm:h-6 sm:w-6 sm:text-[12px]" aria-hidden="true">₹</span>
              <span className="text-[13px] font-bold text-ink sm:text-[14px]">{coins}</span>
              <span className="hidden text-[13px] font-semibold text-ink min-[440px]:inline">coins</span>
            </div>

            {loading ? (
              <div className="h-9 w-9 animate-pulse rounded-full border-2 border-line bg-cream sm:h-10 sm:w-10" aria-label="Loading" />
            ) : user ? (
              <div className="relative">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setMenuOpen((v) => !v)}
                  className="h-9 min-h-9 w-9 rounded-full border-2 border-tomato bg-tomato-soft p-0 font-heading text-[14px] font-bold text-tomato hover:bg-tomato-soft sm:h-10 sm:min-h-10 sm:w-10 sm:text-[15px]"
                  aria-label={`Account: ${displayName}`}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title={displayName}
                >
                  {initial}
                </Button>
                {menuOpen ? (
                  <div className="absolute right-0 top-12 z-50 w-56 rounded-[12px] border-2 border-line-dark bg-paper p-2 shadow-[0_14px_30px_-10px_rgba(43,33,24,0.22)]" role="menu">
                    <p className="px-3 py-2 text-[13px] text-ink-muted">
                      Signed in as <span className="font-semibold text-ink">{displayName}</span>
                    </p>
                    {profile?.is_blocked ? (
                      <p className="px-3 pb-2 text-[12px] font-semibold text-danger">This account is blocked.</p>
                    ) : null}
                    {installPrompt ? (
                      <Button
                        type="button"
                        variant="ghost"
                        role="menuitem"
                        className="flex w-full justify-start rounded-md px-3 py-2 text-left text-[14px] font-semibold text-tomato hover:bg-cream sm:hidden"
                        onClick={async () => {
                          setMenuOpen(false);
                          await installPrompt.prompt();
                          await installPrompt.userChoice;
                          setInstallPrompt(null);
                        }}
                      >
                        Install app
                      </Button>
                    ) : null}
                    <NavLink
                      to="/notifications"
                      role="menuitem"
                      className="block rounded-md px-3 py-2 text-[14px] font-semibold text-ink no-underline hover:bg-cream"
                      onClick={() => setMenuOpen(false)}
                    >
                      Notifications
                    </NavLink>
                    {profile?.role === 'admin' ? (
                      <NavLink
                        to="/admin"
                        role="menuitem"
                        className="block rounded-md px-3 py-2 text-[14px] font-semibold text-ink no-underline hover:bg-cream"
                        onClick={() => setMenuOpen(false)}
                      >
                        Admin
                      </NavLink>
                    ) : null}
                    <NavLink
                      to="/delete-account"
                      role="menuitem"
                      className="block rounded-md px-3 py-2 text-[14px] font-semibold text-danger no-underline hover:bg-danger-soft/60"
                      onClick={() => setMenuOpen(false)}
                    >
                      Delete account &amp; data
                    </NavLink>
                    <Button
                      type="button"
                      variant="ghost"
                      role="menuitem"
                      className="flex w-full justify-start rounded-md px-3 py-2 text-left text-[14px] font-semibold text-ink hover:bg-cream"
                      onClick={async () => { setMenuOpen(false); await signOut(); }}
                    >
                      Sign out
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : configured ? (
              <Button
                type="button"
                onClick={handleSignIn}
                className="min-h-9 px-3 py-1.5 text-[13px] sm:min-h-10 sm:px-3.5 sm:py-2 sm:text-[14px]"
              >
                Sign in
              </Button>
            ) : (
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-line-dark bg-cream-deep font-heading text-[14px] font-bold text-ink sm:h-10 sm:w-10 sm:text-[15px]" title="Connect Supabase to enable sign-in">
                G
              </div>
            )}
          </div>
        </div>

        {signInError ? (
          <div className="mx-auto max-w-5xl px-4 pb-3 sm:px-6">
            <p className="rounded-[6px] border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger" role="status">
              Sign-in failed: {signInError}
            </p>
          </div>
        ) : null}

        {/* Desktop nav */}
        <nav className="mx-auto hidden max-w-5xl px-4 pb-3 sm:block sm:px-6" aria-label="Main">
          <ul className="flex flex-wrap items-center gap-1.5">
            {navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    [
                      'inline-flex items-center gap-2 rounded-full border-2 px-4 py-1.5 text-[15px] font-semibold no-underline transition-colors',
                      isActive
                        ? 'border-tomato bg-tomato-soft text-tomato'
                        : 'border-transparent text-ink-muted hover:border-line hover:bg-cream hover:text-ink',
                    ].join(' ')
                  }
                >
                  <item.icon />
                  {item.label}
                </NavLink>
              </li>
            ))}
            <li>
              <NavLink
                to="/notifications"
                className={({ isActive }) =>
                  [
                    'inline-flex items-center gap-2 rounded-full border-2 px-4 py-1.5 text-[15px] font-semibold no-underline transition-colors',
                    isActive
                      ? 'border-tomato bg-tomato-soft text-tomato'
                      : 'border-transparent text-ink-muted hover:border-line hover:bg-cream hover:text-ink',
                  ].join(' ')
                }
              >
                <BellIcon />
                Notifications
              </NavLink>
            </li>
            {profile?.role === 'admin' ? (
              <li>
                <NavLink
                  to="/admin"
                  className={({ isActive }) =>
                    [
                      'inline-flex items-center gap-2 rounded-full border-2 px-4 py-1.5 text-[15px] font-semibold no-underline transition-colors',
                      isActive ? 'border-tomato bg-tomato-soft text-tomato' : 'border-transparent text-ink-muted hover:border-line hover:bg-cream hover:text-ink',
                    ].join(' ')
                  }
                >
                  Admin
                </NavLink>
              </li>
            ) : null}
          </ul>
        </nav>
      </header>

      {!hideSignInBanner ? <GuestSignInBanner /> : null}

      <main id="main" className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-28 sm:px-6 sm:py-8 sm:pb-10">
        {noticeBanner ? (
          <div
            className="mb-5 flex items-center justify-between gap-3 rounded-[8px] border-2 border-success/40 bg-success-soft px-4 py-3 text-[14px] font-medium text-ink"
            role="status"
          >
            <span>{noticeBanner}</span>
            <button
              type="button"
              onClick={() => setNoticeBanner(null)}
              className="shrink-0 rounded px-2 py-1 text-[13px] font-semibold text-ink-muted hover:text-ink"
              aria-label="Dismiss message"
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {profile?.is_blocked && location.pathname !== '/delete-account' ? (
          <div className="mx-auto max-w-2xl rounded-[8px] border-2 border-danger/50 bg-danger-soft px-6 py-12 text-center" role="alert">
            <p className="font-heading text-[28px] font-extrabold text-danger">Account blocked</p>
            <p className="mt-2 text-[15px] leading-relaxed text-ink">
              Your account cannot share coupons, unlock coupons or earn coins. You may sign out and contact the admin.
            </p>
          </div>
        ) : (
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        )}
      </main>

      <footer className="relative z-10 border-t-2 border-line bg-paper px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] text-[13px] text-ink-muted sm:pb-6">
        <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <p>
            <span className="font-semibold text-ink">{SITE.name}</span> — not affiliated with any brand.
            Coupons are shared by people and are not guaranteed.
          </p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-1">
            <NavLink to="/how-it-works" className="text-ink-muted hover:text-ink">How it works</NavLink>
            <NavLink to="/faq" className="text-ink-muted hover:text-ink">FAQ</NavLink>
            <NavLink to="/privacy" className="text-ink-muted hover:text-ink">Privacy</NavLink>
            <NavLink to="/terms" className="text-ink-muted hover:text-ink">Terms</NavLink>
            <NavLink to="/contact" className="text-ink-muted hover:text-ink">Contact</NavLink>
            <NavLink to="/delete-account" className="text-ink-muted hover:text-ink">Delete account</NavLink>
            {!user && configured && !loading ? (
              <Button type="button" variant="ghost" onClick={handleSignIn} className="min-h-0 px-0 py-0 text-[13px] font-normal text-ink-muted underline hover:bg-transparent hover:text-ink">Sign in</Button>
            ) : null}
          </nav>
        </div>
      </footer>

      {/* Mobile bottom nav — frosted floating dock feel */}
      <nav
        className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t-2 border-line/80 bg-paper/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_28px_-14px_rgba(42,27,20,0.22)] backdrop-blur-md sm:hidden"
        aria-label="Main"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-4 px-1 pt-1">
          {navItems.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  [
                    'flex min-h-[58px] flex-col items-center justify-center gap-0.5 rounded-[14px] px-1 py-1.5 text-[11px] font-semibold no-underline transition-transform active:scale-95',
                    isActive ? 'text-tomato' : 'text-ink-muted',
                  ].join(' ')
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={[
                        'inline-flex h-8 w-12 items-center justify-center rounded-full transition-all duration-200',
                        isActive ? 'bg-tomato-soft scale-105' : '',
                      ].join(' ')}
                    >
                      <item.icon />
                    </span>
                    <span className="text-center leading-tight">{item.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function TicketIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 9a3 3 0 1 0 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 1 0 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
      <path d="M9 5v2" /><path d="M9 11v2" /><path d="M9 17v2" />
    </svg>
  );
}
function ShareIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5v14" /><path d="M5 12h14" />
      <rect x="3" y="3" width="18" height="18" rx="4" />
    </svg>
  );
}
function FolderIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
  );
}
function WalletIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
    </svg>
  );
}
function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 7 3 7H3s3 0 3-7" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
