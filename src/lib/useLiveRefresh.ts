import { useEffect, useRef } from 'react';

/**
 * Triggers a silent refresh whenever the tab becomes visible, the window
 * regains focus, the browser reconnects, or periodically while visible.
 */
export function useLiveRefresh(
  callback: () => void,
  enabled: boolean,
  intervalMs = 30_000,
) {
  const cbRef = useRef(callback);
  const lastRunRef = useRef(0);

  useEffect(() => {
    cbRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return;

    const trigger = (minGapMs = 1500) => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const now = Date.now();
      if (now - lastRunRef.current < minGapMs) return;
      lastRunRef.current = now;
      cbRef.current();
    };

    const onFocusOrVisibility = () => trigger(1500);
    const onOnline = () => trigger(0);

    window.addEventListener('focus', onFocusOrVisibility);
    document.addEventListener('visibilitychange', onFocusOrVisibility);
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => trigger(intervalMs - 1000), intervalMs);

    return () => {
      window.removeEventListener('focus', onFocusOrVisibility);
      document.removeEventListener('visibilitychange', onFocusOrVisibility);
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    };
  }, [enabled, intervalMs]);
}
