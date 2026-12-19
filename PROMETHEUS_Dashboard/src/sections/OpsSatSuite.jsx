import { useEffect, useMemo, useState } from 'react';
import { Plot } from '../components/PlotlyChart';
import {
  buildIncidentReportHtml,
  computeBinaryStats,
  computeChannelHourMatrix,
  computeContiguousRuns,
  computeOutcomeTag,
  formatSciJs,
  formatUtcShort,
  loadOpsSatWaveforms,
} from '../data/opsSat';

const COLORS = {
  alert: '#EF4444',
  amber: '#F59E0B',
  teal: '#14B8A6',
  sky: '#38BDF8',
  violet: '#A78BFA',
  emerald: '#34D399',
  orchid: '#E879F9',
  slate: '#64748B',
};

const MODEL_COLORS = {
  pca_score: COLORS.teal,
  cfc_context_score: COLORS.sky,
  lstm_score: COLORS.violet,
  cfc_score: COLORS.amber,
  persistence_score: COLORS.slate,
  final_score_0_100: COLORS.alert,
};

const CHANNEL_COLORS = [
  COLORS.sky, COLORS.teal, COLORS.violet, COLORS.emerald,
  '#60A5FA', '#FBBF24', COLORS.orchid, '#2DD4BF', '#818CF8',
];

const ERROR_MODEL_LABELS = {
  cfc_context_False: 'CfC (no context)',
  cfc_context_True: 'CfC (context)',
  lstm: 'LSTM',
  persistence: 'Persistence',
};

function ThemedPlot({ data, layout = {}, theme, height = 340, onClick }) {
  const dark = theme !== 'light';
  const fg = dark ? '#E5E7EB' : '#18181B';
  const muted = dark ? '#94A3B8' : '#52525B';
  const grid = dark ? 'rgba(148,163,184,0.14)' : 'rgba(24,24,27,0.12)';
  const hoverBg = dark ? '#0B1020' : '#FFFFFF';
  const hoverBorder = dark ? '#334155' : '#D4D4D8';

  return (
    <Plot
      data={data}
      layout={{
        autosize: true,
        height,
        margin: { l: 60, r: 22, t: 36, b: 48 },
        paper_bgcolor: 'transparent',
        plot_bgcolor: 'transparent',
        font: { color: fg, family: 'JetBrains Mono, ui-monospace, monospace', size: 11 },
        hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: fg, size: 11 } },
        xaxis: { gridcolor: grid, zerolinecolor: grid, tickfont: { color: muted, size: 10 }, automargin: true },
        yaxis: { gridcolor: grid, zerolinecolor: grid, tickfont: { color: muted, size: 10 }, automargin: true },
        legend: { font: { color: fg, size: 10 }, bgcolor: 'transparent' },
        ...layout,
      }}
      config={{ responsive: true, displaylogo: false }}
      useResizeHandler
      onClick={onClick}
      style={{ width: '100%', height: '100%' }}
    />
  );
}

function SectionHeading({ number, eyebrow, title, children }) {
  return (
    <header className="mb-6 border-t border-line pt-6">
      <p className="font-mono text-xs uppercase tracking-[0.16em] text-fg-muted">{number} / {eyebrow}</p>
      <h2 className="mt-2 font-display text-4xl md:text-5xl">{title}</h2>
      {children && <p className="mt-3 max-w-3xl font-sans text-sm leading-relaxed text-fg-muted">{children}</p>}
    </header>
  );
}

function KpiCard({ label, value, sub, accent }) {
  return (
    <div className="bg-surface p-4 md:p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-fg-muted">{label}</p>
      <p className="mt-2 font-display text-3xl md:text-4xl tabular" style={accent ? { color: accent } : undefined}>{value}</p>
      {sub && <p className="mt-1 font-mono text-[11px] text-fg-muted">{sub}</p>}
    </div>
  );
}

