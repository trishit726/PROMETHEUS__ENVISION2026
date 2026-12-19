import { useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { CURSOR_VIEW_STATE } from '../config';

/**
 * Monochrome difference-mode custom cursor:
 * - Preserves the inner small white square dot
 * - Adds a trailing 28px outline square (spring stiffness 180, damping 22)
 * - Context states:
 *     default   -> 10px white square + 28px outline square
 *     link/btn  -> 56px outline square with 9px mono "OPEN"
 *     satellite -> 56px outline square with 9px mono "ROTATE"
 *     image     -> 56px outline square with 9px mono "VIEW"
 *     chart     -> thin crosshair reticle
 *     native    -> hides custom cursor over inputs / Plotly zoom / [data-native-cursor]
 * - Disabled on touch devices and under prefers-reduced-motion.
 */
export function CustomCursor() {
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState('default'); // default | open | rotate | chart | native

  const rawX = useMotionValue(-100);
  const rawY = useMotionValue(-100);

  // Inner sharp square dot
  const dotX = useSpring(rawX, { stiffness: 700, damping: 45, mass: 0.4 });
  const dotY = useSpring(rawY, { stiffness: 700, damping: 45, mass: 0.4 });

  // Outer trailing outline square
  const ringX = useSpring(rawX, { stiffness: 180, damping: 22, mass: 0.55 });
  const ringY = useSpring(rawY, { stiffness: 180, damping: 22, mass: 0.55 });

  useEffect(() => {
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || prefersReduced) return undefined;

    setEnabled(true);
    document.documentElement.classList.add('has-custom-cursor');

    const handleMove = (event) => {
      rawX.set(event.clientX);
      rawY.set(event.clientY);
      setVisible(true);

      const target = event.target;
      if (!target || !target.closest) {
        setMode('default');
        return;
      }

      if (
        target.closest(
          'input, textarea, select, [data-native-cursor], .plotly .draglayer, .plotly .modebar'
        )
      ) {
        setMode('native');
        return;
      }

      if (target.closest('#hero-3d-slot')) {
        setMode('rotate');
        return;
      }

      if (target.closest('a, button, [role="button"]')) {
        setMode('open');
        return;
      }

      if (CURSOR_VIEW_STATE && target.closest('[data-cursor="view"]')) {
        setMode('view');
        return;
      }

      if (target.closest('.js-plotly-plot')) {
        setMode('chart');
        return;
      }

      setMode('default');
    };

    const handleLeave = () => setVisible(false);
    const handleEnter = () => setVisible(true);

    window.addEventListener('mousemove', handleMove, { passive: true });
    document.addEventListener('mouseleave', handleLeave);
    document.addEventListener('mouseenter', handleEnter);

    return () => {
      document.documentElement.classList.remove('has-custom-cursor');
      window.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseleave', handleLeave);
      document.removeEventListener('mouseenter', handleEnter);
    };
  }, [rawX, rawY]);

  if (!enabled) return null;

  const hidden = !visible || mode === 'native';
  const showLabel = mode === 'open' || mode === 'rotate' || mode === 'view';
  const labelText = mode === 'rotate' ? 'ROTATE' : mode === 'view' ? 'VIEW' : 'OPEN';
  const outlineSize = showLabel ? 56 : mode === 'chart' ? 24 : 28;

  return (
    <>
      {/* Trailing outline square / crosshair */}
      <motion.div
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 z-[100] flex items-center justify-center ${
          mode === 'chart' ? '' : 'border border-white'
        }`}
        style={{
          x: ringX,
          y: ringY,
          translateX: '-50%',
          translateY: '-50%',
          mixBlendMode: 'difference',
          opacity: hidden ? 0 : 1,
        }}
        animate={{
          width: outlineSize,
          height: outlineSize,
        }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
      >
        {showLabel ? (
          <span className="font-mono text-[9px] font-medium uppercase tracking-[0.12em] text-white">
            {labelText}
          </span>
        ) : mode === 'chart' ? (
          <>
            <span className="absolute h-px w-full bg-white" />
            <span className="absolute h-full w-px bg-white" />
          </>
        ) : null}
      </motion.div>

      {/* Inner small white square dot */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[101] bg-white"
        style={{
          x: dotX,
          y: dotY,
          translateX: '-50%',
          translateY: '-50%',
          mixBlendMode: 'difference',
          opacity: hidden || showLabel || mode === 'chart' ? 0 : 1,
        }}
        animate={{
          width: 8,
          height: 8,
        }}
        transition={{ duration: 0.12, ease: 'easeOut' }}
      />
    </>
  );
}
