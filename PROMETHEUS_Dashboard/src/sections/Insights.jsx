import { useMemo } from 'react';
import { Section, Tag } from '../components';
import { Figure } from '../components/Figure';
import { useFilters } from '../data/FilterContext';
import { ANOMALY_THRESHOLD, ESSENTIAL_LABEL_CONTRAST, IMAGES_ENABLED } from '../config';

const ORBIT_MIN = 95;

function toShortId(id = '') {
  return String(id).replace(/^ALT-/, 'A-');
}

function formatUtc(iso) {
  if (!iso) return '---';
  return `${iso.slice(0, 16).replace('T', ' ')}Z`;
}

function meanAndStd(values) {
  if (!values.length) return { mean: 0, std: 1 };
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return { mean, std: Math.sqrt(variance) || 1 };
}

/**
 * Section 04: Asymmetric editorial insights derived directly from adapter data.
 */
export function Insights({
  telemetry = [],
  scores = [],
  alerts = [],
  channels = [],
  loading = false,
  error = null,
}) {
  const computed = useMemo(() => {
    if (!alerts.length || !telemetry.length || !channels.length) return null;

    // 01: Most frequent alert channel
    const chHits = channels.map((ch) => ({
      key: ch.key,
      label: ch.label,
      count: alerts.filter((a) => (a.channel_contributions?.[ch.key] ?? 0) > 0).length,
      totalWeight: alerts.reduce((s, a) => s + (a.channel_contributions?.[ch.key] ?? 0), 0),
    }));
    chHits.sort((a, b) => b.count - a.count || b.totalWeight - a.totalWeight);
    const topChannel = chHits[0];

    // 02: Orbit phase clustering (4 quadrants across 95-min orbit relative to t0)
    const t0 = telemetry[0].timeMs;
    const phases = [
      { label: '0-90°', count: 0 },
      { label: '90-180°', count: 0 },
      { label: '180-270°', count: 0 },
      { label: '270-360°', count: 0 },
    ];
    alerts.forEach((a) => {
      const midMin = ((a.startMs + a.endMs) / 2 - t0) / 60_000;
      const deg = (((midMin % ORBIT_MIN) + ORBIT_MIN) % ORBIT_MIN) / ORBIT_MIN * 360;
      const idx = Math.min(3, Math.floor(deg / 90));
      phases[idx].count += 1;
    });
    const peakPhase = [...phases].sort((a, b) => b.count - a.count)[0];

    // 03: Highest anomaly score and UTC timestamp
    let peakRow = scores[0] || { anomaly_score: 0, timestamp: null };
    for (let i = 1; i < scores.length; i++) {
      if (scores[i].anomaly_score > peakRow.anomaly_score) peakRow = scores[i];
    }
    const peakAlert = [...alerts].sort((a, b) => b.peak_score - a.peak_score)[0];

    // 04: Max abnormal vs normal deviation (z-score magnitude)
    const devs = channels.map((ch) => {
      const normalVals = [];
      const abnormalVals = [];
      for (let i = 0; i < telemetry.length; i++) {
        const r = telemetry[i];
        const inAlert = alerts.some((a) => r.timeMs >= a.startMs && r.timeMs <= a.endMs);
        if (inAlert) abnormalVals.push(r[ch.key]);
        else normalVals.push(r[ch.key]);
      }
      const n = meanAndStd(normalVals);
      const ab = meanAndStd(abnormalVals);
      const zShift = Math.abs(ab.mean - n.mean) / n.std;
      return {
        key: ch.key.toUpperCase(),
        unit: ch.unit,
        zShift,
        normalMean: n.mean,
        abnormalMean: ab.mean,
      };
    });
    devs.sort((a, b) => b.zShift - a.zShift);
    const topDev = devs[0];

    return {
      topChannel,
      chHits,
      phases,
      peakPhase,
      peakRow,
      peakAlert,
      topDev,
      devs: devs.slice(0, 4),
    };
  }, [telemetry, scores, alerts, channels]);

  const { filterBadgeLabel } = useFilters();

  return (
    <Section
      id="insights"
      number="04"
      kicker="SYNTHESIS"
      title="Insights"
      meta={
        <>
          <Tag variant="outline" className="mb-1.5">
            {filterBadgeLabel}
          </Tag>
          <div>AUTO-DERIVED / ADAPTER STREAM</div>
        </>
      }
    >
      {error ? (
        <div className="border border-line-strong bg-surface p-6 font-mono text-xs uppercase text-fg">
          ADAPTER ERROR: {error}
        </div>
      ) : loading || !computed ? (
        <div className="grid grid-cols-1 gap-px border border-line bg-line md:grid-cols-12">
          {[7, 5, 5, 7].map((span, idx) => (
            <div
              key={idx}
              className={`bg-surface p-8 ${span === 7 ? 'md:col-span-7' : 'md:col-span-5'}`}
            >
              <div className="skeleton-bar h-16 w-24" />
              <div className="skeleton-bar mt-6 h-4 w-3/4" />
              <div className="skeleton-bar mt-2 h-4 w-1/2" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-px border border-line bg-line md:grid-cols-12">
          {/* Insight 01 — wide left */}
          <article className="quiet-hover group flex flex-col justify-between bg-surface p-6 md:col-span-7 md:p-8">
            <div className="flex items-start justify-between gap-4">
              <span className="font-display text-[clamp(72px,8vw,124px)] font-normal leading-[0.85] tracking-[-0.03em] text-fg tabular">
                01
              </span>
              <div className="flex shrink-0 flex-col items-end gap-3">
                <Tag variant="outline">
                  CHANNEL FREQUENCY
                </Tag>
                {IMAGES_ENABLED ? (
                  <Figure
                    src="/images/insight-battery.webp"
                    alt="Spacecraft battery cell array"
                    width={640}
                    height={640}
                    figNumber="FIG 02"
                    subject="BATTERY"
                    source=""
                    crosshairs
                    className="hidden sm:block sm:w-32 lg:w-40"
                  />
                ) : null}
              </div>
            </div>

            <div className="my-6">
              <p className="font-sans text-base leading-relaxed text-fg-muted">
                <strong className="font-mono text-sm font-semibold text-fg">
                  {computed.topChannel.key.toUpperCase()}
                </strong>{' '}
                appears most frequently across flagged windows ({computed.topChannel.count} of{' '}
                {alerts.length} alerts, cumulative contribution share{' '}
                {(computed.topChannel.totalWeight * 100).toFixed(0)}%).
              </p>
            </div>

            {/* Mini monochrome horizontal bar strip */}
            <div className="space-y-2 border-t border-line pt-4">
              {computed.chHits.slice(0, 4).map((item, idx) => {
                const pct = Math.max(8, (item.count / Math.max(alerts.length, 1)) * 100);
                return (
                  <div key={item.key} className="grid grid-cols-[88px_1fr_28px] items-center gap-3 font-mono text-micro tabular">
                    <span className="text-fg-muted">
                      {item.key.toUpperCase()}
                    </span>
                    <div className="h-2 w-full border border-line bg-bg">
                      <div
                        className={`h-full ${
                          idx === 0 ? 'bg-fg' : 'bg-ash'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-right">{item.count}</span>
                  </div>
                );
              })}
            </div>
          </article>

          {/* Insight 02 — compact right */}
          <article className="quiet-hover group flex flex-col justify-between bg-surface p-6 md:col-span-5 md:p-8">
            <div className="flex items-start justify-between gap-4">
              <span className="font-display text-[clamp(72px,8vw,124px)] font-normal leading-[0.85] tracking-[-0.03em] text-fg tabular">
                02
              </span>
              <div className="flex shrink-0 flex-col items-end gap-3">
                <Tag variant="outline">
                  ORBIT PHASE
                </Tag>
                {IMAGES_ENABLED ? (
                  <Figure
                    src="/images/insight-orbit.webp"
                    alt="Curved Earth horizon from orbit"
                    width={640}
                    height={640}
                    figNumber="FIG 03"
                    subject="HORIZON"
                    source=""
                    crosshairs
                    className="hidden sm:block sm:w-32 lg:w-40"
                  />
                ) : null}
              </div>
            </div>

            <div className="my-6">
              <p className="font-sans text-base leading-relaxed text-fg-muted">
                Alert midpoints cluster within orbit quadrant{' '}
                <strong className="font-mono text-sm font-semibold text-fg">
                  {computed.peakPhase.label}
                </strong>{' '}
                ({computed.peakPhase.count} event{computed.peakPhase.count === 1 ? '' : 's'} on the
                95-min cycle).
              </p>
            </div>

            {/* Mini quadrant bar chart */}
            <div className="grid grid-cols-4 items-end gap-2 border-t border-line pt-4">
              {computed.phases.map((p) => {
                const maxC = Math.max(...computed.phases.map((x) => x.count), 1);
                const h = Math.max(10, Math.round((p.count / maxC) * 52));
                const isPeak = p.label === computed.peakPhase.label;
                return (
                  <div key={p.label} className="flex flex-col items-center gap-1.5 font-mono text-micro tabular">
                    <span className={ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'}>
                      {p.count}
                    </span>
                    <div
                      className={`w-full border ${
                        isPeak
                          ? 'border-fg bg-fg'
                          : 'border-line-strong bg-transparent'
                      }`}
                      style={{ height: `${h}px` }}
                    />
                    <span
                      className={`text-[9px] ${
                        ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'
                      }`}
                    >
                      {p.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </article>

          {/* Insight 03 — compact left */}
          <article className="quiet-hover group flex flex-col justify-between bg-surface p-6 md:col-span-5 md:p-8">
            <div className="flex items-start justify-between gap-4">
              <span className="font-display text-[clamp(72px,8vw,124px)] font-normal leading-[0.85] tracking-[-0.03em] text-fg tabular">
                03
              </span>
              <div className="flex shrink-0 flex-col items-end gap-3">
                <Tag variant="inverted">
                  PEAK SCORE
                </Tag>
                {IMAGES_ENABLED ? (
                  <Figure
                    src="/images/insight-gyro.webp"
                    alt="Machined reaction wheel bearing assembly"
                    width={640}
                    height={640}
                    figNumber="FIG 04"
                    subject="WHEEL"
                    source=""
                    crosshairs
                    className="hidden sm:block sm:w-32 lg:w-40"
                  />
                ) : null}
              </div>
            </div>

            <div className="my-6">
              <p className="font-sans text-base leading-relaxed text-fg-muted">
                Maximum anomaly score reached{' '}
                <strong className="font-mono text-sm font-semibold text-fg tabular">
                  {computed.peakRow.anomaly_score.toFixed(3)}
                </strong>{' '}
                at {formatUtc(computed.peakRow.timestamp)} during{' '}
                {computed.peakAlert ? toShortId(computed.peakAlert.id) : '---'} (
                {computed.peakAlert?.severity ?? '---'}).
              </p>
            </div>

            {/* Linear threshold gauge */}
            <div className="border-t border-line pt-4">
              <div className="relative h-4 w-full border border-line bg-bg">
                <div
                  className="h-full bg-fg"
                  style={{ width: `${Math.min(100, computed.peakRow.anomaly_score * 100)}%` }}
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 w-px bg-bg"
                  style={{ left: `${ANOMALY_THRESHOLD * 100}%` }}
                />
              </div>
              <div
                className={`mt-2 flex justify-between font-mono text-micro tabular ${
                  ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'
                }`}
              >
                <span>0.00</span>
                <span>THR {ANOMALY_THRESHOLD.toFixed(2)}</span>
                <span>{computed.peakRow.anomaly_score.toFixed(2)} / 1.00</span>
              </div>
            </div>
          </article>

          {/* Insight 04 — wide right */}
          <article className="quiet-hover group flex flex-col justify-between bg-surface p-6 md:col-span-7 md:p-8">
            <div className="flex items-start justify-between gap-4">
              <span className="font-display text-[clamp(72px,8vw,124px)] font-normal leading-[0.85] tracking-[-0.03em] text-fg tabular">
                04
              </span>
              <div className="flex shrink-0 flex-col items-end gap-3">
                <Tag variant="outline">
                  DEVIATION MAGNITUDE
                </Tag>
                {IMAGES_ENABLED ? (
                  <Figure
                    src="/images/insight-thermal.webp"
                    alt="Spacecraft thermal radiator ribs and foil insulation"
                    width={640}
                    height={640}
                    figNumber="FIG 05"
                    subject="RADIATOR"
                    source=""
                    crosshairs
                    className="hidden sm:block sm:w-32 lg:w-40"
                  />
                ) : null}
              </div>
            </div>

            <div className="my-6">
              <p className="font-sans text-base leading-relaxed text-fg-muted">
                Largest abnormal mean shift occurs on{' '}
                <strong className="font-mono text-sm font-semibold text-fg">
                  {computed.topDev.key}
                </strong>
                :{' '}
                <strong className="font-mono text-sm font-semibold text-fg tabular">
                  {computed.topDev.zShift.toFixed(2)}σ
                </strong>{' '}
                from nominal baseline ({computed.topDev.normalMean.toFixed(2)} →{' '}
                {computed.topDev.abnormalMean.toFixed(2)} {computed.topDev.unit}).
              </p>
            </div>

            {/* Compact z-shift comparison table */}
            <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
              {computed.devs.map((d) => (
                <div
                  key={d.key}
                  className="bg-bg px-3 py-2.5 font-mono tabular"
                >
                  <div className="text-micro text-fg-subtle">
                    {d.key}
                  </div>
                  <div className="mt-1 text-lg leading-none">
                    {d.zShift.toFixed(2)}σ
                  </div>
                </div>
              ))}
            </div>
          </article>
        </div>
      )}
    </Section>
  );
}
