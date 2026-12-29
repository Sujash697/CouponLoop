import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Season = 'winter' | 'spring' | 'summer' | 'monsoon' | 'autumn';
type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

interface AtmosphereState {
  season: Season;
  timeOfDay: TimeOfDay;
}

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  rot: number;
  variant: number;
}

const SOUTHERN_PREFIXES = [
  'Australia/',
  'Antarctica/',
  'Pacific/Auckland',
  'Pacific/Fiji',
  'America/Argentina/',
  'America/Sao_Paulo',
  'America/Santiago',
  'America/Montevideo',
  'America/Asuncion',
  'Africa/Johannesburg',
  'Africa/Maputo',
  'Africa/Windhoek',
];

const SOUTH_ASIA_ZONES = new Set([
  'Asia/Kolkata',
  'Asia/Calcutta',
  'Asia/Dhaka',
  'Asia/Karachi',
  'Asia/Colombo',
  'Asia/Kathmandu',
  'Asia/Thimphu',
  'Asia/Yangon',
  'Asia/Bangkok',
]);

function detectAtmosphere(date: Date): AtmosphereState {
  const month = date.getMonth();
  const hour = date.getHours();
  let timeZone = '';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    timeZone = '';
  }

  const isSouthern = SOUTHERN_PREFIXES.some((prefix) => timeZone.startsWith(prefix));
  const isSouthAsia = SOUTH_ASIA_ZONES.has(timeZone);

  let season: Season;
  if (isSouthAsia) {
    if (month >= 5 && month <= 8) season = 'monsoon';
    else if (month === 9 || month === 10) season = 'autumn';
    else if (month === 11 || month <= 1) season = 'winter';
    else if (month >= 2 && month <= 3) season = 'spring';
    else season = 'summer';
  } else if (isSouthern) {
    if (month >= 5 && month <= 7) season = 'winter';
    else if (month >= 8 && month <= 10) season = 'spring';
    else if (month === 11 || month <= 1) season = 'summer';
    else season = 'autumn';
  } else {
    if (month === 11 || month <= 1) season = 'winter';
    else if (month >= 2 && month <= 4) season = 'spring';
    else if (month >= 5 && month <= 7) season = 'summer';
    else season = 'autumn';
  }

  let timeOfDay: TimeOfDay;
  if (hour >= 5 && hour <= 6) timeOfDay = 'dawn';
  else if (hour >= 7 && hour <= 16) timeOfDay = 'day';
  else if (hour >= 17 && hour <= 18) timeOfDay = 'dusk';
  else timeOfDay = 'night';

  return { season, timeOfDay };
}

interface ParticleSpec {
  id: number;
  left: string;
  size: number;
  delay: string;
  duration: string;
  drift: string;
  opacity: number;
  variant: number;
}

const PARTICLES: readonly ParticleSpec[] = Array.from({ length: 30 }, (_, i) => {
  const seed = (i * 37 + 13) % 100;
  const sizeBase = 7 + ((i * 5) % 10);
  return {
    id: i,
    left: `${(seed * 0.96 + 2).toFixed(1)}%`,
    size: sizeBase,
    delay: `${-((i * 1.6) % 14).toFixed(2)}s`,
    duration: `${(10 + ((i * 3) % 10)).toFixed(1)}s`,
    drift: `${(((i % 2 === 0 ? 1 : -1) * (18 + ((i * 11) % 36)))).toFixed(0)}px`,
    opacity: Number((0.32 + ((i * 7) % 38) / 100).toFixed(2)),
    variant: i % 3,
  };
});

const STARS = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: `${((i * 29 + 7) % 94) + 3}%`,
  top: `${((i * 17 + 4) % 42) + 2}%`,
  size: 2.5 + (i % 3) * 1.4,
  delay: `${((i * 0.7) % 4).toFixed(1)}s`,
  duration: `${(2.4 + (i % 4) * 0.65).toFixed(1)}s`,
}));

