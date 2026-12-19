import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Button, Ticker } from '../components';
import { Magnetic } from '../components/Magnetic';
import { SatelliteSvgFallback } from '../components/SatelliteSvgFallback';
import { Starfield } from '../components/Starfield';
import { useUtcClock } from '../hooks/useUtcClock';
import { useLenisScroll } from '../hooks/LenisContext';
import {
  GLASS_PANELS,
  HERO_BG_IMAGE,
  HERO_GRID_GLOW_BOOST,
  HERO_LIMB_BOOST,
  HERO_STARS,
  IMAGE_COLOUR,
  IMAGES_ENABLED,
  SATELLITE_VERSION,
  TRANSPARENT_SATELLITE_FRAME,
  USE_SATELLITE_V2,
} from '../config';

const SatelliteCanvas = lazy(() => {
  if (SATELLITE_VERSION === 3) return import('../components/SatelliteCanvasV3');
  if (SATELLITE_VERSION === 2 || USE_SATELLITE_V2) return import('../components/SatelliteCanvasV2');
  return import('../components/SatelliteCanvas');
});

const HEADLINE_LINES = [
  { text: 'SIGNAL', italic: false },
  { text: 'IN THE', italic: true },
  { text: 'NOISE.', italic: false },
];

/**
 * 100vh monochrome hero on the 12-column hairline grid.
 * Reserves a framed right-hand viewport for the Step 8 3D satellite canvas.
 */
