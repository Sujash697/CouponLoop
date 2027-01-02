import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { AuthProvider } from './features/auth/AuthProvider';
import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const UPDATE_CHECK_DEBOUNCE_MS = 30 * 1000;
const CHUNK_RELOAD_KEY = 'couponloop:chunk-reload-at';

if (typeof window !== 'undefined') {
  // Recover once if an open tab tries to load a hashed chunk removed by a new deploy.
  window.addEventListener('vite:preloadError', (event) => {
    if (!navigator.onLine) return;
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? '0');
    if (Date.now() - lastReload < 10_000) return;
    event.preventDefault();
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
    window.location.reload();
  });

  if ('caches' in window) {
    // Delete legacy Workbox precaches from before couponloop-v2 (which could hold stale HTML/CSS).
    void caches.keys().then((keys) => {
      keys.forEach((key) => {
        if (key.startsWith('workbox-precache-')) {
          void caches.delete(key);
        }
      });
    }).catch(() => {
      // Ignore storage access errors.
    });
  }

  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;

    // Reload once when a new service worker takes control from an older one.
    // Skipped on first install (hadController === false) so new visitors don't flash-reload.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });
  }
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void updateSW(true);
  },
  onOfflineReady() {
    window.dispatchEvent(new CustomEvent('couponloop:offline-ready'));
  },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;

    // If an older waiting worker is left over from a previous session, activate it now.
    if (registration.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }

    let lastCheck = 0;
    const checkForUpdate = () => {
      if (!navigator.onLine) return;
      const now = Date.now();
      if (now - lastCheck < UPDATE_CHECK_DEBOUNCE_MS) return;
      lastCheck = now;
      void registration.update().catch(() => {
        // Ignore transient network errors during background update checks.
      });
    };

    checkForUpdate();
    window.addEventListener('online', checkForUpdate);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkForUpdate();
    });
    window.setInterval(checkForUpdate, UPDATE_CHECK_INTERVAL_MS);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
);
