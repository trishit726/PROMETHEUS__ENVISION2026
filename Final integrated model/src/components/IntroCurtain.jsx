import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

const SESSION_KEY = 'sat07-intro-seen';
const EASE = [0.16, 1, 0.3, 1];

/**
 * Short monochrome intro curtain (max ~1.2s):
 * "INITIALISING SAT-07 0% -> 100%" followed by a horizontal split reveal.
 * Runs once per browser session and skips automatically for reduced motion.
 */
export function IntroCurtain() {
  const [stage, setStage] = useState(() => {
    if (typeof window === 'undefined') return 'done';
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return 'done';
    if (window.sessionStorage.getItem(SESSION_KEY) === '1') return 'done';
    return 'counting'; // counting | splitting | done
  });
  const [pct, setPct] = useState(0);

  useEffect(() => {
    if (stage !== 'counting') return undefined;

    window.sessionStorage.setItem(SESSION_KEY, '1');
    const duration = 620;
    const start = performance.now();
    let raf = 0;
    let splitTimer = 0;

    function tick(now) {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setPct(Math.round(eased * 100));
      if (p < 1) {
        raf = window.requestAnimationFrame(tick);
      } else {
        setStage('splitting');
        splitTimer = window.setTimeout(() => setStage('done'), 560);
      }
    }

    raf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(splitTimer);
    };
  }, [stage]);

  if (stage === 'done') return null;

  const splitting = stage === 'splitting';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[120] overflow-hidden"
    >
      {/* Top split panel */}
      <motion.div
        initial={{ y: '0%' }}
        animate={{ y: splitting ? '-100%' : '0%' }}
        transition={{ duration: 0.55, ease: EASE }}
        className="absolute inset-x-0 top-0 h-1/2 border-b border-rule bg-black"
      />
      {/* Bottom split panel */}
      <motion.div
        initial={{ y: '0%' }}
        animate={{ y: splitting ? '100%' : '0%' }}
        transition={{ duration: 0.55, ease: EASE }}
        className="absolute inset-x-0 bottom-0 h-1/2 border-t border-rule bg-black"
      />
      {/* Center mono readout */}
      <motion.div
        initial={{ opacity: 1 }}
        animate={{ opacity: splitting ? 0 : 1 }}
        transition={{ duration: 0.2 }}
        className="absolute inset-0 flex items-center justify-center px-6"
      >
        <div className="flex items-center gap-4 font-mono text-label uppercase tracking-[0.14em] text-white tabular">
          <span>INITIALISING SAT-07</span>
          <span className="h-px w-10 bg-ash" />
          <span className="w-10 text-right">{String(pct).padStart(3, '0')}%</span>
        </div>
      </motion.div>
    </div>
  );
}
