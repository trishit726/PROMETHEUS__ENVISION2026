import { Children } from 'react';
import { motion } from 'framer-motion';
import { ESSENTIAL_LABEL_CONTRAST } from '../config';
import { MOTION } from '../styles/tokens';

/**
 * Numbered editorial section with:
 * - Animated left-to-right top hairline rule (800ms, cubic-bezier(0.16, 1, 0.3, 1))
 * - Title mask slide-up reveal (650ms)
 * - Children fade up 24px with 60ms stagger, once only.
 */
export function Section({
  id,
  number = '01',
  title,
  kicker,
  meta,
  children,
  className = '',
}) {
  const items = Children.toArray(children);

  return (
    <section
      id={id}
      className={`relative w-full scroll-mt-nav pt-16 pb-8 ${className}`}
    >
      {/* Animated thin hairline top rule (crosshairs outside overflow-hidden) */}
      <div className="relative mb-[18px] h-px w-full">
        <div className="h-full w-full overflow-hidden bg-line">
          <motion.div
            className="h-full w-full origin-left bg-fg"
            initial={{ scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: MOTION.lineDuration, ease: MOTION.easeOut }}
          />
        </div>
        <span
          aria-hidden="true"
          className="crosshair-mark -left-[4px] -top-[4px]"
        />
        <span
          aria-hidden="true"
          className="crosshair-mark -right-[4px] -top-[4px]"
        />
      </div>

      {/* Section Header */}
      <div className="mb-12 grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
        <div className="md:col-span-2">
          <p className="font-mono text-label uppercase tracking-[0.08em] text-fg-muted tabular">
            {number}
            {kicker ? ` / ${kicker}` : ''}
          </p>
        </div>

        <div className="overflow-hidden md:col-span-7">
          <motion.h2
            className="font-display text-display-sm font-normal tracking-[-0.03em] text-fg"
            initial={{ y: '100%', opacity: 0 }}
            whileInView={{ y: '0%', opacity: 1 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: MOTION.revealDuration, ease: MOTION.easeOut }}
          >
            {title}
          </motion.h2>
        </div>

        {meta ? (
          <div className="md:col-span-3 md:text-right">
            <div
              className={`font-mono text-label uppercase tracking-[0.08em] ${
                ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'
              }`}
            >
              {meta}
            </div>
          </div>
        ) : null}
      </div>

      {/* Staggered 24px fade-up reveal for section content panels (skip transform wrapper on sticky bars) */}
      {items.map((child, idx) => {
        const isSticky =
          typeof child?.props?.className === 'string' &&
          child.props.className.includes('sticky');
        if (isSticky) return child;
        return (
          <motion.div
            key={idx}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.08 }}
            transition={{
              duration: 0.65,
              delay: idx * 0.06,
              ease: MOTION.easeOut,
            }}
          >
            {child}
          </motion.div>
        );
      })}
    </section>
  );
}
