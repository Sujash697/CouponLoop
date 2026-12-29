import { useEffect, useRef } from 'react';

/**
 * Stitch-style cursor dot light: lights up only the dots near the mouse.
 * --x and --y come from clientX / clientY and stay while the mouse rests.
 * Cleared only when the mouse leaves the window.
 * Off on touch screens and when reduced motion is preferred (CSS + JS guards).
 */
export function CursorLight() {
  const lightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const light = lightRef.current;
    if (!light) return;

    const media = window.matchMedia(
      '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
    );

    const handlePointerMove = (event: PointerEvent) => {
      if (!media.matches || event.pointerType === 'touch') return;
      light.style.setProperty('--x', `${event.clientX}px`);
      light.style.setProperty('--y', `${event.clientY}px`);
    };

    const handleLeaveWindow = () => {
      light.style.setProperty('--x', '-999px');
      light.style.setProperty('--y', '-999px');
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handleLeaveWindow);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handleLeaveWindow);
    };
  }, []);

  return <div ref={lightRef} className="cursor-light" aria-hidden="true" />;
}
