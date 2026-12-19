import { useMemo } from 'react';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lightweight deterministic starfield SVG overlay.
 * Renders crisp 1px and 1.5px white dots with subtle, desynchronised CSS twinkle
 * on a small subset; zero external assets and zero re-render jitter.
 */
export function Starfield({
  count = 120,
  twinkleCount = 10,
  seed = 107,
  className = '',
}) {
  const stars = useMemo(() => {
    const rand = mulberry32(seed);
    const list = [];
    for (let i = 0; i < count; i++) {
      const x = +(rand() * 100).toFixed(2);
      // Concentrate stars in upper sky (1% to 56%)
      const y = +(1 + Math.pow(rand(), 1.15) * 55).toFixed(2);
      const size = rand() > 0.65 ? 1.5 : 1;
      const opacity = +(0.2 + rand() * 0.4).toFixed(2);
      const twinkle = i < twinkleCount;
      const duration = +(4 + rand() * 3).toFixed(2);
      const delay = +(-rand() * 6).toFixed(2);
      list.push({ id: i, x, y, size, opacity, twinkle, duration, delay });
    }
    return list;
  }, [count, twinkleCount, seed]);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {stars.map((s) => (
        <span
          key={s.id}
          className={s.twinkle ? 'star-twinkle absolute rounded-none bg-white' : 'absolute rounded-none bg-white'}
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: `${s.size}px`,
            height: `${s.size}px`,
            opacity: s.opacity,
            ...(s.twinkle
              ? {
                  animationDuration: `${s.duration}s`,
                  animationDelay: `${s.delay}s`,
                }
              : {}),
          }}
        />
      ))}
    </div>
  );
}