export function OpsSatSuite({ opsData, theme, onStatusChange }) {
  const { summary, segments, envelopes } = opsData;
  const [threshold, setThreshold] = useState(summary.default_threshold ?? 90.5);
  const [analystView, setAnalystView] = useState(false);
  const [sensorType, setSensorType] = useState('All');
  const [selectedChannel, setSelectedChannel] = useState('ALL');
  const [searchId, setSearchId] = useState('');
  const [queueScope, setQueueScope] = useState('alerts');
  const [selectedSegId, setSelectedSegId] = useState(() => {
    const top = [...segments].sort((a, b) => (b.scores?.final_score_0_100 ?? 0) - (a.scores?.final_score_0_100 ?? 0))[0];
    return top?.segment_id ?? null;
  });
  const [triage, setTriage] = useState({});
  const [demoActive, setDemoActive] = useState(false);
  const [demoStep, setDemoStep] = useState(0);

  // Visualization state
  const [hourMode, setHourMode] = useState('alerts');
  const [corrScope, setCorrScope] = useState('All');
  const [scatterX, setScatterX] = useState('fft_high_frequency_ratio');
  const [scatterY, setScatterY] = useState('highpass_residual_std');
  const [errorModel, setErrorModel] = useState('cfc_context_False');
  const [clipError, setClipError] = useState(true);
  const [waveforms, setWaveforms] = useState(null);
  const [wfLoading, setWfLoading] = useState(false);

  // Load waveforms lazily once
  useEffect(() => {
    let cancelled = false;
    setWfLoading(true);
    loadOpsSatWaveforms()
      .then((wf) => {
        if (!cancelled) setWaveforms(wf);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setWfLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  const availableChannels = useMemo(
    () => summary.channels.filter((c) => sensorType === 'All' || c.type === sensorType),
    [summary.channels, sensorType]
  );

  useEffect(() => {
    if (selectedChannel !== 'ALL' && !availableChannels.some((c) => c.id === selectedChannel)) {
      setSelectedChannel('ALL');
    }
  }, [availableChannels, selectedChannel]);

  const filteredSegments = useMemo(() => {
    const q = searchId.trim().toLowerCase();
    return segments.filter((s) => {
      if (sensorType !== 'All' && s.sensor_type !== sensorType) return false;
      if (selectedChannel !== 'ALL' && s.channel !== selectedChannel) return false;
      if (q && !String(s.segment_id).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [segments, sensorType, selectedChannel, searchId]);

  const stats = useMemo(() => computeBinaryStats(filteredSegments, threshold), [filteredSegments, threshold]);
  const fullStats = useMemo(() => computeBinaryStats(segments, threshold), [segments, threshold]);

  useEffect(() => {
    onStatusChange?.({ alerts: stats.alerts, total: stats.total, threshold });
  }, [stats.alerts, stats.total, threshold, onStatusChange]);

  const bestModel = useMemo(
    () => [...summary.model_metrics].sort((a, b) => b.auc_pr - a.auc_pr)[0],
    [summary.model_metrics]
  );
  const ensembleModel = useMemo(
    () => summary.model_metrics.find((m) => m.key === 'final_score_0_100'),
    [summary.model_metrics]
  );

  const jumpToSegment = (sid) => {
    setSelectedSegId(Number(sid));
    document.getElementById('ops-inspector')?.scrollIntoView({ behavior: 'smooth' });
  };

  // Queue list
  const queueRows = useMemo(() => {
    const base = queueScope === 'alerts'
      ? filteredSegments.filter((s) => (s.scores?.final_score_0_100 ?? 0) >= threshold)
      : filteredSegments;
    return [...base].sort((a, b) => (b.scores?.final_score_0_100 ?? 0) - (a.scores?.final_score_0_100 ?? 0));
  }, [filteredSegments, queueScope, threshold]);

  const alertIds = useMemo(
    () => queueRows.map((r) => r.segment_id),
    [queueRows]
  );

  const activeSeg = useMemo(
    () => segments.find((s) => s.segment_id === selectedSegId) || segments[0],
    [segments, selectedSegId]
  );

  const downloadQueueCsv = () => {
    const headers = ['segment_id', 'channel', 'sensor_type', 'start_time', 'score_0_100', 'alert_flag', 'driver', 'triage', 'top_features', 'alert_text'];
    if (analystView) headers.push('label', 'outcome_tag');
    const lines = [headers.join(',')];
    for (const s of queueRows) {
      const sc = s.scores?.final_score_0_100 ?? 0;
      const fl = sc >= threshold ? 1 : 0;
      const row = [
        s.segment_id,
        s.channel,
        s.sensor_type,
        s.start_time,
        sc.toFixed(2),
        fl,
        `"${s.driver_model_label}"`,
        triage[s.segment_id] || 'Unreviewed',
        `"${(s.top_features || []).slice(0, 3).map((f) => f.feature).join('; ')}"`,
        `"${String(s.alert_text || '').replace(/"/g, '""')}"`,
      ];
      if (analystView) row.push(s.label, computeOutcomeTag(s.label, fl === 1));
      lines.push(row.join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ops_sat_alert_queue.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- Charts: Model Evaluation ---
  const prTraces = useMemo(() => {
    const traces = Object.entries(summary.pr_curves)
      .sort((a, b) => b[1].ap - a[1].ap)
      .map(([k, c], i) => ({
        x: c.recall,
        y: c.precision,
        type: 'scatter',
        mode: 'lines',
        name: `${c.label} (${c.ap.toFixed(3)})`,
        line: { color: MODEL_COLORS[k] || COLORS.sky, width: i === 0 ? 2.8 : 1.7 },
        hovertemplate: `<b>${c.label}</b><br>Recall %{x:.3f}<br>Precision %{y:.3f}<extra></extra>`,
      }));
    traces.push({
      x: [0, 1],
      y: [summary.prevalence, summary.prevalence],
      type: 'scatter',
      mode: 'lines',
      name: `Chance (${summary.prevalence.toFixed(3)})`,
      line: { color: COLORS.slate, dash: 'dash', width: 1.4 },
    });
    return traces;
  }, [summary]);

  const rocTraces = useMemo(() => {
    const traces = Object.entries(summary.roc_curves)
      .sort((a, b) => b[1].auc - a[1].auc)
      .map(([k, c], i) => ({
        x: c.fpr,
        y: c.tpr,
        type: 'scatter',
        mode: 'lines',
        name: `${c.label} (${c.auc.toFixed(3)})`,
        line: { color: MODEL_COLORS[k] || COLORS.sky, width: i === 0 ? 2.8 : 1.7 },
        hovertemplate: `<b>${c.label}</b><br>FPR %{x:.3f}<br>TPR %{y:.3f}<extra></extra>`,
      }));
    traces.push({
      x: [0, 1],
      y: [0, 1],
      type: 'scatter',
      mode: 'lines',
      name: 'Random (0.500)',
      line: { color: COLORS.slate, dash: 'dash', width: 1.3 },
    });
    return traces;
  }, [summary]);

  const sweepTraces = useMemo(() => {
    const ts = summary.threshold_sweep.map((d) => d.t);
    return [
      { x: ts, y: summary.threshold_sweep.map((d) => d.precision), name: 'Precision', type: 'scatter', mode: 'lines', line: { color: COLORS.sky, width: 2.2 } },
      { x: ts, y: summary.threshold_sweep.map((d) => d.recall), name: 'Recall', type: 'scatter', mode: 'lines', line: { color: COLORS.teal, width: 2.2 } },
      { x: ts, y: summary.threshold_sweep.map((d) => d.f1), name: 'F1 Score', type: 'scatter', mode: 'lines', line: { color: COLORS.amber, width: 2.2 } },
    ];
  }, [summary]);

  const cmTrace = useMemo(() => [{
    z: [[fullStats.tn, fullStats.fp], [fullStats.fn, fullStats.tp]],
    x: ['Pred. Nominal', 'Pred. Alert'],
    y: ['Actual Nominal', 'Actual Alert'],
    type: 'heatmap',
    colorscale: [[0, '#111827'], [0.45, '#1D4E6B'], [1, COLORS.teal]],
    showscale: false,
    text: [[`TN<br>${fullStats.tn}`, `FP<br>${fullStats.fp}`], [`FN<br>${fullStats.fn}`, `TP<br>${fullStats.tp}`]],
    texttemplate: '%{text}',
    textfont: { color: '#F8FAFC', size: 15 },
    hovertemplate: '%{y} / %{x}: %{z}<extra></extra>',
  }], [fullStats]);

  const pcaScreeTraces = useMemo(() => ([
    {
      x: summary.pca_variance.components.map((c) => `PC${c}`),
      y: summary.pca_variance.individual_pct,
      type: 'bar',
      name: 'Individual %',
      marker: { color: COLORS.sky },
      yaxis: 'y',
    },
    {
      x: summary.pca_variance.components.map((c) => `PC${c}`),
      y: summary.pca_variance.cumulative_pct,
      type: 'scatter',
      mode: 'lines+markers',
      name: 'Cumulative %',
      line: { color: COLORS.teal, width: 2.4 },
      marker: { size: 5 },
      yaxis: 'y2',
    },
  ]), [summary]);

  // --- Alert Timeline Scatter ---
  const timelineTraces = useMemo(() => {
    return availableChannels.map((ch, idx) => {
      const sub = filteredSegments.filter((s) => s.channel === ch.id);
      if (!sub.length) return null;
      return {
        x: sub.map((s) => s.start_time),
        y: sub.map((s) => s.scores?.final_score_0_100 ?? 0),
        customdata: sub.map((s) => s.segment_id),
        type: 'scatter',
        mode: 'markers',
        name: ch.label,
        marker: {
          color: CHANNEL_COLORS[idx % CHANNEL_COLORS.length],
          size: sub.map((s) => ((s.scores?.final_score_0_100 ?? 0) >= threshold ? 11 : 6.5)),
          symbol: sub.map((s) => ((s.scores?.final_score_0_100 ?? 0) >= threshold ? 'diamond' : 'circle')),
          line: {
            color: sub.map((s) => ((s.scores?.final_score_0_100 ?? 0) >= threshold ? COLORS.alert : 'rgba(255,255,255,0.2)')),
            width: sub.map((s) => ((s.scores?.final_score_0_100 ?? 0) >= threshold ? 1.8 : 0.5)),
          },
        },
        hovertemplate: sub.map(
          (s) =>
            `<b>Segment ${s.segment_id}</b><br>${s.channel_label}<br>${formatUtcShort(s.start_time)}<br>Score: ${(s.scores?.final_score_0_100 ?? 0).toFixed(1)}/100${
              analystView ? `<br>Outcome: ${computeOutcomeTag(s.label, (s.scores?.final_score_0_100 ?? 0) >= threshold)}` : ''
            }<extra></extra>`
        ),
      };
    }).filter(Boolean);
  }, [availableChannels, filteredSegments, threshold, analystView]);

  // --- Heatmaps ---
  const hourHeatmap = useMemo(() => computeChannelHourMatrix(filteredSegments, availableChannels, threshold, hourMode), [filteredSegments, availableChannels, threshold, hourMode]);
  const hourScale = hourMode === 'alerts'
    ? [[0, '#111827'], [0.01, '#1E3A5F'], [0.5, COLORS.amber], [1, COLORS.alert]]
    : hourMode === 'anomaly_rate'
      ? [[0, '#0F172A'], [0.35, COLORS.teal], [0.7, COLORS.amber], [1, COLORS.alert]]
      : [[0, '#0F172A'], [0.45, '#1E4E6E'], [0.8, COLORS.sky], [1, COLORS.amber]];

  const chModelData = summary.heatmaps.channel_model_aucpr;
  const chModelZ = chModelData.map((r) => r.values);
  const chModelLabels = chModelData.map((r) => `${r.label} (n=${r.n})`);
  const modelColLabels = summary.model_cols.map((c) => summary.model_labels[c]);

  const featureCorrZ = summary.heatmaps.feature_spearman[corrScope] || summary.heatmaps.feature_spearman.All;
  const corrFeats = summary.heatmaps.corr_features;

  const modelCorrZ = summary.heatmaps.model_spearman;

  const shiftData = summary.heatmaps.channel_feature_shift;
  const shiftFeats = summary.heatmaps.shift_features;

  // --- Score distribution box plots (percentile 0-100 across all 6 models) ---
  const distTraces = useMemo(() => {
    const nomX = [], nomY = [], anX = [], anY = [];
    for (const col of summary.model_cols) {
      const d = summary.score_distributions[col];
      for (const v of d.nominal) { nomX.push(d.label); nomY.push(v); }
      for (const v of d.anomalous) { anX.push(d.label); anY.push(v); }
    }
    return [
      { x: nomX, y: nomY, name: 'Nominal', type: 'box', marker: { color: COLORS.teal, size: 3 }, line: { color: COLORS.teal }, boxmean: true },
      { x: anX, y: anY, name: 'Labeled Anomaly', type: 'box', marker: { color: COLORS.alert, size: 3 }, line: { color: COLORS.alert }, boxmean: true },
    ];
  }, [summary]);

  // --- Channel alert rate bar ---
  const chRateRows = useMemo(() => {
    const rows = availableChannels.map((ch) => {
      const sub = filteredSegments.filter((s) => s.channel === ch.id);
      const alerts = sub.filter((s) => (s.scores?.final_score_0_100 ?? 0) >= threshold).length;
      const rate = sub.length ? (alerts / sub.length) * 100 : 0;
      return { ...ch, n: sub.length, alerts, rate };
    }).sort((a, b) => a.rate - b.rate);
    const rates = rows.map((r) => r.rate).sort((a, b) => a - b);
    const med = rates.length ? rates[Math.floor(rates.length / 2)] : 0;
    return { rows, med };
  }, [availableChannels, filteredSegments, threshold]);

  // --- Precision@K comparison ---
  const topkTraces = useMemo(() => {
    const ks = ['10', '20', '50'];
    return summary.model_metrics.map((m) => ({
      x: ks.map((k) => `Top ${k}`),
      y: ks.map((k) => m.topk_precision_pct[k] ?? 0),
      type: 'bar',
      name: m.label,
      marker: { color: MODEL_COLORS[m.key] || COLORS.sky },
      text: ks.map((k) => `${(m.topk_precision_pct[k] ?? 0).toFixed(0)}%`),
      textposition: 'outside',
      textfont: { size: 9 },
    }));
  }, [summary]);

  // --- Spectral, Sampling & |B| Diagnostics ---
  const diagStats = useMemo(() => {
    const alerts = filteredSegments.filter((s) => (s.scores?.final_score_0_100 ?? 0) >= threshold);
    const noms = filteredSegments.filter((s) => (s.scores?.final_score_0_100 ?? 0) < threshold);
    const medOf = (arr, key) => {
      const vals = arr.map((s) => s.features?.[key]).filter((v) => v !== null && v !== undefined && Number.isFinite(v)).sort((a, b) => a - b);
      return vals.length ? vals[Math.floor(vals.length / 2)] : null;
    };
    const nzPct = (arr, key) => {
      if (!arr.length) return 0;
      return (arr.filter((s) => (s.features?.[key] ?? 0) > 0).length / arr.length) * 100;
    };
    const magAlerts = alerts.filter((s) => s.sensor_type === 'Magnetometer');
    const magNoms = noms.filter((s) => s.sensor_type === 'Magnetometer');
    return {
      fftA: medOf(alerts, 'fft_high_frequency_ratio'),
      fftN: medOf(noms, 'fft_high_frequency_ratio'),
      hpA: medOf(alerts, 'highpass_residual_std'),
      hpN: medOf(noms, 'highpass_residual_std'),
      gapA: nzPct(alerts, 'gap_count'),
      gapN: nzPct(noms, 'gap_count'),
      dtA: nzPct(alerts, 'dt_std_s'),
      dtN: nzPct(noms, 'dt_std_s'),
      bA: medOf(magAlerts, 'overlap_B_magnitude_cv'),
      bN: medOf(magNoms, 'overlap_B_magnitude_cv'),
    };
  }, [filteredSegments, threshold]);

  // --- 2D Feature Space Scatter ---
  const scatterTraces = useMemo(() => {
    if (analystView) {
      const groups = { TP: [], FP: [], FN: [], TN: [] };
      for (const s of filteredSegments) {
        const tag = computeOutcomeTag(s.label, (s.scores?.final_score_0_100 ?? 0) >= threshold);
        groups[tag].push(s);
      }
      const meta = {
        TP: { color: COLORS.teal, sym: 'diamond', sz: 10 },
        FP: { color: COLORS.amber, sym: 'diamond-open', sz: 10 },
        FN: { color: COLORS.alert, sym: 'x', sz: 9 },
        TN: { color: COLORS.slate, sym: 'circle', sz: 6 },
      };
      return Object.entries(groups).filter(([, arr]) => arr.length).map(([tag, arr]) => ({
        x: arr.map((s) => s.features?.[scatterX]),
        y: arr.map((s) => s.features?.[scatterY]),
        customdata: arr.map((s) => s.segment_id),
        type: 'scatter',
        mode: 'markers',
        name: `${tag} (${arr.length})`,
        marker: { color: meta[tag].color, symbol: meta[tag].sym, size: meta[tag].sz, opacity: tag === 'TN' ? 0.55 : 0.95 },
        hovertemplate: arr.map((s) => `<b>Seg ${s.segment_id} (${tag})</b><br>${s.channel_label}<br>${scatterX}: ${formatSciJs(s.features?.[scatterX])}<br>${scatterY}: ${formatSciJs(s.features?.[scatterY])}<extra></extra>`),
      }));
    }
    const nom = filteredSegments.filter((s) => (s.scores?.final_score_0_100 ?? 0) < threshold);
    const al = filteredSegments.filter((s) => (s.scores?.final_score_0_100 ?? 0) >= threshold);
    return [
      {
        x: nom.map((s) => s.features?.[scatterX]),
        y: nom.map((s) => s.features?.[scatterY]),
        customdata: nom.map((s) => s.segment_id),
        type: 'scatter', mode: 'markers', name: `Nominal (${nom.length})`,
        marker: { color: COLORS.teal, size: 6, opacity: 0.6 },
      },
      {
        x: al.map((s) => s.features?.[scatterX]),
        y: al.map((s) => s.features?.[scatterY]),
        customdata: al.map((s) => s.segment_id),
        type: 'scatter', mode: 'markers', name: `Alert (${al.length})`,
        marker: { color: COLORS.alert, symbol: 'diamond', size: 10, opacity: 0.95 },
      },
    ];
  }, [filteredSegments, scatterX, scatterY, threshold, analystView]);

  // --- Investigator data ---
  const activeWf = waveforms?.[String(activeSeg?.segment_id)];
  const activeScore = activeSeg?.scores?.final_score_0_100 ?? 0;
  const activeFlagged = activeScore >= threshold;
  const activeStatus = activeFlagged ? 'ALERT' : activeScore >= threshold - 10 ? 'NEAR THRESHOLD' : 'NOMINAL';
  const activeColor = activeFlagged ? COLORS.alert : activeScore >= threshold - 10 ? COLORS.amber : COLORS.teal;
  const errThr = summary.error_thresholds?.[errorModel] ?? 5.4;

  const syncedLayout = useMemo(() => {
    const shapes = [
      { type: 'line', xref: 'paper', yref: 'y2', x0: 0, x1: 1, y0: errThr, y1: errThr, line: { color: COLORS.alert, width: 1.4, dash: 'dash' } },
    ];
    if (activeWf && activeWf.e?.[errorModel]?.length) {
      const runs = computeContiguousRuns(activeWf.t, activeWf.e[errorModel], errThr);
      for (const [t0, t1] of runs) {
        shapes.push({ type: 'rect', xref: 'x', yref: 'paper', x0: t0, x1: t1 === t0 ? new Date(new Date(t0).getTime() + 1000).toISOString() : t1, y0: 0, y1: 1, fillcolor: 'rgba(239,68,68,0.2)', line: { width: 0 }, layer: 'below' });
      }
    }
    return {
      height: 450,
      margin: { l: 68, r: 22, t: 36, b: 48 },
      grid: { rows: 2, columns: 1, pattern: 'independent', roworder: 'top to bottom' },
      xaxis: { matches: 'x2', showticklabels: false, gridcolor: 'rgba(148,163,184,0.12)' },
      xaxis2: { title: 'Timestamp (UTC)', gridcolor: 'rgba(148,163,184,0.12)' },
      yaxis: { domain: [0.55, 1], title: 'value (raw units)', exponentformat: 'e', gridcolor: 'rgba(148,163,184,0.12)' },
      yaxis2: { domain: [0, 0.45], title: 'norm. error', exponentformat: 'e', gridcolor: 'rgba(148,163,184,0.12)' },
      hovermode: 'x unified',
      showlegend: false,
      shapes,
    };
  }, [activeWf, errorModel, errThr]);

  const syncedTraces = useMemo(() => {
    if (!activeWf) return [];
    const rawE = activeWf.e?.[errorModel] || [];
    let plotE = rawE;
    if (clipError && rawE.length) {
      const fin = rawE.filter((v) => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
      if (fin.length > 5) {
        const cap = Math.max(fin[Math.floor(fin.length * 0.99)], errThr * 1.6);
        plotE = rawE.map((v) => (v !== null && Number.isFinite(v) ? Math.min(v, cap) : v));
      }
    }
    return [
      {
        x: activeWf.t, y: activeWf.v, type: 'scatter', mode: 'lines',
        name: 'value (raw units)', line: { color: COLORS.sky, width: 1.8 },
        xaxis: 'x', yaxis: 'y',
        hovertemplate: '%{x}<br>Value: %{y:.3e} raw units<extra></extra>',
      },
      {
        x: activeWf.t, y: plotE, type: 'scatter', mode: 'lines',
        name: 'normalized error', line: { color: COLORS.amber, width: 1.6 },
        fill: 'tozeroy', fillcolor: 'rgba(245,158,11,0.12)',
        xaxis: 'x2', yaxis: 'y2',
        customdata: rawE,
        hovertemplate: '%{x}<br>Exact Error: %{customdata:.3e}<extra></extra>',
      },
    ];
  }, [activeWf, errorModel, clipError, errThr]);

  const activeBandCount = activeSeg?.band_points?.[errorModel] ?? 0;
  const isRampFlagged = activeFlagged && activeBandCount === 0;

  const envTraces = useMemo(() => {
    const env = envelopes?.[activeSeg?.channel];
    if (!env || !activeWf?.v?.length) return [];
    const segT = activeWf.v.map((_, i) => i / Math.max(1, activeWf.v.length - 1));
    return [
      {
        x: [...env.t, ...[...env.t].reverse()],
        y: [...env.p90, ...[...env.p10].reverse()],
        fill: 'toself', fillcolor: 'rgba(100,116,139,0.22)', line: { color: 'transparent' },
        hoverinfo: 'skip', name: `Nominal 10–90% (n=${env.n})`,
      },
      { x: env.t, y: env.med, type: 'scatter', mode: 'lines', line: { color: COLORS.slate, dash: 'dash', width: 1.8 }, name: 'Nominal median' },
      { x: segT, y: activeWf.v, type: 'scatter', mode: 'lines', line: { color: activeColor, width: 2.3 }, name: `Segment ${activeSeg.segment_id}` },
    ];
  }, [envelopes, activeSeg, activeWf, activeColor]);

  const contribTraces = useMemo(() => {
    const list = [...(activeSeg?.top_features || [])].reverse();
    return [{
      x: list.map((f) => f.pct),
      y: list.map((f) => f.feature),
      type: 'bar',
      orientation: 'h',
      marker: {
        color: list.map((f) => (f.ratio !== null && Math.abs(f.ratio) >= 2 ? COLORS.alert : COLORS.amber)),
      },
      text: list.map((f) => (f.ratio !== null ? `${f.pct.toFixed(1)}% (${f.ratio.toFixed(1)}× ${f.ratio >= 1 ? '↑' : '↓'})` : `${f.pct.toFixed(1)}%`)),
      textposition: 'outside',
      textfont: { size: 10 },
    }];
  }, [activeSeg]);

  const downloadIncident = () => {
    if (!activeSeg) return;
    const html = buildIncidentReportHtml(
      activeSeg, activeWf, ERROR_MODEL_LABELS[errorModel] || errorModel, threshold, errThr,
      triage[activeSeg.segment_id] || 'Unreviewed',
      analystView ? computeOutcomeTag(activeSeg.label, activeFlagged) : null
    );
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `incident_report_segment_${activeSeg.segment_id}_${activeSeg.channel}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyDemoStep = (stepIdx) => {
    const c = summary.guided_demo[stepIdx];
    if (!c) return;
    setDemoActive(true);
    setDemoStep(stepIdx);
    if (c.force_analyst) setAnalystView(true);
    jumpToSegment(c.segment_id);
  };

  return (
    <div className="space-y-4">
      {/* ================================================================= */}
      {/* SECTION 01: MULTI-MODEL INTELLIGENCE CONSOLE                      */}
      {/* ================================================================= */}
      <section id="ops-models" className="scroll-mt-20 py-10">
        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-line pt-6 mb-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-fg-muted">01 / ESA OPS-SAT-AD · MULTI-MODEL SUITE</p>
            <h2 className="mt-2 font-display text-4xl md:text-5xl">Spacecraft Anomaly Intelligence</h2>
            <p className="mt-2 max-w-3xl font-sans text-sm text-fg-muted">
              Read-only interactive console comparing all exported models ({summary.model_cols.length} scores) across {summary.test_segments} test segments and {summary.channels.length} channels.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider"
              style={{
                borderColor: stats.alerts > 0 ? COLORS.alert : COLORS.teal,
                backgroundColor: stats.alerts > 0 ? 'rgba(239,68,68,0.14)' : 'rgba(20,184,166,0.14)',
                color: stats.alerts > 0 ? '#FCA5A5' : '#5EEAD4',
              }}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: stats.alerts > 0 ? COLORS.alert : COLORS.teal }} />
              {stats.alerts > 0 ? `${stats.alerts} active alert${stats.alerts !== 1 ? 's' : ''}` : 'All nominal'}
            </span>
            <button
              type="button"
              onClick={() => applyDemoStep(0)}
              className="border border-inv-bg bg-inv-bg px-4 py-2 font-mono text-xs uppercase text-inv-fg hover:opacity-90"
            >
              Guided demo
            </button>
          </div>
        </div>

        {/* Interactive Global Controls */}
        <div className="mb-6 grid grid-cols-1 gap-3 border border-line bg-surface p-4 md:grid-cols-12 md:items-end">
          <label className="md:col-span-3 font-mono text-[11px] uppercase text-fg-muted">
            Alert threshold: <strong className="text-fg">{threshold.toFixed(1)} / 100</strong>
            <input
              type="range" min="0" max="100" step="0.5" value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="mt-2 block w-full accent-sky-400"
            />
          </label>
          <label className="md:col-span-2 font-mono text-[11px] uppercase text-fg-muted">
            Sensor type
            <select value={sensorType} onChange={(e) => setSensorType(e.target.value)}
              className="mt-1 block w-full border border-line bg-bg px-2.5 py-2 font-mono text-xs text-fg">
              <option value="All">All Sensors</option>
              <option value="Magnetometer">Magnetometer</option>
              <option value="Photodiode">Photodiode</option>
            </select>
          </label>
          <label className="md:col-span-2 font-mono text-[11px] uppercase text-fg-muted">
            Channel
            <select value={selectedChannel} onChange={(e) => setSelectedChannel(e.target.value)}
              className="mt-1 block w-full border border-line bg-bg px-2.5 py-2 font-mono text-xs text-fg">
              <option value="ALL">All ({availableChannels.length})</option>
              {availableChannels.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label className="md:col-span-2 font-mono text-[11px] uppercase text-fg-muted">
            Search segment ID
            <input value={searchId} onChange={(e) => setSearchId(e.target.value)} placeholder="e.g. 235"
              className="mt-1 block w-full border border-line bg-bg px-2.5 py-2 font-mono text-xs text-fg" />
          </label>
          <div className="md:col-span-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAnalystView((v) => !v)}
              className={`border px-3 py-2 font-mono text-[11px] uppercase ${analystView ? 'border-sky-400 bg-sky-500/20 text-sky-300' : 'border-line text-fg-muted'}`}
            >
              {analystView ? 'Analyst View' : 'Operator View'}
            </button>
            <button
              type="button"
              onClick={() => { setThreshold(summary.default_threshold); setSensorType('All'); setSelectedChannel('ALL'); setSearchId(''); setAnalystView(false); setDemoActive(false); }}
              className="border border-line px-3 py-2 font-mono text-[11px] uppercase text-fg-muted hover:text-fg"
            >
              Reset
            </button>
          </div>
          <div className="md:col-span-12 flex flex-wrap items-center justify-between border-t border-line pt-2 font-mono text-[11px] text-fg-muted">
            <span>{stats.total} of {summary.test_segments} segments match · {stats.alerts} flagged at threshold ≥ {threshold.toFixed(1)}</span>
            <span>{analystView ? 'Ground-truth labels & TP/FP/FN tags visible' : 'Operator mode: labels hidden'}</span>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-5">
          <KpiCard label="Segments in View" value={stats.total} sub="Held-out test split" />
          <KpiCard label="Active Alerts" value={stats.alerts} sub={`Rate ${stats.total ? ((stats.alerts / stats.total) * 100).toFixed(1) : 0}%`} accent={stats.alerts > 0 ? COLORS.alert : COLORS.teal} />
          <KpiCard label="Best Single Model" value={bestModel.auc_pr.toFixed(3)} sub={`${bestModel.label} · AUC-PR`} accent={COLORS.teal} />
          <KpiCard label="Blended Ensemble" value={ensembleModel?.auc_pr.toFixed(3) ?? '—'} sub={`ROC-AUC ${ensembleModel?.roc_auc.toFixed(3) ?? '—'}`} accent={COLORS.sky} />
          <KpiCard label="Chance Baseline" value={summary.prevalence.toFixed(3)} sub={`${summary.positive_count}/${summary.test_segments} labeled`} />
        </div>
        {analystView && (
          <div className="mt-px grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
            <KpiCard label="Precision (Live)" value={stats.precision.toFixed(3)} sub={`${stats.tp} TP / ${stats.tp + stats.fp} flagged`} accent={COLORS.sky} />
            <KpiCard label="Recall (Live)" value={stats.recall.toFixed(3)} sub={`${stats.tp} TP / ${stats.tp + stats.fn} labeled`} accent={COLORS.teal} />
            <KpiCard label="F1 Score (Live)" value={stats.f1.toFixed(3)} sub={`Accuracy ${(stats.accuracy * 100).toFixed(1)}%`} />
            <KpiCard label="False Alarms (Live)" value={stats.fp} sub={`${stats.fn} missed (FN)`} accent={stats.fp > 0 ? COLORS.amber : COLORS.teal} />
          </div>
        )}

        {/* Model Decision Cards */}
        <h3 className="mt-8 mb-3 font-mono text-xs uppercase tracking-[0.14em] text-fg-muted">Model Decisions &amp; Benchmark (Test Split)</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {summary.model_metrics.map((m) => {
            const accent = MODEL_COLORS[m.key] || COLORS.sky;
            return (
              <div key={m.key} className="border border-line bg-surface p-4" style={{ borderLeft: `3px solid ${accent}` }}>
                <div className="flex items-start justify-between gap-2">
                  <strong className="font-mono text-sm">{m.label}</strong>
                  <span className="rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase" style={{ borderColor: accent, color: accent }}>
                    {m.decision}
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-3">
                  <span className="font-display text-3xl tabular">{m.auc_pr.toFixed(3)}</span>
                  <span className="font-mono text-[11px] text-fg-muted">
                    AUC-PR · 95% CI [{m.auc_pr_ci95[0].toFixed(3)}, {m.auc_pr_ci95[1].toFixed(3)}]
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-fg-muted">
                  ROC-AUC {m.roc_auc.toFixed(3)} · F1 {m.f1.toFixed(3)} · P {m.precision.toFixed(3)} · R {m.recall.toFixed(3)} · {m.operating_point}
                </p>
                <p className="mt-2 font-sans text-xs text-fg-muted">{m.note}</p>
              </div>
            );
          })}
        </div>

        {/* 2x2 Evaluation Plots */}
        <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="border border-line bg-surface p-4">
            <p className="font-mono text-xs uppercase text-fg-muted">Precision–Recall Curves (All Models)</p>
            <ThemedPlot theme={theme} data={prTraces} layout={{ xaxis: { title: 'Recall', range: [0, 1.02] }, yaxis: { title: 'Precision', range: [0, 1.04] }, legend: { x: 0.99, y: 0.99, xanchor: 'right', yanchor: 'top' } }} />
          </div>
          <div className="border border-line bg-surface p-4">
            <p className="font-mono text-xs uppercase text-fg-muted">ROC Curves (All Models)</p>
            <ThemedPlot theme={theme} data={rocTraces} layout={{ xaxis: { title: 'False Positive Rate', range: [0, 1.02] }, yaxis: { title: 'True Positive Rate', range: [0, 1.04] }, legend: { x: 0.99, y: 0.02, xanchor: 'right', yanchor: 'bottom' } }} />
          </div>
          <div className="border border-line bg-surface p-4">
            <p className="font-mono text-xs uppercase text-fg-muted">Threshold Sweep (Ensemble 0–100) — Live Cursor at {threshold.toFixed(1)}</p>
            <ThemedPlot theme={theme} data={sweepTraces} layout={{
              xaxis: { title: 'Alert Threshold (0–100)', range: [0, 100] },
              yaxis: { title: 'Metric Score', range: [0, 1.04] },
              shapes: [{ type: 'line', x0: threshold, x1: threshold, y0: 0, y1: 1, line: { color: COLORS.alert, dash: 'dash', width: 1.8 } }],
              legend: { orientation: 'h', y: 1.12 },
            }} />
          </div>
          <div className="border border-line bg-surface p-4">
            <p className="font-mono text-xs uppercase text-fg-muted">Live Confusion Matrix (Full Test Split · Threshold {threshold.toFixed(1)})</p>
            <ThemedPlot theme={theme} data={cmTrace} layout={{ yaxis: { autorange: 'reversed' }, margin: { l: 110, r: 22, t: 30, b: 40 } }} />
          </div>
        </div>

        {/* PCA Variance Scree */}
        <div className="mt-4 border border-line bg-surface p-4">
          <p className="font-mono text-xs uppercase text-fg-muted">
            PCA Explained Variance Scree ({summary.pca_variance.components.length} Components · {summary.pca_variance.cumulative_pct.at(-1).toFixed(1)}% Cumulative Variance Retained)
          </p>
          <ThemedPlot theme={theme} height={290} data={pcaScreeTraces} layout={{
            yaxis: { title: 'Individual %' },
            yaxis2: { title: 'Cumulative %', overlaying: 'y', side: 'right', range: [0, 105], showgrid: false },
            legend: { orientation: 'h', y: 1.14 },
          }} />
        </div>

        {/* Alert Timeline */}
        <div className="mt-6 border border-line bg-surface p-4">
          <p className="font-mono text-xs uppercase text-fg-muted">Alert Timeline (UTC) — Click any dot to open in Segment Investigator</p>
          <ThemedPlot
            theme={theme}
            height={360}
            data={timelineTraces}
            onClick={(ev) => {
              const sid = ev?.points?.[0]?.customdata;
              if (sid !== undefined) jumpToSegment(sid);
            }}
            layout={{
              xaxis: { title: 'Segment Start Time (UTC)' },
              yaxis: { title: 'Ensemble Anomaly Score (0–100)', range: [0, 105] },
              shapes: [
                { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: threshold, y1: threshold, line: { color: COLORS.alert, dash: 'dash', width: 1.7 } },
                { type: 'rect', xref: 'paper', x0: 0, x1: 1, y0: Math.max(0, threshold - 10), y1: threshold, fillcolor: 'rgba(245,158,11,0.10)', line: { width: 0 }, layer: 'below' },
              ],
              legend: { orientation: 'h', y: 1.16 },
              margin: { l: 58, r: 22, t: 62, b: 48 },
            }}
          />
        </div>

        {/* Alert Queue Table */}
        <div className="mt-6 border border-line bg-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-mono text-xs">
              <span className="uppercase text-fg-muted">Alert Queue ({queueRows.length})</span>
              <button onClick={() => setQueueScope('alerts')} className={`border px-2.5 py-1 ${queueScope === 'alerts' ? 'border-inv-bg bg-inv-bg text-inv-fg' : 'border-line text-fg-muted'}`}>Active Alerts</button>
              <button onClick={() => setQueueScope('all')} className={`border px-2.5 py-1 ${queueScope === 'all' ? 'border-inv-bg bg-inv-bg text-inv-fg' : 'border-line text-fg-muted'}`}>All Filtered</button>
            </div>
            <button onClick={downloadQueueCsv} className="border border-line px-3 py-1.5 font-mono text-[11px] uppercase hover:bg-inv-bg hover:text-inv-fg">
              Export Queue CSV
            </button>
          </div>
          <div className="max-h-96 overflow-auto border border-line">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="sticky top-0 bg-bg text-fg-muted">
                <tr>
                  <th className="p-2.5">Segment</th>
                  <th className="p-2.5">Channel</th>
                  <th className="p-2.5">Start (UTC)</th>
                  <th className="p-2.5 w-36">Score</th>
                  {analystView && <th className="p-2.5">Outcome</th>}
                  <th className="p-2.5">Triage</th>
                  <th className="p-2.5">Top-3 Features</th>
                  <th className="p-2.5">Alert Summary</th>
                  <th className="p-2.5">Action</th>
                </tr>
              </thead>
              <tbody>
                {queueRows.slice(0, 60).map((s) => {
                  const sc = s.scores?.final_score_0_100 ?? 0;
                  const fl = sc >= threshold;
                  const barClr = fl ? COLORS.alert : sc >= threshold - 10 ? COLORS.amber : COLORS.teal;
                  return (
                    <tr key={s.segment_id} className="border-t border-line hover:bg-bg/60">
                      <td className="p-2.5 font-bold">{s.segment_id}</td>
                      <td className="p-2.5 whitespace-nowrap">{s.channel_label}</td>
                      <td className="p-2.5 whitespace-nowrap text-fg-muted">{formatUtcShort(s.start_time)}</td>
                      <td className="p-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 bg-line overflow-hidden rounded-sm">
                            <div className="h-full" style={{ width: `${Math.min(100, sc)}%`, backgroundColor: barClr }} />
                          </div>
                          <span className="w-9 text-right tabular">{sc.toFixed(1)}</span>
                        </div>
                      </td>
                      {analystView && <td className="p-2.5 font-bold">{computeOutcomeTag(s.label, fl)}</td>}
                      <td className="p-2.5 text-fg-muted">{triage[s.segment_id] || 'Unreviewed'}</td>
                      <td className="p-2.5 text-fg-muted max-w-[180px] truncate">{(s.top_features || []).slice(0, 3).map((f) => f.feature).join(', ')}</td>
                      <td className="p-2.5 max-w-[260px] text-fg-muted leading-snug">{s.alert_text}</td>
                      <td className="p-2.5">
                        <button onClick={() => jumpToSegment(s.segment_id)} className="underline text-sky-400">Inspect</button>
                      </td>
                    </tr>
                  );
                })}
                {queueRows.length === 0 && (
                  <tr><td colSpan={analystView ? 9 : 8} className="p-6 text-center text-fg-muted">All nominal — zero active alerts at threshold {threshold.toFixed(1)}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 02: HEATMAPS & DEEP DATA VISUALIZATIONS                   */}
      {/* ================================================================= */}
      <section id="ops-heatmaps" className="scroll-mt-20 py-10">
        <SectionHeading number="02" eyebrow="VISUAL INTELLIGENCE" title="Heatmaps &amp; Model Diagnostics">
          Comprehensive correlation matrices, channel-by-model performance heatmaps, anomaly feature-shift maps, score distributions, and interactive 2D feature space exploration.
        </SectionHeading>

        {/* Row 1: Channel x Hour Heatmap + Channel x Model AUC-PR Heatmap */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="border border-line bg-surface p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-xs uppercase text-fg-muted">Channel × Hour-of-Day (UTC)</p>
              <select value={hourMode} onChange={(e) => setHourMode(e.target.value)}
                className="border border-line bg-bg px-2 py-1 font-mono text-[11px] text-fg">
                <option value="alerts">Active Alert Counts</option>
                <option value="mean_score">Mean Ensemble Score</option>
                <option value="mean_pca_pct">Mean PCA Percentile</option>
                <option value="anomaly_rate">Anomaly Rate % (Labels)</option>
              </select>
            </div>
            <ThemedPlot theme={theme} height={340} data={[{
              z: hourHeatmap.z,
              x: hourHeatmap.hours.map((h) => `${String(h).padStart(2, '0')}`),
              y: availableChannels.map((c) => c.label),
              type: 'heatmap',
              colorscale: hourScale,
              hovertemplate: '<b>%{y}</b><br>Hour %{x}:00 UTC<br>Value: %{z}<extra></extra>',
            }]} layout={{ xaxis: { title: 'Hour of Day (UTC)', dtick: 2 }, margin: { l: 165, r: 22, t: 24, b: 46 } }} />
          </div>

          <div className="border border-line bg-surface p-4">
            <p className="mb-2 font-mono text-xs uppercase text-fg-muted">Channel × Model AUC-PR Matrix</p>
            <ThemedPlot theme={theme} height={340} data={[{
              z: chModelZ,
              x: modelColLabels,
              y: chModelLabels,
              type: 'heatmap',
              zmin: 0, zmax: 1,
              colorscale: [[0, '#111827'], [0.4, '#1E4D6B'], [0.75, COLORS.teal], [1, '#5EEAD4']],
              text: chModelZ.map((r) => r.map((v) => (v === null ? '—' : v.toFixed(2)))),
              texttemplate: '%{text}',
              textfont: { size: 10, color: '#F8FAFC' },
              hovertemplate: '<b>%{y}</b><br>%{x}: AUC-PR %{z:.3f}<extra></extra>',
            }]} layout={{ xaxis: { tickangle: -20 }, margin: { l: 195, r: 22, t: 24, b: 64 } }} />
          </div>
        </div>

        {/* Row 2: Feature Spearman Heatmap + Model-to-Model Correlation */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7 border border-line bg-surface p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-xs uppercase text-fg-muted">Spearman Feature Correlation Heatmap (14 Key Features)</p>
              <select value={corrScope} onChange={(e) => setCorrScope(e.target.value)}
                className="border border-line bg-bg px-2 py-1 font-mono text-[11px] text-fg">
                <option value="All">All Channels</option>
                <option value="Magnetometer">Magnetometer Only</option>
                <option value="Photodiode">Photodiode Only</option>
              </select>
            </div>
            <ThemedPlot theme={theme} height={430} data={[{
              z: featureCorrZ,
              x: corrFeats,
              y: corrFeats,
              type: 'heatmap',
              zmin: -1, zmax: 1,
              colorscale: [[0, COLORS.sky], [0.5, '#111827'], [1, COLORS.alert]],
              hovertemplate: '%{x} × %{y}<br>Spearman ρ = %{z:.2f}<extra></extra>',
            }]} layout={{ xaxis: { tickangle: -38, tickfont: { size: 9 } }, yaxis: { autorange: 'reversed', tickfont: { size: 9 } }, margin: { l: 165, r: 20, t: 20, b: 120 } }} />
          </div>

          <div className="lg:col-span-5 border border-line bg-surface p-4">
            <p className="mb-2 font-mono text-xs uppercase text-fg-muted">Model-to-Model Rank Correlation (Spearman ρ)</p>
            <ThemedPlot theme={theme} height={430} data={[{
              z: modelCorrZ,
              x: modelColLabels,
              y: modelColLabels,
              type: 'heatmap',
              zmin: 0, zmax: 1,
              colorscale: [[0, '#111827'], [0.5, '#2563EB'], [1, COLORS.teal]],
              text: modelCorrZ.map((r) => r.map((v) => v.toFixed(2))),
              texttemplate: '%{text}',
              textfont: { size: 11, color: '#F8FAFC' },
              hovertemplate: '%{x} × %{y}<br>ρ = %{z:.3f}<extra></extra>',
            }]} layout={{ xaxis: { tickangle: -25 }, yaxis: { autorange: 'reversed' }, margin: { l: 115, r: 20, t: 20, b: 90 } }} />
          </div>
        </div>

        {/* Row 3: Channel x Feature Anomaly Shift (log2 fold change) */}
        <div className="mt-4 border border-line bg-surface p-4">
          <p className="mb-2 font-mono text-xs uppercase text-fg-muted">
            Anomaly Feature-Shift Heatmap (log₂ Fold-Change: Labeled Anomaly Median vs Nominal Median)
          </p>
          <ThemedPlot theme={theme} height={350} data={[{
            z: shiftData.map((r) => r.values),
            x: shiftFeats,
            y: shiftData.map((r) => r.label),
            type: 'heatmap',
            zmin: -4, zmax: 4,
            colorscale: [[0, COLORS.sky], [0.5, '#0F172A'], [1, COLORS.alert]],
            hovertemplate: '<b>%{y}</b><br>%{x}: %{z:+.2f} log₂<extra></extra>',
          }]} layout={{ xaxis: { tickangle: -32, tickfont: { size: 9 } }, margin: { l: 170, r: 22, t: 20, b: 110 } }} />
        </div>

        {/* Row 4: Score Distributions + Precision@K */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="border border-line bg-surface p-4">
            <p className="font-mono text-xs uppercase text-fg-muted">Score Distributions: Nominal vs Labeled Anomaly (Percentile 0–100)</p>
            <ThemedPlot theme={theme} height={360} data={distTraces} layout={{ boxmode: 'group', yaxis: { title: 'Test Percentile (0–100)', range: [0, 105] }, legend: { orientation: 'h', y: 1.12 } }} />
          </div>
          <div className="border border-line bg-surface p-4">
            <p className="font-mono text-xs uppercase text-fg-muted">Alert-Queue Precision@K Across All Models (vs Base Rate {(summary.prevalence * 100).toFixed(1)}%)</p>
            <ThemedPlot theme={theme} height={360} data={topkTraces} layout={{
              barmode: 'group',
              yaxis: { title: 'Precision (%)', range: [0, 118] },
              shapes: [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: summary.prevalence * 100, y1: summary.prevalence * 100, line: { color: COLORS.slate, dash: 'dash', width: 1.5 } }],
              legend: { orientation: 'h', y: 1.18 },
            }} />
          </div>
        </div>

        {/* Row 5: Alert Rate by Channel + 2D Feature Space Explorer */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 border border-line bg-surface p-4">
            <p className="font-mono text-xs uppercase text-fg-muted">Alert Rate by Channel vs Median ({chRateRows.med.toFixed(1)}%)</p>
            <ThemedPlot theme={theme} height={360} data={[{
              x: chRateRows.rows.map((r) => r.rate),
              y: chRateRows.rows.map((r) => r.label),
              type: 'bar',
              orientation: 'h',
              marker: { color: chRateRows.rows.map((r) => (r.rate > chRateRows.med ? COLORS.alert : COLORS.teal)) },
              text: chRateRows.rows.map((r) => `${r.rate.toFixed(1)}% (${r.alerts}/${r.n})`),
              textposition: 'outside',
              textfont: { size: 10 },
            }]} layout={{
              xaxis: { title: 'Alert Rate (%)', range: [0, Math.max(...chRateRows.rows.map((r) => r.rate), 5) * 1.38] },
              shapes: [{ type: 'line', x0: chRateRows.med, x1: chRateRows.med, yref: 'paper', y0: 0, y1: 1, line: { color: COLORS.slate, dash: 'dash', width: 1.4 } }],
              margin: { l: 165, r: 28, t: 24, b: 44 },
            }} />
          </div>
          <div className="lg:col-span-7 border border-line bg-surface p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-xs uppercase text-fg-muted">2D Feature Space Explorer (Click any point to inspect)</p>
              <div className="flex flex-wrap gap-2">
                <select value={scatterX} onChange={(e) => setScatterX(e.target.value)} className="border border-line bg-bg px-2 py-1 font-mono text-[10px] text-fg">
                  {corrFeats.map((f) => <option key={f} value={f}>X: {f}</option>)}
                </select>
                <select value={scatterY} onChange={(e) => setScatterY(e.target.value)} className="border border-line bg-bg px-2 py-1 font-mono text-[10px] text-fg">
                  {corrFeats.map((f) => <option key={f} value={f}>Y: {f}</option>)}
                </select>
              </div>
            </div>
            <ThemedPlot theme={theme} height={360} data={scatterTraces}
              onClick={(ev) => { const sid = ev?.points?.[0]?.customdata; if (sid !== undefined) jumpToSegment(sid); }}
              layout={{ xaxis: { title: scatterX, exponentformat: 'e' }, yaxis: { title: scatterY, exponentformat: 'e' }, legend: { orientation: 'h', y: 1.12 } }} />
          </div>
        </div>

        {/* Live Data Insights Strip */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="border border-line bg-surface p-4" style={{ borderTop: `3px solid ${COLORS.alert}` }}>
            <p className="font-mono text-[10px] uppercase text-fg-muted">Spectral Separation</p>
            <p className="mt-1 font-display text-3xl tabular">
              {diagStats.fftA !== null && diagStats.fftN ? `${(diagStats.fftA / diagStats.fftN).toFixed(1)}×` : '—'}
            </p>
            <p className="mt-1 font-sans text-xs text-fg-muted">Higher median high-frequency FFT energy in flagged alerts vs nominal.</p>
          </div>
          <div className="border border-line bg-surface p-4" style={{ borderTop: `3px solid ${COLORS.amber}` }}>
            <p className="font-mono text-[10px] uppercase text-fg-muted">Noise-Floor Ratio</p>
            <p className="mt-1 font-display text-3xl tabular">
              {diagStats.hpA !== null && diagStats.hpN ? `${(diagStats.hpA / diagStats.hpN).toFixed(1)}×` : '—'}
            </p>
            <p className="mt-1 font-sans text-xs text-fg-muted">Higher median high-pass residual std in flagged segments.</p>
          </div>
          <div className="border border-line bg-surface p-4" style={{ borderTop: `3px solid ${COLORS.sky}` }}>
            <p className="font-mono text-[10px] uppercase text-fg-muted">Sampling Gaps (&gt; 0)</p>
            <p className="mt-1 font-display text-3xl tabular">{diagStats.gapA.toFixed(1)}% <span className="text-lg text-fg-muted">vs {diagStats.gapN.toFixed(1)}%</span></p>
            <p className="mt-1 font-sans text-xs text-fg-muted">Alert vs nominal segments containing timestamp gaps (`dt_std_s`: {diagStats.dtA.toFixed(1)}% vs {diagStats.dtN.toFixed(1)}%).</p>
          </div>
          <div className="border border-line bg-surface p-4" style={{ borderTop: `3px solid ${COLORS.teal}` }}>
            <p className="font-mono text-[10px] uppercase text-fg-muted">Magnetometer |B| CV</p>
            <p className="mt-1 font-display text-3xl tabular">
              {diagStats.bA !== null && diagStats.bN ? `${(diagStats.bA / diagStats.bN).toFixed(1)}×` : '—'}
            </p>
            <p className="mt-1 font-sans text-xs text-fg-muted">Median `overlap_B_magnitude_cv` flagged ({formatSciJs(diagStats.bA)}) vs nominal ({formatSciJs(diagStats.bN)}).</p>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 03: SEGMENT INVESTIGATOR                                  */}
      {/* ================================================================= */}
      {activeSeg && (
        <section id="ops-inspector" className="scroll-mt-20 py-10">
          <SectionHeading number="03" eyebrow="DEEP INSPECTION" title="Segment Investigator">
            Synced raw telemetry and per-timestep localizer error bands, exact PCA residual attribution, nominal-train 10–90% envelope comparison, triage controls, and HTML incident report export.
          </SectionHeading>

          {/* Guided Demo banner */}
          {demoActive && summary.guided_demo?.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border border-sky-400/50 bg-sky-500/10 p-4">
              <div>
                <p className="font-mono text-[11px] uppercase text-sky-300">Guided Demo · Step {demoStep + 1} of {summary.guided_demo.length} · {summary.guided_demo[demoStep].title}</p>
                <p className="mt-1 font-sans text-sm">{summary.guided_demo[demoStep].caption}</p>
              </div>
              <div className="flex gap-2 font-mono text-xs">
                <button disabled={demoStep === 0} onClick={() => applyDemoStep(demoStep - 1)} className="border border-line px-3 py-1.5 disabled:opacity-40">← Prev case</button>
                <button disabled={demoStep >= summary.guided_demo.length - 1} onClick={() => applyDemoStep(demoStep + 1)} className="border border-line px-3 py-1.5 disabled:opacity-40">Next case →</button>
                <button onClick={() => setDemoActive(false)} className="border border-line px-3 py-1.5 text-fg-muted">Exit</button>
              </div>
            </div>
          )}

          {/* Selector + Prev/Next */}
          <div className="mb-4 flex flex-wrap items-center gap-2 border border-line bg-surface p-3">
            <button onClick={() => {
              const i = alertIds.indexOf(activeSeg.segment_id);
              if (i > 0) setSelectedSegId(alertIds[i - 1]);
            }} className="border border-line px-3 py-2 font-mono text-xs">← Previous</button>
            <select value={activeSeg.segment_id} onChange={(e) => setSelectedSegId(Number(e.target.value))}
              className="min-w-60 flex-1 border border-line bg-bg px-3 py-2 font-mono text-xs text-fg">
              {[...segments].sort((a, b) => (b.scores?.final_score_0_100 ?? 0) - (a.scores?.final_score_0_100 ?? 0)).map((s) => (
                <option key={s.segment_id} value={s.segment_id}>
                  Seg {s.segment_id} · {s.channel_label} · Score {(s.scores?.final_score_0_100 ?? 0).toFixed(1)} · PCA {(s.percentiles?.pca_score ?? 0).toFixed(0)}th
                </option>
              ))}
            </select>
            <button onClick={() => {
              const i = alertIds.indexOf(activeSeg.segment_id);
              if (i >= 0 && i < alertIds.length - 1) setSelectedSegId(alertIds[i + 1]);
              else if (alertIds.length) setSelectedSegId(alertIds[0]);
            }} className="border border-line px-3 py-2 font-mono text-xs">Next →</button>
            <select value={errorModel} onChange={(e) => setErrorModel(e.target.value)}
              className="border border-line bg-bg px-3 py-2 font-mono text-xs text-fg">
              {summary.error_models.map((m) => <option key={m} value={m}>Localizer: {ERROR_MODEL_LABELS[m] || m}</option>)}
            </select>
            <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-fg-muted px-2">
              <input type="checkbox" checked={clipError} onChange={(e) => setClipError(e.target.checked)} />
              Cap p99 error axis
            </label>
          </div>

          {/* Header Card + Gauge */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-8 border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-3xl">Segment {activeSeg.segment_id}</h3>
                <span className="rounded-full border px-3 py-0.5 font-mono text-[11px] font-bold" style={{ borderColor: activeColor, color: activeColor }}>{activeStatus}</span>
                {analystView && (
                  <span className="rounded-full border border-line px-2.5 py-0.5 font-mono text-[11px]">
                    {computeOutcomeTag(activeSeg.label, activeFlagged)}
                  </span>
                )}
                <span className="rounded-full border border-line px-2.5 py-0.5 font-mono text-[11px] text-fg-muted">
                  Triage: {triage[activeSeg.segment_id] || 'Unreviewed'}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
                <div><span className="block text-[10px] uppercase text-fg-muted">Channel</span>{activeSeg.channel_label}</div>
                <div><span className="block text-[10px] uppercase text-fg-muted">Start UTC</span>{formatUtcShort(activeSeg.start_time)}</div>
                <div><span className="block text-[10px] uppercase text-fg-muted">Duration / Samples</span>{activeSeg.duration_s} s / {activeSeg.n_samples}</div>
                <div><span className="block text-[10px] uppercase text-fg-muted">Primary Driver</span>{activeSeg.driver_model_label}</div>
              </div>
              <p className="mt-4 border-l-2 bg-bg/60 p-3 font-sans text-sm" style={{ borderColor: activeColor }}>{activeSeg.alert_text}</p>
              <div className="mt-4 flex flex-wrap gap-2 font-mono text-xs">
                <button onClick={() => setTriage((t) => ({ ...t, [activeSeg.segment_id]: 'Acknowledged' }))} className="border border-line px-3 py-1.5 hover:bg-inv-bg hover:text-inv-fg">Acknowledge</button>
                <button onClick={() => setTriage((t) => ({ ...t, [activeSeg.segment_id]: 'False alarm' }))} className="border border-line px-3 py-1.5 hover:bg-inv-bg hover:text-inv-fg">Mark false alarm</button>
                <button onClick={() => setTriage((t) => ({ ...t, [activeSeg.segment_id]: 'Escalated' }))} className="border border-line px-3 py-1.5 hover:bg-inv-bg hover:text-inv-fg">Escalate</button>
                <button onClick={downloadIncident} className="ml-auto border border-inv-bg bg-inv-bg px-4 py-1.5 uppercase text-inv-fg">Download incident report</button>
              </div>
            </div>
            <div className="lg:col-span-4 border border-line bg-surface p-2">
              <ThemedPlot theme={theme} height={215} data={[{
                type: 'indicator', mode: 'gauge+number', value: activeScore,
                number: { suffix: '/100', font: { size: 22 } },
                gauge: {
                  axis: { range: [0, 100] },
                  bar: { color: activeColor },
                  steps: [
                    { range: [0, Math.max(0, threshold - 10)], color: 'rgba(20,184,166,0.16)' },
                    { range: [Math.max(0, threshold - 10), threshold], color: 'rgba(245,158,11,0.18)' },
                    { range: [threshold, 100], color: 'rgba(239,68,68,0.2)' },
                  ],
                  threshold: { line: { color: COLORS.alert, width: 3 }, value: threshold },
                },
              }]} layout={{ margin: { l: 22, r: 22, t: 24, b: 10 } }} />
            </div>
          </div>

          {/* Synced Stacked Waveform + Error Plot */}
          <div className="mt-4 border border-line bg-surface p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-xs uppercase text-fg-muted">
                Synced Raw Telemetry &amp; Normalized Error — {ERROR_MODEL_LABELS[errorModel]} (band thr {errThr})
              </p>
              {isRampFlagged && (
                <span className="border border-amber-400 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] text-amber-300">
                  Flagged by PCA profile (whole-segment shape)
                </span>
              )}
            </div>
            {wfLoading && !activeWf ? (
              <p className="py-10 text-center font-mono text-xs text-fg-muted">Loading waveform archive…</p>
            ) : (
              <ThemedPlot theme={theme} height={450} data={syncedTraces} layout={syncedLayout} />
            )}
          </div>

          {/* Contributors + Envelope Overlay + Per-Model Percentiles */}
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-6 border border-line bg-surface p-4">
              <p className="font-mono text-xs uppercase text-fg-muted">Top-5 PCA Residual Contributors (% of Total)</p>
              <ThemedPlot theme={theme} height={310} data={contribTraces} layout={{
                xaxis: { title: '% of Total PCA Residual', range: [0, Math.max(...(activeSeg.top_features || []).map((f) => f.pct), 10) * 1.65] },
                margin: { l: 195, r: 20, t: 24, b: 44 },
              }} />
            </div>
            <div className="lg:col-span-6 border border-line bg-surface p-4">
              <p className="font-mono text-xs uppercase text-fg-muted">Normal vs Abnormal Envelope (Normalized Time 0–1 · Display Only)</p>
              <ThemedPlot theme={theme} height={310} data={envTraces} layout={{
                xaxis: { title: 'Normalized Segment Time (0 → 1)' },
                yaxis: { title: 'value (raw units)', exponentformat: 'e' },
                legend: { orientation: 'h', y: 1.14 },
              }} />
            </div>
          </div>

          <div className="mt-4 border border-line bg-surface p-4">
            <p className="font-mono text-xs uppercase text-fg-muted">Per-Model Test Percentile Profile — Segment {activeSeg.segment_id}</p>
            <ThemedPlot theme={theme} height={240} data={[{
              x: summary.model_cols.map((c) => summary.model_labels[c]),
              y: summary.model_cols.map((c) => activeSeg.percentiles?.[c] ?? 0),
              type: 'bar',
              marker: { color: summary.model_cols.map((c) => MODEL_COLORS[c] || COLORS.sky) },
              text: summary.model_cols.map((c) => `${(activeSeg.percentiles?.[c] ?? 0).toFixed(1)}th (${formatSciJs(activeSeg.scores?.[c])})`),
              textposition: 'outside',
              textfont: { size: 10 },
            }]} layout={{ yaxis: { title: 'Test Percentile (0–100)', range: [0, 118] } }} />
          </div>

          {/* Transparency & Disclaimer */}
          <div className="mt-6 border border-line bg-surface p-4 font-sans text-xs text-fg-muted">
            <strong className="text-fg">Methodology &amp; Disclaimer:</strong> Unsupervised training on nominal train segments only; imputer, scaler, and PCA fit strictly on train split; official train/test split; labels used only for evaluation. Evaluated on one dataset ({summary.test_segments} ESA OPS-SAT-AD test segments); not validated on other missions.
          </div>
        </section>
      )}
    </div>
  );
}
