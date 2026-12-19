import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download } from 'lucide-react';
import { Button, ChartFrame, Panel, Section, Tag } from '../components';
import { Plot } from '../components/PlotlyChart';
import { useFilters } from '../data/FilterContext';
import { ESSENTIAL_LABEL_CONTRAST } from '../config';
import { getPlotlyTheme } from '../utils/plotlyTheme';
import { CHART_MONOCHROME, FONTS, PALETTE } from '../styles/tokens';

const SEV_RANK = { LOW: 1, MED: 2, HIGH: 3, CRIT: 4 };

function toShortId(id = '') {
  return String(id).replace(/^ALT-/, 'A-');
}

function formatUtc(iso) {
  if (!iso) return '---';
  return `${iso.slice(0, 16).replace('T', ' ')}Z`;
}

function formatDuration(startMs, endMs) {
  const mins = Math.max(0, Math.round((endMs - startMs) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}H ${String(m).padStart(2, '0')}M` : `${m}M`;
}

function calcStats(values) {
  if (!values.length) return { mean: 0, std: 0, min: 0, max: 0 };
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  let min = values[0];
  let max = values[0];
  for (let i = 1; i < n; i++) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }
  return { mean, std: Math.sqrt(variance), min, max };
}

function fmtNum(v) {
  if (!Number.isFinite(v)) return '---';
  if (Math.abs(v) < 0.1 && v !== 0) return v.toFixed(5);
  if (Math.abs(v) >= 100) return v.toFixed(1);
  return v.toFixed(2);
}

function SeverityTag({ severity, active = false }) {
  const base =
    'inline-flex items-center justify-center px-2 py-0.5 font-mono text-micro uppercase tracking-[0.1em] tabular';

  if (severity === 'CRIT') {
    return (
      <span
        className={`${base} border font-semibold ${
          active
            ? 'border-inv-fg bg-inv-bg text-inv-fg'
            : 'border-inv-bg bg-inv-bg text-inv-fg group-hover:border-inv-fg group-hover:bg-inv-fg group-hover:text-inv-bg'
        }`}
      >
        CRIT
      </span>
    );
  }
  if (severity === 'HIGH') {
    return (
      <span
        className={`${base} border-2 font-medium ${
          active
            ? 'border-inv-fg text-inv-fg'
            : 'border-fg text-fg group-hover:border-inv-fg group-hover:text-inv-fg'
        }`}
      >
        HIGH
      </span>
    );
  }
  if (severity === 'MED') {
    return (
      <span
        className={`${base} border ${
          active
            ? 'border-inv-fg text-inv-fg'
            : 'border-fg text-fg group-hover:border-inv-fg group-hover:text-inv-fg'
        }`}
      >
        MED
      </span>
    );
  }
  return (
    <span
      className={`${base} border border-dotted ${
        active
          ? 'border-inv-fg text-inv-fg'
          : 'border-line-strong text-fg-muted group-hover:border-inv-fg group-hover:text-inv-fg'
      }`}
    >
      LOW
    </span>
  );
}

/**
 * Section 03: Sortable Alerts Table + Explainability + Normal vs Abnormal Distribution.
 */
export function Alerts({
  telemetry = [],
  alerts = [],
  channels = [],
  theme = 'dark',
  loading = false,
  error = null,
}) {
  const {
    selectedAlertId,
    setSelectedAlertId,
    timeRange,
    filterBadgeLabel,
  } = useFilters();
  const [sort, setSort] = useState({ key: 'peak_score', dir: 'desc' });
  const [distChannel, setDistChannel] = useState('');
  const [distMode, setDistMode] = useState('BOX'); // BOX | HIST
  const [isMobile, setIsMobile] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth < 640 : false)
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const plotlyTheme = useMemo(() => getPlotlyTheme(theme), [theme]);
  const palette = theme === 'light' ? CHART_MONOCHROME.light : CHART_MONOCHROME.dark;

  // Auto-select highest-score alert initially so panels are populated
  useEffect(() => {
    if (!selectedAlertId && alerts.length) {
      const top = [...alerts].sort((a, b) => b.peak_score - a.peak_score)[0];
      setSelectedAlertId(top.id);
    }
  }, [alerts, selectedAlertId, setSelectedAlertId]);

  const sortedAlerts = useMemo(() => {
    const list = [...alerts];
    const mult = sort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (sort.key) {
        case 'id':
          return a.id.localeCompare(b.id) * mult;
        case 'start_time':
          return (a.startMs - b.startMs) * mult;
        case 'duration':
          return ((a.endMs - a.startMs) - (b.endMs - b.startMs)) * mult;
        case 'severity':
          return ((SEV_RANK[a.severity] || 0) - (SEV_RANK[b.severity] || 0)) * mult;
        case 'peak_score':
        default:
          return (a.peak_score - b.peak_score) * mult;
      }
    });
    return list;
  }, [alerts, sort]);

  const selectedAlert = useMemo(
    () => alerts.find((a) => a.id === selectedAlertId) || sortedAlerts[0] || null,
    [alerts, selectedAlertId, sortedAlerts]
  );

  // Ranked channel contributions for the selected alert
  const contributions = useMemo(() => {
    if (!selectedAlert) return [];
    return Object.entries(selectedAlert.channel_contributions || {})
      .map(([key, value]) => ({
        key,
        value: Number(value) || 0,
        meta: channels.find((c) => c.key === key),
      }))
      .sort((a, b) => b.value - a.value);
  }, [selectedAlert, channels]);

  // Keep distribution channel synced to selected alert's primary driver on change
  useEffect(() => {
    if (contributions.length) {
      setDistChannel(contributions[0].key);
    } else if (channels.length && !distChannel) {
      setDistChannel(channels[0].key);
    }
  }, [selectedAlert?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const explainSentence = useMemo(() => {
    if (!selectedAlert || !contributions.length) return '';
    const top1 = contributions[0];
    const top2 = contributions[1];
    const shortId = toShortId(selectedAlert.id);
    if (top2 && top2.value > 0) {
      return `${shortId} was driven mainly by ${top1.key.toUpperCase()} (${Math.round(top1.value * 100)}%) and ${top2.key.toUpperCase()} (${Math.round(top2.value * 100)}%).`;
    }
    return `${shortId} was driven mainly by ${top1.key.toUpperCase()} (${Math.round(top1.value * 100)}%).`;
  }, [selectedAlert, contributions]);

  const hoverLabel = plotlyTheme.hoverlabel;

  // Horizontal contribution bar plot
  const contribPlot = useMemo(() => {
    if (!contributions.length) return { data: [], layout: {} };
    // Reverse so largest appears at top in horizontal bar chart
    const rev = [...contributions].reverse();
    const topKey = contributions[0].key;
    const primary = theme === 'light' ? PALETTE.black : PALETTE.white;
    const muted = theme === 'light' ? PALETTE.mist : PALETTE.ash;

    const data = [
      {
        type: 'bar',
        orientation: 'h',
        x: rev.map((c) => Number((c.value * 100).toFixed(1))),
        y: rev.map((c) => c.key.toUpperCase()),
        text: rev.map((c) => `${(c.value * 100).toFixed(1)}%`),
        textposition: 'outside',
        cliponaxis: false,
        textfont: { family: FONTS.mono, size: 10, color: palette.textStrong },
        marker: {
          color: rev.map((c) => (c.key === topKey ? primary : muted)),
          line: { width: 0 },
        },
        hovertemplate: '%{y}: %{x:.1f}%<extra></extra>',
      },
    ];

    const layout = {
      autosize: true,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      margin: { l: isMobile ? 68 : 92, r: isMobile ? 36 : 48, t: 10, b: 28 },
      bargap: 0.36,
      font: { family: FONTS.mono, size: 10, color: palette.text },
      hoverlabel: hoverLabel,
      xaxis: {
        range: [0, Math.max(contributions[0].value * 100 * 1.28, 25)],
        showgrid: true,
        gridcolor: palette.grid,
        linecolor: palette.grid,
        mirror: true,
        ticksuffix: '%',
        tickfont: { family: FONTS.mono, size: 9, color: palette.text },
      },
      yaxis: {
        showgrid: false,
        linecolor: palette.grid,
        mirror: true,
        tickfont: { family: FONTS.mono, size: 10, color: palette.textStrong },
      },
    };

    return { data, layout };
  }, [contributions, theme, palette, hoverLabel, isMobile]);

  // Mini zoomed time-series around selected alert for its top driver channel
  const zoomPlot = useMemo(() => {
    if (!selectedAlert || !telemetry.length || !contributions.length) {
      return { data: [], layout: {}, channelKey: '' };
    }
    const ch = contributions[0].meta || channels.find((c) => c.key === contributions[0].key);
    if (!ch) return { data: [], layout: {}, channelKey: '' };

    const padMs = Math.max(45 * 60_000, (selectedAlert.endMs - selectedAlert.startMs) * 0.6);
    const win = telemetry.filter(
      (r) => r.timeMs >= selectedAlert.startMs - padMs && r.timeMs <= selectedAlert.endMs + padMs
    );
    const primary = theme === 'light' ? PALETTE.black : PALETTE.white;

    const data = [
      {
        type: 'scatter',
        mode: 'lines',
        x: win.map((r) => r.timestamp),
        y: win.map((r) => r[ch.key]),
        line: { color: primary, width: 1.5 },
        hovertemplate: `${ch.key.toUpperCase()}: %{y:.3f} ${ch.unit}<br>%{x}<extra></extra>`,
      },
    ];

    const layout = {
      autosize: true,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      margin: { l: isMobile ? 42 : 54, r: isMobile ? 10 : 18, t: 16, b: 28 },
      font: { family: FONTS.mono, size: 9, color: palette.text },
      hoverlabel: hoverLabel,
      shapes: [
        {
          type: 'rect',
          xref: 'x',
          yref: 'paper',
          x0: selectedAlert.start_time,
          x1: selectedAlert.end_time,
          y0: 0,
          y1: 1,
          fillcolor:
            theme === 'light' ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.12)',
          line: { color: primary, width: 1, dash: 'dot' },
          layer: 'below',
        },
      ],
      xaxis: {
        type: 'date',
        showgrid: true,
        gridcolor: palette.grid,
        linecolor: palette.grid,
        mirror: true,
        tickfont: { family: FONTS.mono, size: 9, color: palette.text },
      },
      yaxis: {
        showgrid: true,
        gridcolor: palette.grid,
        linecolor: palette.grid,
        mirror: true,
        nticks: 4,
        tickfont: { family: FONTS.mono, size: 9, color: palette.text },
      },
    };

    return { data, layout, channelKey: `${ch.key.toUpperCase()} [${ch.unit}]` };
  }, [selectedAlert, telemetry, contributions, channels, theme, palette, hoverLabel, isMobile]);

  // Normal vs Abnormal side-by-side box plot or histogram (respects FilterContext.timeRange)
  const distModel = useMemo(() => {
    const chKey = distChannel || channels[0]?.key;
    const chMeta = channels.find((c) => c.key === chKey);
    if (!chKey || !telemetry.length) {
      return { data: [], layout: {}, normal: null, abnormal: null, meta: null, deltaSigma: 0 };
    }

    const normalVals = [];
    const abnormalVals = [];
    const { startMs, endMs } = timeRange;

    for (let i = 0; i < telemetry.length; i++) {
      const row = telemetry[i];
      if (startMs !== null && row.timeMs < startMs) continue;
      if (endMs !== null && row.timeMs > endMs) continue;
      const inAnyAlert = alerts.some((a) => row.timeMs >= a.startMs && row.timeMs <= a.endMs);
      if (inAnyAlert) {
        abnormalVals.push(row[chKey]);
      } else {
        normalVals.push(row[chKey]);
      }
    }

    const normalStats = calcStats(normalVals);
    const abnormalStats = calcStats(abnormalVals);
    const deltaSigma =
      normalVals.length && abnormalVals.length
        ? (abnormalStats.mean - normalStats.mean) / (normalStats.std || 1)
        : 0;

    const primary = theme === 'light' ? PALETTE.black : PALETTE.white;
    const muted = theme === 'light' ? PALETTE.ash : PALETTE.silver;
    const abnormalFill =
      theme === 'light' ? 'rgba(0, 0, 0, 0.25)' : 'rgba(255, 255, 255, 0.25)';

    const data =
      distMode === 'HIST'
        ? [
            {
              type: 'histogram',
              name: 'NORMAL',
              x: normalVals,
              histnorm: 'probability density',
              opacity: 0.55,
              marker: {
                color: 'rgba(0,0,0,0)',
                line: { color: muted, width: 1.2 },
              },
              hovertemplate: `NORMAL: %{x:.3f} ${chMeta?.unit ?? ''}<extra></extra>`,
            },
            {
              type: 'histogram',
              name: 'ABNORMAL',
              x: abnormalVals,
              histnorm: 'probability density',
              opacity: 0.65,
              marker: {
                color: abnormalFill,
                line: { color: primary, width: 1.2 },
              },
              hovertemplate: `ABNORMAL: %{x:.3f} ${chMeta?.unit ?? ''}<extra></extra>`,
            },
          ]
        : [
            {
              type: 'box',
              name: 'NORMAL',
              y: normalVals,
              boxpoints: false,
              fillcolor: 'rgba(0,0,0,0)',
              line: { color: muted, width: 1.4 },
              hovertemplate: `NORMAL: %{y:.3f} ${chMeta?.unit ?? ''}<extra></extra>`,
            },
            {
              type: 'box',
              name: 'ABNORMAL',
              y: abnormalVals,
              boxpoints: false,
              fillcolor: abnormalFill,
              line: { color: primary, width: 2 },
              hovertemplate: `ABNORMAL: %{y:.3f} ${chMeta?.unit ?? ''}<extra></extra>`,
            },
          ];

    const layout = {
      ...plotlyTheme.baseLayout,
      showlegend: distMode === 'HIST',
      barmode: distMode === 'HIST' ? 'overlay' : undefined,
      legend: {
        orientation: 'h',
        y: 1.14,
        x: 0,
        font: { family: FONTS.mono, size: 9, color: palette.text },
      },
      margin: { l: isMobile ? 42 : 54, r: isMobile ? 10 : 18, t: distMode === 'HIST' ? 28 : 16, b: 32 },
      hoverlabel: hoverLabel,
      xaxis: {
        ...plotlyTheme.axisDefaults,
        showgrid: distMode === 'HIST',
        tickfont: { family: FONTS.mono, size: 10, color: palette.textStrong },
      },
      yaxis: {
        ...plotlyTheme.axisDefaults,
        nticks: 5,
        tickfont: { family: FONTS.mono, size: 9, color: palette.text },
      },
    };

    return {
      data,
      layout,
      normal: normalStats,
      abnormal: abnormalStats,
      meta: chMeta,
      deltaSigma,
    };
  }, [distChannel, distMode, channels, telemetry, alerts, timeRange, theme, palette, plotlyTheme, hoverLabel, isMobile]);

  const handleExportCsv = () => {
    if (!sortedAlerts.length) return;
    const chKeys = channels.map((c) => c.key);
    const header = [
      'id',
      'type',
      'start_time',
      'end_time',
      'peak_score',
      'severity',
      ...chKeys.map((k) => `contrib_${k}`),
    ];
    const rows = sortedAlerts.map((a) => [
      a.id,
      a.type,
      a.start_time,
      a.end_time,
      a.peak_score,
      a.severity,
      ...chKeys.map((k) => a.channel_contributions?.[k] ?? 0),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sat07-alerts.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  function toggleSort(key) {
    setSort((prev) => ({
      key,
      dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc',
    }));
  }

  function SortIcon({ colKey }) {
    if (sort.key !== colKey) return <ArrowUpDown className="h-3 w-3 opacity-40" strokeWidth={1.5} />;
    return sort.dir === 'asc' ? (
      <ArrowUp className="h-3 w-3" strokeWidth={1.5} />
    ) : (
      <ArrowDown className="h-3 w-3" strokeWidth={1.5} />
    );
  }

  return (
    <Section
      id="alerts"
      number="03"
      kicker="ISOLATION"
      title="Alerts"
      meta={
        <>
          <Tag variant="outline" className="mb-1.5">
            {filterBadgeLabel}
          </Tag>
          <div>{alerts.length} FLAGGED WINDOWS</div>
          <div>{selectedAlert ? `ACTIVE ${toShortId(selectedAlert.id)}` : 'NONE'}</div>
        </>
      }
    >
      {/* 1. Full-width hairline Alerts Table */}
      <Panel
        label="DETECTED ANOMALY LOG // CLICK ROW TO INSPECT"
        meta={
          <div className="flex flex-wrap items-center gap-3">
            <span className="hidden sm:inline">
              SORT: {sort.key.toUpperCase()} ({sort.dir.toUpperCase()})
            </span>
            <Button
              size="sm"
              variant="outline"
              icon={Download}
              disabled={!sortedAlerts.length}
              onClick={handleExportCsv}
              className="py-1"
            >
              Export CSV
            </Button>
          </div>
        }
        noPadding
        crosshairs
      >
        {error ? (
          <div className="p-6 font-mono text-xs uppercase text-fg">
            ADAPTER ERROR: {error}
          </div>
        ) : loading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton-bar h-9 w-full" />
            ))}
          </div>
        ) : sortedAlerts.length === 0 ? (
          <div className="hatch-pattern flex min-h-[200px] flex-col items-center justify-center p-8 text-center">
            <div className="border border-line-strong bg-bg px-6 py-5">
              <p className="font-mono text-label uppercase tracking-[0.08em] text-fg">
                NO ALERTS DETECTED
              </p>
              <p className="mt-1.5 font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle">
                ALL MONITORED CHANNELS WITHIN NOMINAL ENVELOPE
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse font-mono text-xs tabular">
              <thead>
                <tr className="border-b border-line text-left text-micro uppercase tracking-[0.1em] text-fg-subtle">
                  {[
                    ['id', 'ID'],
                    ['start_time', 'START UTC'],
                    ['duration', 'DURATION'],
                    ['peak_score', 'PEAK SCORE'],
                    ['severity', 'SEVERITY'],
                  ].map(([key, label]) => (
                    <th key={key} className="px-4 py-3 font-normal">
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex items-center gap-1.5 uppercase tracking-[0.1em] text-fg-muted hover:text-fg"
                      >
                        <span>{label}</span>
                        <SortIcon colKey={key} />
                      </button>
                    </th>
                  ))}
                  <th className="px-4 py-3 font-normal">TOP CHANNELS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sortedAlerts.map((alert) => {
                  const isSelected = selectedAlert?.id === alert.id;
                  const topCh = Object.entries(alert.channel_contributions || {})
                    .filter(([, v]) => v > 0)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 2)
                    .map(([k, v]) => `${k.toUpperCase()} ${Math.round(v * 100)}%`)
                    .join(' / ');

                  return (
                    <tr
                      key={alert.id}
                      onClick={() => setSelectedAlertId(alert.id)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedAlertId(alert.id);
                        }
                      }}
                      className={`group cursor-pointer transition-colors duration-fast focus-visible:outline-1 ${
                        isSelected
                          ? 'bg-inv-bg text-inv-fg'
                          : 'bg-surface text-fg hover:bg-inv-bg hover:text-inv-fg'
                      }`}
                    >
                      <td className="px-4 py-3 font-medium">
                        {toShortId(alert.id)}
                        <span
                          className={`ml-2 text-micro ${
                            isSelected
                              ? 'text-inv-fg opacity-70'
                              : 'text-fg-subtle group-hover:text-inv-fg group-hover:opacity-70'
                          }`}
                        >
                          {alert.type}
                        </span>
                      </td>
                      <td className="px-4 py-3">{formatUtc(alert.start_time)}</td>
                      <td className="px-4 py-3">
                        {formatDuration(alert.startMs, alert.endMs)}
                      </td>
                      <td className="px-4 py-3">{alert.peak_score.toFixed(2)}</td>
                      <td className="px-4 py-3">
                        <SeverityTag severity={alert.severity} active={isSelected} />
                      </td>
                      <td
                        className={`px-4 py-3 text-micro uppercase tracking-[0.08em] ${
                          isSelected
                            ? 'text-inv-fg opacity-90'
                            : 'text-fg-muted group-hover:text-inv-fg'
                        }`}
                      >
                        {topCh || '---'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* 2. Explainability + 3. Normal vs Abnormal */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* EXPLAINABILITY panel */}
        <div id="explainability-panel" className="scroll-mt-nav lg:col-span-7">
        <ChartFrame
          label={`EXPLAINABILITY // ${selectedAlert ? toShortId(selectedAlert.id) : 'NONE'}`}
          meta={selectedAlert ? `PEAK ${selectedAlert.peak_score.toFixed(2)} / ${selectedAlert.severity}` : ''}
          loading={loading}
          empty={!loading && !error && !selectedAlert}
          emptyTitle="NO ALERT SELECTED"
          emptyDetail="CLICK ANY ROW IN THE TABLE ABOVE"
        >
          <div className="flex flex-col gap-5">
            {/* Auto-generated one-line engineer attribution */}
            <div className="border border-line bg-bg px-4 py-3 font-mono text-xs text-fg">
              {explainSentence}
            </div>

            {/* Horizontal channel contribution bars */}
            <div>
              <p
                className={`mb-1.5 font-mono text-micro uppercase tracking-[0.1em] ${
                  ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'
                }`}
              >
                CHANNEL CONTRIBUTION SHARE
              </p>
              <div className="h-[190px] w-full">
                <Plot
                  data={contribPlot.data}
                  layout={contribPlot.layout}
                  config={plotlyTheme.minimalConfig}
                  useResizeHandler
                  style={{ width: '100%', height: '100%' }}
                />
              </div>
            </div>

            {/* Mini zoomed window of top contributing channel */}
            <div className="border-t border-line pt-4">
              <div
                className={`mb-1.5 flex items-center justify-between font-mono text-micro uppercase tracking-[0.1em] ${
                  ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'
                }`}
              >
                <span>MINI ZOOM // {zoomPlot.channelKey}</span>
                <span>WINDOW + CONTEXT PAD</span>
              </div>
              <div className="h-[160px] w-full">
                <Plot
                  data={zoomPlot.data}
                  layout={zoomPlot.layout}
                  config={plotlyTheme.minimalConfig}
                  useResizeHandler
                  style={{ width: '100%', height: '100%' }}
                />
              </div>
            </div>
          </div>
        </ChartFrame>
        </div>

        {/* NORMAL VS ABNORMAL panel */}
        <ChartFrame
          label="NORMAL VS ABNORMAL"
          meta={
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline">
                {distModel.meta ? `[${distModel.meta.unit}]` : ''}
              </span>
              <div className="flex border border-line">
                {['BOX', 'HIST'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDistMode(m)}
                    className={`px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] transition-colors ${
                      distMode === m
                        ? 'bg-inv-bg font-medium text-inv-fg'
                        : 'bg-transparent text-fg-muted hover:bg-inv-bg hover:text-inv-fg'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          }
          loading={loading}
          empty={!loading && !error && channels.length === 0}
          className="lg:col-span-5"
        >
          <div className="flex h-full flex-col justify-between gap-4">
            {/* Channel switcher tags + large delta-in-sigma readout */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {channels.map((ch) => {
                  const active = (distChannel || channels[0]?.key) === ch.key;
                  return (
                    <button
                      key={ch.key}
                      type="button"
                      onClick={() => setDistChannel(ch.key)}
                      className={`border px-2 py-1 font-mono text-micro uppercase tracking-[0.08em] transition-colors duration-fast ${
                        active
                          ? 'border-inv-bg bg-inv-bg font-medium text-inv-fg'
                          : 'border-line text-fg-muted hover:border-inv-bg hover:bg-inv-bg hover:text-inv-fg'
                      }`}
                    >
                      {ch.key.toUpperCase()}
                    </button>
                  );
                })}
              </div>
              <div className="border border-line bg-bg px-3 py-1.5 text-right font-mono tabular">
                <span
                  className={`block text-[9px] uppercase tracking-[0.1em] ${
                    ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'
                  }`}
                >
                  DELTA SHIFT
                </span>
                <span className="text-xl leading-none text-fg">
                  {distModel.deltaSigma >= 0 ? '+' : ''}
                  {distModel.deltaSigma.toFixed(2)}σ
                </span>
              </div>
            </div>

            {/* Side-by-side monochrome box plot or histogram */}
            <div className="h-[220px] w-full">
              <Plot
                data={distModel.data}
                layout={distModel.layout}
                config={plotlyTheme.minimalConfig}
                useResizeHandler
                style={{ width: '100%', height: '100%' }}
              />
            </div>

            {/* Small summary stats table */}
            {distModel.normal && distModel.abnormal ? (
              <div className="overflow-x-auto border border-line">
                <table className="w-full border-collapse font-mono text-micro tabular">
                  <thead>
                    <tr className="border-b border-line bg-bg text-left uppercase tracking-[0.1em] text-fg-subtle">
                      <th className="px-3 py-2 font-normal">STAT</th>
                      <th className="px-3 py-2 text-right font-normal">NORMAL</th>
                      <th className="px-3 py-2 text-right font-normal">ABNORMAL</th>
                      <th className="px-3 py-2 text-right font-normal">DELTA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {['mean', 'std', 'min', 'max'].map((k) => {
                      const n = distModel.normal[k];
                      const ab = distModel.abnormal[k];
                      const d = ab - n;
                      return (
                        <tr key={k} className="hover:bg-surface-hover">
                          <td className="px-3 py-1.5 uppercase text-fg-muted">{k}</td>
                          <td className="px-3 py-1.5 text-right text-fg">{fmtNum(n)}</td>
                          <td className="px-3 py-1.5 text-right font-medium text-fg">
                            {fmtNum(ab)}
                          </td>
                          <td className="px-3 py-1.5 text-right text-fg-subtle">
                            {d >= 0 ? '+' : ''}
                            {fmtNum(d)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </ChartFrame>
      </div>
    </Section>
  );
}