export function SeasonalAtmosphere() {
  const [atmosphere, setAtmosphere] = useState<AtmosphereState>(() => detectAtmosphere(new Date()));
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false,
  );
  const [bursts, setBursts] = useState<BurstParticle[]>([]);
  const particlesLayerRef = useRef<HTMLDivElement>(null);
  const burstIdRef = useRef(0);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const refresh = () => setAtmosphere(detectAtmosphere(new Date()));
    const timer = window.setInterval(refresh, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Gentle cursor wind/parallax without causing React re-renders.
    const handlePointerMove = (event: PointerEvent) => {
      if (reduceMotion.matches || event.pointerType === 'touch') return;
      const layer = particlesLayerRef.current;
      if (!layer) return;
      const nx = (event.clientX / window.innerWidth - 0.5) * 28;
      const ny = (event.clientY / window.innerHeight - 0.5) * 14;
      layer.style.setProperty('--wind-x', `${nx.toFixed(1)}px`);
      layer.style.setProperty('--wind-y', `${ny.toFixed(1)}px`);
    };

    // Interactive click/tap burst of seasonal particles (never blocks clicks).
    const handlePointerDown = (event: PointerEvent) => {
      if (reduceMotion.matches) return;
      const mobileNow = window.matchMedia('(max-width: 639px)').matches;
      const count = mobileNow ? 5 : 7;
      const next: BurstParticle[] = [];
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const distance = (mobileNow ? 22 : 28) + Math.random() * (mobileNow ? 28 : 44);
        next.push({
          id: ++burstIdRef.current,
          x: event.clientX,
          y: event.clientY,
          dx: Math.cos(angle) * distance,
          dy: Math.sin(angle) * distance - 10,
          size: (mobileNow ? 5 : 6) + Math.random() * 6,
          rot: Math.round(Math.random() * 360),
          variant: i % 3,
        });
      }
      const createdIds = new Set(next.map((item) => item.id));
      setBursts((current) => [...current.slice(mobileNow ? -14 : -28), ...next]);
      window.setTimeout(() => {
        setBursts((current) => current.filter((item) => !createdIds.has(item.id)));
      }, 760);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);

  const { season, timeOfDay } = atmosphere;
  const showStars = timeOfDay === 'night';
  const moodClass = useMemo(() => `season-mood-${timeOfDay}`, [timeOfDay]);

  const visibleStars = isMobile ? STARS.slice(0, 10) : STARS;
  const visibleParticles = isMobile ? PARTICLES.slice(0, 14) : PARTICLES;

  return (
    <div
      className={['seasonal-atmosphere', `season-${season}`, moodClass].join(' ')}
      aria-hidden="true"
    >
      <div className="seasonal-tint" />

      {showStars ? (
        <div className="seasonal-stars">
          {visibleStars.map((star) => (
            <span
              key={star.id}
              className="seasonal-star"
              style={{
                left: star.left,
                top: star.top,
                width: `${star.size}px`,
                height: `${star.size}px`,
                animationDelay: star.delay,
                animationDuration: star.duration,
              }}
            />
          ))}
        </div>
      ) : null}

      <div ref={particlesLayerRef} className="seasonal-particles">
        {visibleParticles.map((p) => (
          <span
            key={p.id}
            className={`seasonal-particle variant-${p.variant}`}
            style={{
              left: p.left,
              width: season === 'monsoon' ? '2px' : `${p.size}px`,
              height: season === 'monsoon' ? `${p.size * 2}px` : `${p.size}px`,
              animationDelay: p.delay,
              animationDuration: season === 'monsoon' ? `${(1.0 + (p.id % 5) * 0.16).toFixed(2)}s` : p.duration,
              opacity: p.opacity,
              ['--drift' as string]: p.drift,
            }}
          />
        ))}
      </div>

      {bursts.length > 0 && typeof document !== 'undefined'
        ? createPortal(
            <div className={['seasonal-bursts', `season-${season}`].join(' ')} aria-hidden="true">
              {bursts.map((b) => (
                <span
                  key={b.id}
                  className={`seasonal-burst variant-${b.variant}`}
                  style={{
                    left: `${b.x}px`,
                    top: `${b.y}px`,
                    width: `${b.size}px`,
                    height: `${b.size}px`,
                    ['--dx' as string]: `${b.dx.toFixed(1)}px`,
                    ['--dy' as string]: `${b.dy.toFixed(1)}px`,
                    ['--rot' as string]: `${b.rot}deg`,
                  }}
                />
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
