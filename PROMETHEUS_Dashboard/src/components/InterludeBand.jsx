import { useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { IMAGE_COLOUR, IMAGE_FADE_IN_ENABLED, IMAGE_TINT_OPACITY, INTERLUDE_ENHANCED_VEIL } from '../config';

/**
 * Full-width editorial interlude band (~50vh) between Overview and Telemetry.
 * Subtle monochrome solar array image with max 40px scroll parallax and
 * large Instrument Serif statement.
 */
export function InterludeBand() {
  const ref = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const prefersReduced = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });

  // Subtle vertical parallax constrained strictly to [-15px, +15px] (30px total)
  const y = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [-15, 15]);

  return (
    <section
      ref={ref}
      data-cursor="view"
      aria-label="Orbital telemetry statement"
      className="relative my-8 w-full overflow-hidden border-y border-line bg-black"
    >
      <div className="relative flex min-h-[54vh] w-full flex-col justify-between md:min-h-[60vh]">
        {!loaded ? (
          <div aria-hidden="true" className="hatch-pattern absolute inset-0" />
        ) : null}

        {/* Parallax monochrome solar array photograph with one-time 700ms viewport fade-in */}
        <motion.div
          style={{ y }}
          initial={IMAGE_FADE_IN_ENABLED && !prefersReduced ? { opacity: 0 } : false}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{
            duration: IMAGE_FADE_IN_ENABLED && !prefersReduced ? 0.7 : 0,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="pointer-events-none absolute -inset-y-6 inset-x-0"
        >
          <img
            src="/images/interlude-solar-array.webp"
            alt="Close-up of spacecraft solar array structure"
            width={1600}
            height={900}
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            className={`figure-img h-full w-full object-cover transition-opacity duration-500 ${
              loaded ? (INTERLUDE_ENHANCED_VEIL ? 'opacity-60' : 'opacity-45') : 'opacity-0'
            }`}
          />
          {IMAGE_COLOUR && loaded ? (
            <div
              aria-hidden="true"
              className="figure-tint pointer-events-none absolute inset-0"
              style={{
                backgroundColor: 'var(--image-tint)',
                mixBlendMode: 'color',
                ...(IMAGE_TINT_OPACITY !== 0.18 ? { '--image-tint-opacity': IMAGE_TINT_OPACITY } : {}),
              }}
            />
          ) : null}
        </motion.div>

        {/* Left-to-right monochrome gradient veil: dark behind left headline, lighter on right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: INTERLUDE_ENHANCED_VEIL
              ? 'linear-gradient(to right, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.45) 48%, rgba(0,0,0,0.12) 100%)'
              : 'rgba(0,0,0,0.45)',
          }}
        />

        {/* Top hairline label */}
        <div className="relative z-10 mx-auto flex w-full max-w-shell items-center justify-between px-4 py-4 font-mono text-micro uppercase tracking-[0.12em] text-silver md:px-6">
          <span>FIG 01 / SOLAR ARRAY TRUSS</span>
          <span>LEO TELEMETRY ARCHIVE</span>
        </div>

        {/* Center-left editorial serif statement */}
        <div className="relative z-10 mx-auto my-auto w-full max-w-shell px-4 py-8 md:px-6">
          <p className="max-w-5xl font-display text-[clamp(36px,5.6vw,84px)] font-normal leading-[0.95] tracking-[-0.03em] text-white">
            Fault detection begins{' '}
            <span className="italic">before the fault.</span>
          </p>
        </div>

        {/* Bottom credit bar */}
        <div className="relative z-10 mx-auto flex w-full max-w-shell items-center justify-between border-t border-rule px-4 py-3 font-mono text-[9px] uppercase tracking-[0.12em] text-silver md:px-6">
          <span>SUBSYSTEM / POWER &amp; ATTITUDE</span>
          <span>SOURCE / PROJECT ARCHIVE (MONOCHROME)</span>
        </div>
      </div>
    </section>
  );
}
