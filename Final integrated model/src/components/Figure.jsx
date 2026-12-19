import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { IMAGE_COLOUR, IMAGE_FADE_IN_ENABLED, IMAGE_TINT_OPACITY } from '../config';

/**
 * Reusable editorial monochrome figure container:
 * - Corner "+" crosshairs anchored to the image box ONLY (never overlap caption)
 * - 1px hairline border + hatched placeholder while loading
 * - Lazy-loaded image with explicit width/height (zero CLS)
 * - Strict greyscale filter (brightness 0.9, contrast 1.2) + hover scale 1.03
 * - Single-line 10px mono caption (white-space: nowrap)
 */
export function Figure({
  src,
  alt,
  width,
  height,
  figNumber,
  subject,
  source = '',
  aspectClass = 'aspect-square',
  crosshairs = true,
  className = '',
  imgClassName = '',
}) {
  const [activeSrc, setActiveSrc] = useState(src);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const prefersReduced = useReducedMotion();
  const animateFade = IMAGE_FADE_IN_ENABLED && !prefersReduced;

  useEffect(() => {
    setActiveSrc(src);
    setLoaded(false);
    setFailed(false);
  }, [src]);

  const handleError = () => {
    if (activeSrc && activeSrc.endsWith('.webp')) {
      setActiveSrc(activeSrc.replace(/\.webp$/, '.jpg'));
      return;
    }
    if (activeSrc && activeSrc.endsWith('.jpg')) {
      setActiveSrc(activeSrc.replace(/\.jpg$/, '.png'));
      return;
    }
    setFailed(true);
  };

  const caption = [figNumber, subject, source].filter(Boolean).join(' / ');

  return (
    <motion.figure
      initial={animateFade ? { opacity: 0 } : false}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: animateFade ? 0.7 : 0, ease: [0.16, 1, 0.3, 1] }}
      className={`m-0 ${className}`}
    >
      {/* Crosshairs wrap ONLY the image frame so they never touch the caption */}
      <div className="relative w-full">
        {crosshairs ? (
          <>
            <span aria-hidden="true" className="crosshair-mark -left-[5px] -top-[5px]" />
            <span aria-hidden="true" className="crosshair-mark -right-[5px] -top-[5px]" />
            <span aria-hidden="true" className="crosshair-mark -bottom-[5px] -left-[5px]" />
            <span aria-hidden="true" className="crosshair-mark -bottom-[5px] -right-[5px]" />
          </>
        ) : null}

        <div
          data-cursor="view"
          className={`relative w-full overflow-hidden border border-line bg-bg ${aspectClass}`}
        >
          {!loaded && !failed ? (
            <div
              aria-hidden="true"
              className="hatch-pattern absolute inset-0"
            />
          ) : null}

          {!failed ? (
            <>
              <img
                src={activeSrc}
                alt={alt}
                width={width}
                height={height}
                loading="lazy"
                decoding="async"
                onLoad={() => setLoaded(true)}
                onError={handleError}
                className={`figure-img h-full w-full object-cover transition-opacity duration-500 ${
                  loaded ? 'opacity-100' : 'opacity-0'
                } ${imgClassName}`}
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
            </>
          ) : (
            <div className="hatch-pattern flex h-full w-full items-center justify-center p-2 font-mono text-[9px] uppercase tracking-[0.1em] text-fg-subtle">
              IMG UNAVAILABLE
            </div>
          )}
        </div>
      </div>

      {caption ? (
        <figcaption className="mt-2 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.08em] text-fg-muted">
          {caption}
        </figcaption>
      ) : null}
    </motion.figure>
  );
}
