import { useMemo } from 'react';
import { ESSENTIAL_LABEL_CONTRAST } from '../config';
import { Panel } from './Panel';

function fmtVal(v) {
  if (!Number.isFinite(v)) return '---';
  if (Math.abs(v) < 0.1 && v !== 0) return v.toFixed(4);
  if (Math.abs(v) >= 100) return v.toFixed(0);
  return v.toFixed(2);
}

function MiniSparkline({ values = [], inverted = false }) {
  if (!values.length) return null;
  const w = 120;
  const h = 28;
  const pad = 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const d = values
    .map((v, i) => {
      const x = pad + (i / Math.max(values.length - 1, 1)) * (w - pad * 2);
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={`h-7 w-full ${inverted ? 'text-inv-fg' : 'text-fg'}`}
      aria-hidden="true"
    >
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * Six-tile CHANNEL HEALTH strip showing current value, unit, 60-pt sparkline,
 * and monochrome status mark:
 *   solid    = NORMAL
 *   hatched  = NEAR THRESHOLD (within 10% of normal_min/normal_max or outside)
 *   inverted = IN ALERT (active in selected/latest alert window)
 */
export function ChannelHealth({
  telemetry = [],
  alerts = [],
  channels = [],
  selectedAlertId = null,
}) {
  const tiles = useMemo(() => {
    if (!channels.length || !telemetry.length) return [];
    const latest = telemetry[telemetry.length - 1];
    const tail = telemetry.slice(-60);
    const activeAlert = selectedAlertId
      ? alerts.find((a) => a.id === selectedAlertId)
      : null;

    return channels.map((ch) => {
      const val = latest[ch.key];
      const vals = tail.map((r) => r[ch.key]);
      const span = ch.normal_max - ch.normal_min || 1;
      const margin = span * 0.12;

      const inSelectedAlert =
        activeAlert && (activeAlert.channel_contributions?.[ch.key] ?? 0) >= 0.25;
      const inLatestWindow = alerts.some(
        (a) =>
          latest.timeMs >= a.startMs &&
          latest.timeMs <= a.endMs &&
          (a.channel_contributions?.[ch.key] ?? 0) > 0
      );

      let status = 'NORMAL';
      if (inLatestWindow || inSelectedAlert) {
        status = 'ALERT';
      } else if (
        val < ch.normal_min + margin ||
        val > ch.normal_max - margin
      ) {
        status = 'NEAR';
      }

      return { ch, val, vals, status };
    });
  }, [telemetry, alerts, channels, selectedAlertId]);

  if (!tiles.length) return null;

  return (
    <Panel
      label="CHANNEL HEALTH // 60-PT WINDOW"
      meta={
        <div className="hidden items-center gap-3 sm:flex">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 bg-fg" />
            NORMAL
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="hatch-pattern inline-block h-2 w-2 border border-fg" />
            NEAR THR
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 border border-inv-bg bg-inv-bg" />
            IN ALERT
          </span>
        </div>
      }
      noPadding
      crosshairs
      className="mb-6"
    >
      <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map(({ ch, val, vals, status }) => {
          const isAlert = status === 'ALERT';
          const isNear = status === 'NEAR';
          return (
            <div
              key={ch.key}
              className={`flex flex-col justify-between gap-2 p-3.5 transition-colors duration-fast ${
                isAlert
                  ? 'bg-inv-bg text-inv-fg'
                  : 'bg-surface text-fg'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em]">
                <span className={isAlert ? 'text-inv-fg' : 'text-fg-muted'}>
                  {ch.key.toUpperCase()}
                </span>
                <span
                  title={status}
                  aria-label={`Status: ${status}`}
                  className={`inline-block h-2.5 w-2.5 shrink-0 ${
                    isAlert
                      ? 'border border-inv-fg bg-inv-fg'
                      : isNear
                        ? 'hatch-pattern border border-fg'
                        : 'bg-fg'
                  }`}
                />
              </div>

              <div className="font-mono text-lg leading-none tabular">
                {fmtVal(val)}{' '}
                <span
                  className={`text-[10px] uppercase ${
                    isAlert ? 'text-inv-fg opacity-70' : 'text-fg-subtle'
                  }`}
                >
                  {ch.unit}
                </span>
              </div>

              <MiniSparkline values={vals} inverted={isAlert} />

              <div
                className={`font-mono text-[9px] uppercase tracking-[0.1em] ${
                  isAlert
                    ? 'text-inv-fg opacity-80'
                    : ESSENTIAL_LABEL_CONTRAST
                      ? 'text-fg-muted'
                      : 'text-fg-subtle'
                }`}
              >
                {status === 'ALERT'
                  ? 'IN ALERT'
                  : status === 'NEAR'
                    ? 'NEAR THRESHOLD'
                    : 'NOMINAL'}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
