import { useEffect, useMemo, useRef, useState } from 'react';
import { useInView } from 'framer-motion';
import { Section, Tag } from '../components';
import { useFilters } from '../data/FilterContext';
import { useTheme } from '../hooks/useTheme';
import { ANOMALY_THRESHOLD, GLASS_PANELS, IMAGES_ENABLED, computeHealthStatus } from '../config';

function formatCompactUtc(iso) {
  if (!iso) return '---';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '---';
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${mm}-${dd} ${hh}:${mi}Z`;
}

function CountUpNumber({ value, decimals = 0, className = '' }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, amount: 0.25 });
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const num = Number(value);
    if (!Number.isFinite(num)) return undefined;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplay(num);
      return undefined;
    }

    if (!inView) return undefined;

    const duration = 850;
    const start = performance.now();
    let raf = 0;

    function tick(now) {
      const p = Math.min((now - start) / duration, 1);
      // Smooth exponential ease-out matching cubic-bezier(0.16, 1, 0.3, 1)
      const eased = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      setDisplay(num * eased);
      if (p < 1) {
        raf = window.requestAnimationFrame(tick);
      } else {
        setDisplay(num);
      }
    }

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [value, inView]);

  return (
    <span ref={ref} className={`tabular ${className}`}>
      {display.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </span>
  );
}

function Sparkline({ values = [] }) {
  if (!values.length) return null;

  const width = 180;
  const height = 38;
  const pad = 2;
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const span = max - min || 1;

  const pts = values.map((v, idx) => {
    const x = pad + (idx / Math.max(values.length - 1, 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / span) * (height - pad * 2);
    return [x, y];
  });

  const d = pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  const last = pts[pts.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-10 w-full max-w-[180px] overflow-visible text-fg"
      aria-label="Recent anomaly score sparkline"
    >
      {/* Shared anomaly threshold hairline */}
      <line
        x1={pad}
        x2={width - pad}
        y1={height - pad - ((ANOMALY_THRESHOLD - min) / span) * (height - pad * 2)}
        y2={height - pad - ((ANOMALY_THRESHOLD - min) / span) * (height - pad * 2)}
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeDasharray="2 3"
        strokeWidth="1"
      />
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        vectorEffect="non-scaling-stroke"
      />
      <rect
        x={last[0] - 2.5}
        y={last[1] - 2.5}
        width="5"
        height="5"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Section 01: Asymmetric Overview panel strictly fed from adapter data.
 */
export function Overview({
  telemetry = [],
  scores = [],
  alerts = [],
  channels = [],
  loading = false,
  error = null,
}) {
  const stats = useMemo(() => {
    const totalAlerts = alerts.length;
    const severityCounts = { LOW: 0, MED: 0, HIGH: 0, CRIT: 0 };
    alerts.forEach((a) => {
      if (severityCounts[a.severity] !== undefined) severityCounts[a.severity] += 1;
    });

    const latestScore = scores.length ? scores[scores.length - 1].anomaly_score : 0;
    const peakScore = scores.length
      ? Math.max(...scores.map((s) => s.anomaly_score))
      : 0;

    // Sample tail for crisp monochrome sparkline (last 120 samples downsampled to 60)
    const tail = scores.slice(-120);
    const step = Math.max(1, Math.floor(tail.length / 60));
    const sparkValues = tail.filter((_, i) => i % step === 0).map((s) => s.anomaly_score);

    // Derive overall satellite health strictly via shared helper
    const health = computeHealthStatus(alerts, latestScore);

    const startTime = telemetry.length ? telemetry[0].timestamp : null;
    const endTime = telemetry.length ? telemetry[telemetry.length - 1].timestamp : null;

    return {
      totalAlerts,
      severityCounts,
      latestScore,
      peakScore,
      sparkValues,
      health,
      startTime,
      endTime,
    };
  }, [telemetry, scores, alerts]);

  const { filterBadgeLabel } = useFilters();
  const { theme } = useTheme();
  const isNominal = stats.health === 'NOMINAL';

  return (
    <Section
      id="overview"
      number="01"
      kicker="STATUS"
      title="Overview"
      meta={
        <>
          <Tag variant="outline" className="mb-1.5">
            {filterBadgeLabel}
          </Tag>
          <div>{telemetry.length.toLocaleString('en-US')} SAMPLES</div>
          <div>1-MIN CADENCE</div>
        </>
      }
    >
      {error ? (
        <div className="border border-line-strong bg-surface p-6 font-mono text-xs uppercase text-fg">
          ADAPTER ERROR: {error}
        </div>
      ) : loading ? (
        <div
          role="status"
          aria-label="Loading overview statistics"
          className="grid grid-cols-1 gap-px border border-line bg-line lg:grid-cols-12"
        >
          <div className="flex min-h-[340px] flex-col justify-between bg-surface p-6 md:p-8 lg:col-span-7">
            <div className="skeleton-bar h-3 w-36" />
            <div className="skeleton-bar my-8 h-28 w-44" />
            <div className="skeleton-bar h-8 w-full" />
          </div>
          <div className="grid grid-rows-4 gap-px bg-line lg:col-span-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex flex-col justify-between bg-surface p-5">
                <div className="skeleton-bar h-3 w-32" />
                <div className="skeleton-bar mt-4 h-7 w-40" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="relative">
          {GLASS_PANELS && IMAGES_ENABLED ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden"
            >
              <img
                src="/images/earth-night.webp"
                alt=""
                width={1920}
                height={1080}
                loading="lazy"
                decoding="async"
                className={`h-full w-full scale-y-[-1] object-cover object-[50%_20%] ${
                  theme === 'light' ? 'opacity-[0.12] invert' : 'opacity-[0.35]'
                }`}
                style={
                  theme === 'light'
                    ? { filter: 'grayscale(1)' }
                    : undefined
                }
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    theme === 'light'
                      ? 'linear-gradient(to bottom, #FFFFFF 0%, rgba(255,255,255,0) 24%, rgba(255,255,255,0) 76%, #FFFFFF 100%)'
                      : 'linear-gradient(to bottom, #000000 0%, rgba(0,0,0,0) 24%, rgba(0,0,0,0) 76%, #000000 100%)',
                }}
              />
            </div>
          ) : null}

          <div
            className={
              GLASS_PANELS
                ? 'relative z-10 grid grid-cols-1 lg:grid-cols-12'
                : 'grid grid-cols-1 gap-px border border-line bg-line lg:grid-cols-12'
            }
          >
            {/* LEFT: Single massive anchor stat (TOTAL ALERTS, ~120px mono) */}
            <div
              className={`quiet-hover relative flex flex-col justify-between p-6 text-fg md:p-8 lg:col-span-7 ${
                GLASS_PANELS ? 'glass' : 'bg-surface'
              }`}
            >
              <span aria-hidden="true" className="crosshair-mark -left-[5px] -top-[5px]" />
              <span aria-hidden="true" className="crosshair-mark -bottom-[5px] -left-[5px]" />

              <div
                className={`flex items-center justify-between border-b pb-3 font-mono text-label uppercase tracking-[0.08em] text-fg-muted ${
                  GLASS_PANELS ? 'glass-divider' : 'border-line'
                }`}
              >
                <span>TOTAL ALERTS</span>
                <span>WINDOW AGGREGATE</span>
              </div>

              <div className="my-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
                <div className="font-mono text-[clamp(88px,10.5vw,132px)] font-normal leading-[0.9] tracking-[-0.04em] tabular text-fg">
                  <CountUpNumber value={stats.totalAlerts} />
                </div>
                <div className="pb-2 pr-2 font-mono text-micro uppercase tracking-[0.12em] text-fg-muted sm:text-right">
                  <div>PEAK SCORE {stats.peakScore.toFixed(2)}</div>
                  <div className="mt-1">EVENTS DETECTED</div>
                </div>
              </div>

              {/* Severity breakdown strip */}
              <div
                className={
                  GLASS_PANELS
                    ? 'glass grid grid-cols-4 divide-x glass-divider'
                    : 'grid grid-cols-4 gap-px border border-line bg-line'
                }
              >
                {['LOW', 'MED', 'HIGH', 'CRIT'].map((sev) => (
                  <div
                    key={sev}
                    className={`flex flex-col px-3 py-2 font-mono tabular ${
                      GLASS_PANELS ? 'glass-divider bg-transparent' : 'bg-bg'
                    }`}
                  >
                    <span className="text-micro uppercase tracking-[0.1em] text-fg-subtle">
                      {sev}
                    </span>
                    <span className="mt-1 text-lg leading-none">
                      {String(stats.severityCounts[sev]).padStart(2, '0')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* RIGHT: Column of smaller hairline-separated stats */}
            <div
              className={`flex flex-col divide-y lg:col-span-5 ${
                GLASS_PANELS
                  ? 'glass glass-divider border-t-0 lg:border-l-0 lg:border-t'
                  : 'divide-line bg-surface'
              }`}
            >
            {/* Row 1: Latest Anomaly Score + monochrome sparkline */}
            <div className="quiet-hover flex flex-1 flex-wrap items-center justify-between gap-4 p-5 text-fg">
              <div>
                <p className="font-mono text-label uppercase tracking-[0.08em] text-fg-muted">
                  LATEST ANOMALY SCORE
                </p>
                <div className="mt-2 font-mono text-[48px] font-normal leading-none tracking-[-0.03em] tabular text-fg">
                  <CountUpNumber value={stats.latestScore} decimals={2} />
                </div>
              </div>
              <div className="w-[160px] shrink-0 sm:w-[180px]">
                <Sparkline values={stats.sparkValues} />
              </div>
            </div>

            {/* Row 2: Satellite Health (inverted block when not nominal) */}
            <div className="quiet-hover flex flex-1 items-center justify-between gap-4 p-5 text-fg">
              <div>
                <p className="font-mono text-label uppercase tracking-[0.08em] text-fg-muted">
                  SATELLITE HEALTH
                </p>
                <p className="mt-1.5 font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle">
                  {isNominal ? 'ALL THRESHOLDS NOMINAL' : 'PRIORITY ISOLATION ACTIVE'}
                </p>
              </div>
              <div>
                <Tag
                  variant={isNominal ? 'outline' : 'inverted'}
                  className="px-3 py-1.5 text-label"
                >
                  {stats.health}
                </Tag>
              </div>
            </div>

            {/* Row 3: Channels Monitored */}
            <div className="quiet-hover flex flex-1 flex-col justify-center p-5 text-fg">
              <div className="flex items-baseline justify-between gap-4">
                <p className="font-mono text-label uppercase tracking-[0.08em] text-fg-muted">
                  CHANNELS MONITORED
                </p>
                <span className="font-mono text-[40px] font-normal leading-none tracking-[-0.03em] tabular text-fg">
                  {String(channels.length).padStart(2, '0')}
                </span>
              </div>
              <p className="mt-2 font-mono text-micro uppercase tracking-[0.08em] text-fg-subtle">
                {channels.map((c) => c.key.toUpperCase()).join(' / ')}
              </p>
            </div>

            {/* Row 4: Data Window (start to end UTC) */}
            <div className="quiet-hover flex flex-1 flex-col justify-center p-5 text-fg">
              <p className="font-mono text-label uppercase tracking-[0.08em] text-fg-muted">
                DATA WINDOW
              </p>
              <div className="mt-2 grid grid-cols-1 gap-1 font-mono text-xs tabular sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                <span>{formatCompactUtc(stats.startTime)}</span>
                <span className="hidden text-fg-subtle sm:inline">
                  -&gt;
                </span>
                <span className="sm:text-right">{formatCompactUtc(stats.endTime)}</span>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