export function Hero({
  manifest,
  telemetry = [],
  scores = [],
  alerts = [],
  channels = [],
  theme = 'dark',
  loading = false,
  error = null,
}) {
  const utc = useUtcClock();
  const { scrollToSection } = useLenisScroll();
  const heroBoxRef = useRef(null);
  const glowRef = useRef(null);
  const [pointerEnabled, setPointerEnabled] = useState(false);

  const headShiftRaw = useMotionValue(0);
  const headShiftX = useSpring(headShiftRaw, { stiffness: 120, damping: 24, mass: 0.4 });

  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPointerEnabled(fine && !reduced);
  }, []);

  const handleHeroPointerMove = (e) => {
    if (!pointerEnabled || !heroBoxRef.current) return;
    const rect = heroBoxRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5; // -0.5..0.5
    headShiftRaw.set(nx * 12); // max +/-6px

    if (glowRef.current) {
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      const mask = `radial-gradient(300px circle at ${lx}px ${ly}px, #000000 0%, transparent 72%)`;
      glowRef.current.style.maskImage = mask;
      glowRef.current.style.webkitMaskImage = mask;
      glowRef.current.style.opacity = '1';
    }
  };

  const handleHeroPointerLeave = () => {
    headShiftRaw.set(0);
    if (glowRef.current) glowRef.current.style.opacity = '0';
  };

  const vehicle = manifest?.vehicle ?? '---';
  const orbit = manifest?.orbit ?? 0;
  const link = manifest?.link ?? '---';
  const altKm = manifest?.alt_km;
  const incDeg = manifest?.inc_deg;

  // Historical replay readouts use the selected model window.
  const latestTel = telemetry.length ? telemetry[telemetry.length - 1] : null;
  const latestScore = scores.length ? scores[scores.length - 1] : null;

  const tickerItems = latestTel
    ? [
        ...channels.map((ch) => {
          const val = latestTel[ch.key];
          const formatted =
            typeof val === 'number'
              ? Math.abs(val) < 1
                ? val.toFixed(4)
                : val.toFixed(2)
              : '---';
          return `${ch.key.toUpperCase()} ${formatted} ${ch.unit ?? ''}`.trim();
        }),
        `EVENT SCORE ${latestScore ? latestScore.anomaly_score.toFixed(2) : '---'}`,
        `MONITORED CHANNELS ${channels.length}`,
        `${vehicle} / EVENT MONITOR V1`,
        `MODE ${link}`,
      ]
    : manifest?.ticker ?? [];

  return (
    <section
      id="top"
      className="relative flex w-full flex-col bg-bg pt-nav"
    >
      {/* 100vh minus fixed nav height */}
      <div
        ref={heroBoxRef}
        onMouseMove={handleHeroPointerMove}
        onMouseLeave={handleHeroPointerLeave}
        className="relative mx-auto flex min-h-[calc(100vh-56px)] w-full max-w-shell flex-col overflow-hidden border-x border-line"
      >
        {/* Hero background imagery (controlled colour exception in dark theme when IMAGE_COLOUR is true) */}
        {IMAGES_ENABLED ? (
          !IMAGE_COLOUR ? (
            <img
              src="/images/hero-earth-limb.webp"
              alt=""
              aria-hidden="true"
              width={1600}
              height={900}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className={`hero-bg-mask pointer-events-none absolute inset-0 h-full w-full object-cover object-bottom ${
                theme === 'light'
                  ? `${HERO_LIMB_BOOST ? 'opacity-[0.13]' : 'opacity-[0.09]'} invert`
                  : HERO_LIMB_BOOST
                    ? 'opacity-[0.24]'
                    : 'opacity-[0.20]'
              }`}
              style={{ filter: 'grayscale(1) contrast(1.15) brightness(0.8)' }}
            />
          ) : theme === 'light' ? (
            <img
              src="/images/earth-night.webp"
              alt=""
              aria-hidden="true"
              width={1920}
              height={1080}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="hero-bg-mask hero-slow-scale pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_78%] opacity-[0.15] invert"
              style={{ filter: 'grayscale(1) contrast(1.15) brightness(0.85)' }}
            />
          ) : HERO_BG_IMAGE === 'limb' ? (
            <img
              src="/images/hero-earth-limb.webp"
              alt=""
              aria-hidden="true"
              width={1600}
              height={900}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className={`hero-bg-mask pointer-events-none absolute inset-0 h-full w-full object-cover object-bottom ${
                HERO_LIMB_BOOST ? 'opacity-[0.24]' : 'opacity-[0.20]'
              }`}
              style={{ filter: 'grayscale(1) contrast(1.15) brightness(0.8)' }}
            />
          ) : (
            <>
              <picture className="pointer-events-none absolute inset-0 h-full w-full">
                {HERO_BG_IMAGE === 'night-colour' ? (
                  <source
                    media="(max-width: 767px)"
                    srcSet="/images/earth-night-mobile.webp"
                  />
                ) : null}
                <img
                  src={
                    HERO_BG_IMAGE === 'night-colour'
                      ? '/images/earth-night.webp'
                      : '/images/hero-earth-night.webp'
                  }
                  alt=""
                  aria-hidden="true"
                  width={1920}
                  height={1080}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="hero-slow-scale h-full w-full object-cover object-[50%_70%] opacity-[0.75]"
                  style={
                    HERO_BG_IMAGE === 'night'
                      ? { filter: 'grayscale(1) contrast(1.12) brightness(0.88)' }
                      : undefined
                  }
                />
              </picture>

              {/* Minimal veils: top 8% fade and bottom 15% fade ending in #000000 (no left veil) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: [
                    'linear-gradient(to bottom, #000000 0%, rgba(0,0,0,0) 8%)',
                    'linear-gradient(to top, #000000 0%, rgba(0,0,0,0) 15%)',
                  ].join(', '),
                }}
              />
            </>
          )
        ) : null}

        {HERO_STARS && IMAGES_ENABLED && theme !== 'light' ? (
          <Starfield count={120} twinkleCount={10} seed={107} className="hero-stars-mask z-[1]" />
        ) : null}

        {IMAGES_ENABLED && IMAGE_COLOUR ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1.5 left-4 z-10 font-mono text-[10px] uppercase tracking-[0.08em] text-fg-muted sm:left-6"
          >
            FIG 00 / ORBITAL NIGHT PASS
          </div>
        ) : null}

        {/* Visible 12-column vertical hairline grid */}
        <div
          aria-hidden="true"
          className="hairline-grid-bg pointer-events-none absolute inset-0 z-[2] opacity-60"
        />

        {/* Soft radial brightening following cursor over grid lines (white 8%, 300px) */}
        {pointerEnabled ? (
          <div
            ref={glowRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300"
            style={{
              backgroundImage:
                theme === 'light'
                  ? 'linear-gradient(to right, rgba(0,0,0,0.08) 1px, transparent 1px)'
                  : `linear-gradient(to right, rgba(255,255,255,${HERO_GRID_GLOW_BOOST ? 0.12 : 0.08}) 1px, transparent 1px)`,
              backgroundSize: 'calc(100% / 12) 100%',
              backgroundPosition: 'left top',
            }}
          />
        ) : null}

        {/* Top Bar Row */}
        <div className="relative z-10 grid grid-cols-12 items-center border-b border-line px-4 py-3 md:px-6">
          <div className="col-span-12 flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-label uppercase tracking-[0.08em] text-fg-muted">
              PROMETHEUS EVENT MONITOR / V1.0
            </p>
            <p className="font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle tabular">
              {error
                ? `ADAPTER ERROR: ${error}`
                : loading
                  ? 'LOADING HISTORICAL REPLAY...'
                  : `HISTORICAL REPLAY / CH ${channels.length}`}
            </p>
          </div>
        </div>

        {/* Middle Hero Field: Massive Headline + Reserved 3D Viewport */}
        <div className="relative z-10 grid flex-1 grid-cols-1 gap-6 px-4 py-8 md:px-6 lg:grid-cols-12 lg:items-center lg:gap-4 lg:py-6">
          {/* Headline spanning majority of width */}
          <motion.div
            style={pointerEnabled ? { x: headShiftX } : undefined}
            className="lg:col-span-7"
          >
            <h1
              className="font-display text-hero font-normal text-fg"
              style={theme !== 'light' ? { textShadow: '0 0 24px rgba(0,0,0,0.55)' } : undefined}
            >
              {HEADLINE_LINES.map((line, index) => (
                <span key={line.text} className="block overflow-hidden">
                  <motion.span
                    className={`block ${line.italic ? 'italic' : ''}`}
                    initial={{ y: '108%' }}
                    animate={{ y: '0%' }}
                    transition={{
                      duration: 0.7,
                      delay: 0.08 * index,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  >
                    {line.text}
                  </motion.span>
                </span>
              ))}
            </h1>
          </motion.div>

          {/* Right-side 3D satellite viewport (crosshairs outside overflow-hidden) */}
          <div className="lg:col-span-5">
            <div className="relative">
              <span aria-hidden="true" className="crosshair-mark -left-[5px] -top-[5px]" />
              <span aria-hidden="true" className="crosshair-mark -right-[5px] -top-[5px]" />
              <span aria-hidden="true" className="crosshair-mark -bottom-[5px] -left-[5px]" />
              <span aria-hidden="true" className="crosshair-mark -bottom-[5px] -right-[5px]" />

              <div
                id="hero-3d-slot"
                aria-label="Interactive 3D spacecraft model"
                className={`relative flex aspect-square w-full flex-col justify-between overflow-hidden border border-line lg:aspect-[5/4] ${
                  SATELLITE_VERSION >= 2 && theme === 'light'
                    ? 'bg-paper'
                    : TRANSPARENT_SATELLITE_FRAME
                      ? 'bg-transparent'
                      : 'bg-black'
                }`}
              >
                {TRANSPARENT_SATELLITE_FRAME && theme !== 'light' ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle at center, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 60%)',
                    }}
                  />
                ) : null}
                <div
                  className={`pointer-events-none relative z-10 flex items-center justify-between border-b px-3.5 py-2 font-mono text-micro uppercase tracking-[0.1em] ${
                    SATELLITE_VERSION >= 2 && theme === 'light'
                      ? 'border-mist bg-paper text-ash'
                      : TRANSPARENT_SATELLITE_FRAME
                        ? 'border-rule bg-transparent text-silver'
                        : 'border-rule bg-black text-silver'
                  }`}
                >
                  <span>FIG 00 / ORBITAL BUS</span>
                  <span>{vehicle}</span>
                </div>

                <div
                  className={`relative flex-1 ${
                    SATELLITE_VERSION >= 2 && theme === 'light'
                      ? 'bg-paper'
                      : TRANSPARENT_SATELLITE_FRAME
                        ? 'bg-transparent'
                        : 'bg-black'
                  }`}
                >
                  <Suspense fallback={<SatelliteSvgFallback label="LOADING 3D BUS..." />}>
                    <SatelliteCanvas theme={theme} />
                  </Suspense>
                </div>

                <div
                  className={`pointer-events-none relative z-10 flex items-center justify-between border-t px-3.5 py-2 font-mono text-micro uppercase tracking-[0.1em] tabular ${
                    SATELLITE_VERSION >= 2 && theme === 'light'
                      ? 'border-mist bg-paper text-ash'
                      : TRANSPARENT_SATELLITE_FRAME
                        ? 'border-rule bg-transparent text-silver'
                        : 'border-rule bg-black text-silver'
                  }`}
                >
          <span>ESA MISSION 2</span>
          <span>REPLAY</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Metadata Row */}
        <div className="relative z-10 grid grid-cols-1 gap-6 border-t border-line px-4 py-6 md:px-6 lg:grid-cols-12 lg:items-end">
          {/* Bottom-left: short engineer description + 2 CTAs */}
          <div className="lg:col-span-7">
            <p
              className={`max-w-[52ch] font-sans text-base leading-relaxed text-fg-muted ${
                theme !== 'light'
                  ? 'bg-[radial-gradient(ellipse_at_left,rgba(0,0,0,0.35)_0%,rgba(0,0,0,0)_75%)]'
                  : ''
              }`}
            >
              <span className="text-fg">Multi-channel telemetry</span> monitoring for ESA Mission 2.
              Explore historical observations and review model flags for unusual behaviour.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Magnetic>
                <Button
                  variant="solid"
                  size="lg"
                  iconRight={ArrowDownRight}
                  onClick={() => scrollToSection('overview')}
                >
                  Open Dashboard
                </Button>
              </Magnetic>
              <Magnetic>
                <Button
                  variant="outline"
                  size="lg"
                  iconRight={ArrowUpRight}
                  onClick={() => scrollToSection('alerts')}
                >
                  View Alerts
                </Button>
              </Magnetic>
            </div>
          </div>

          {/* Bottom-right: compact mono readouts block */}
          <div className="lg:col-span-5">
            <dl
              className={
                GLASS_PANELS
                  ? 'glass grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2'
                  : 'grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4 lg:grid-cols-2'
              }
            >
              <div
                className={
                  GLASS_PANELS
                    ? 'border-b border-r glass-divider px-3.5 py-2.5 sm:border-b-0 lg:border-b'
                    : 'bg-surface px-3.5 py-2.5'
                }
              >
                <dt className="font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle">
                  MISSION
                </dt>
                <dd className="mt-1 font-mono text-label font-medium uppercase text-fg tabular">
                  {vehicle}
                </dd>
              </div>
              <div
                className={
                  GLASS_PANELS
                    ? 'border-b glass-divider px-3.5 py-2.5 sm:border-b-0 sm:border-r lg:border-b lg:border-r-0'
                    : 'bg-surface px-3.5 py-2.5'
                }
              >
                <dt className="font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle">
                  MODEL
                </dt>
                <dd className="mt-1 font-mono text-label font-medium uppercase text-fg tabular">
                  EVENT MONITOR V1
                </dd>
              </div>
              <div
                className={
                  GLASS_PANELS
                    ? 'border-r glass-divider px-3.5 py-2.5'
                    : 'bg-surface px-3.5 py-2.5'
                }
              >
                <dt className="font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle">
                  MODE
                </dt>
                <dd className="mt-1 font-mono text-label font-medium uppercase text-fg tabular">
                  {link}
                </dd>
              </div>
              <div className={GLASS_PANELS ? 'px-3.5 py-2.5' : 'bg-surface px-3.5 py-2.5'}>
                <dt className="font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle">
                  UTC
                </dt>
                <dd className="mt-1 font-mono text-label font-medium uppercase text-fg tabular">
                  {utc}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Full-width marquee ticker strip directly beneath the hero */}
      <Ticker items={tickerItems} />
    </section>
  );
}
