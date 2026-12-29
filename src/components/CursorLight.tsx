import { useEffect, useRef } from 'react';

/**
 * Stitch-style dot light:
 * - Base #D8C7AE dots show on desktop and phones.
 * - Mouse: #D98E04 dots near the cursor light up and stay on until mouse leaves window.
 * - Touch: #D98E04 dots light up around the finger while touching/dragging and turn off on lift.
 * Off completely when the user prefers reduced motion (CSS + JS guards).
 */
export function CursorLight() {
  const lightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const light = lightRef.current;
    if (!light) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const setPosition = (x: number, y: number) => {
      light.style.setProperty('--x', `${x}px`);
      light.style.setProperty('--y', `${y}px`);
    };

    const hideLight = () => {
      light.style.setProperty('--x', '-999px');
      light.style.setProperty('--y', '-999px');
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (reduceMotion.matches || event.pointerType === 'touch') return;
      setPosition(event.clientX, event.clientY);
    };

    const handleTouch = (event: TouchEvent) => {
      if (reduceMotion.matches) return;
      const touch = event.touches[0];
      if (!touch) {
        hideLight();
        return;
      }
      setPosition(touch.clientX, touch.clientY);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', hideLight);

    window.addEventListener('touchstart', handleTouch, { passive: true });
    window.addEventListener('touchmove', handleTouch, { passive: true });
    window.addEventListener('touchend', hideLight, { passive: true });
    window.addEventListener('touchcancel', hideLight, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', hideLight);

      window.removeEventListener('touchstart', handleTouch);
      window.removeEventListener('touchmove', handleTouch);
      window.removeEventListener('touchend', hideLight);
      window.removeEventListener('touchcancel', hideLight);
    };
  }, []);

  return <div ref={lightRef} className="cursor-light" aria-hidden="true" />;
}
