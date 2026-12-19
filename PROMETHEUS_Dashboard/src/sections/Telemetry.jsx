import { useEffect, useMemo, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, ZoomOut } from 'lucide-react';
import { Button, ChartFrame, Section } from '../components';
import { ChannelHealth } from '../components/ChannelHealth';
import { Plot } from '../components/PlotlyChart';
import { useFilters } from '../data/FilterContext';
import { useLenisScroll } from '../hooks/LenisContext';
import { ANOMALY_THRESHOLD, ESSENTIAL_LABEL_CONTRAST } from '../config';
import { getPlotlyTheme } from '../utils/plotlyTheme';
import { CHART_MONOCHROME, FONTS, PALETTE } from '../styles/tokens';

const MAX_SCATTER_POINTS = 1500;

/**
 * Min/max bucket downsampling preserves sharp spikes and drops while keeping
 * SVG `type: 'scatter'` fast so Plotly renders `line.dash` reliably.
 */
function downsampleMinMax(rows, key, targetPoints = MAX_SCATTER_POINTS) {
  const n = rows.length;
  if (n <= targetPoints) {
    return {
      x: rows.map((r) => r.timestamp),
      y: rows.map((r) => r[key]),
    };
  }
  const buckets = Math.floor(targetPoints / 2);
  const bucketSize = n / buckets;
  const x = [];
  const y = [];

  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * bucketSize);
    const end = Math.min(n, Math.floor((b + 1) * bucketSize));
    if (start >= end) continue;

    let minIdx = start;
    let maxIdx = start;
    let minVal = rows[start][key];
    let maxVal = rows[start][key];

    for (let i = start + 1; i < end; i++) {
      const v = rows[i][key];
      if (v < minVal) {
        minVal = v;
        minIdx = i;
      }
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    }

    if (minIdx === maxIdx) {
      x.push(rows[minIdx].timestamp);
      y.push(minVal);
    } else if (minIdx < maxIdx) {
      x.push(rows[minIdx].timestamp, rows[maxIdx].timestamp);
      y.push(minVal, maxVal);
    } else {
      x.push(rows[maxIdx].timestamp, rows[minIdx].timestamp);
      y.push(maxVal, minVal);
    }
  }

  return { x, y };
}

const PRESETS = [
  { key: '6H', label: '6H', ms: 6 * 60 * 60 * 1000 },
  { key: '24H', label: '24H', ms: 24 * 60 * 60 * 1000 },
  { key: '3D', label: '3D', ms: 3 * 24 * 60 * 60 * 1000 },
  { key: 'ALL', label: 'ALL', ms: null },
];

const DASH_MAP = {
  solid: 'solid',
  dash: 'dash',
  dot: 'dot',
  dashdot: 'dashdot',
  longdash: 'longdash',
};

function toShortAlertLabel(id = '') {
  return String(id).replace(/^ALT-/, 'A-');
}

function toDatetimeLocal(ms) {
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toISOString().slice(0, 16);
}

function fromDatetimeLocal(val) {
  if (!val) return null;
  const parsed = Date.parse(`${val}:00.000Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Section 02: Stacked monochrome multi-channel Plotly telemetry explorer
 * synchronized with FilterContext.
 */
export function Telemetry({
  telemetry = [],
  scores = [],
  alerts = [],
  channels = [],
  theme = 'dark',
  loading = false,
  error = null,
}) {
  const {
    selectedChannels,
    setSelectedChannels,
    toggleChannel,
    timeRange,
    setTimeRange,
    activePreset,
    setActivePreset,
    selectedAlertId,
    setSelectedAlertId,
  } = useFilters();
  const { scrollToSection } = useLenisScroll();

  const [zoomRev, setZoomRev] = useState(0);
  const [hoveredReadout, setHoveredReadout] = useState(null);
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

  const palette = theme === 'light' ? CHART_MONOCHROME.light : CHART_MONOCHROME.dark;

  const dataExtent = useMemo(() => {
    if (!telemetry.length) return { minMs: null, maxMs: null };
    return {
      minMs: telemetry[0].timeMs,
      maxMs: telemetry[telemetry.length - 1].timeMs,
    };
  }, [telemetry]);

  const applyPreset = useCallback(
    (preset) => {
      setActivePreset(preset.key);
      if (!preset.ms || dataExtent.maxMs === null) {
        setTimeRange({ startMs: null, endMs: null });
      } else {
        setTimeRange({
          startMs: Math.max(dataExtent.minMs ?? 0, dataExtent.maxMs - preset.ms),
          endMs: dataExtent.maxMs,
        });
      }
      setZoomRev((r) => r + 1);
    },
    [dataExtent, setTimeRange]
  );

  const handleResetAll = useCallback(() => {
    setSelectedChannels(channels.map((c) => c.key));
    setTimeRange({ startMs: null, endMs: null });
    setActivePreset('ALL');
    setZoomRev((r) => r + 1);
  }, [channels, setSelectedChannels, setTimeRange]);

  const handleResetZoom = useCallback(() => {
    setZoomRev((r) => r + 1);
  }, []);

  // Active channel definitions in canonical order
  const activeChannels = useMemo(
    () => channels.filter((ch) => selectedChannels.includes(ch.key)),
    [channels, selectedChannels]
  );

  // Filter telemetry rows by FilterContext timeRange
  const filteredRows = useMemo(() => {
    if (!telemetry.length) return [];
    const { startMs, endMs } = timeRange;
    if (startMs === null && endMs === null) return telemetry;
    return telemetry.filter((row) => {
      if (startMs !== null && row.timeMs < startMs) return false;
      if (endMs !== null && row.timeMs > endMs) return false;
      return true;
    });
  }, [telemetry, timeRange]);

  // Filter anomaly scores by FilterContext timeRange
  const filteredScores = useMemo(() => {
    if (!scores.length) return [];
    const { startMs, endMs } = timeRange;
    if (startMs === null && endMs === null) return scores;
    return scores.filter((row) => {
      if (startMs !== null && row.timeMs < startMs) return false;
      if (endMs !== null && row.timeMs > endMs) return false;
      return true;
    });
  }, [scores, timeRange]);

  // Alerts overlapping the active filtered window
  const visibleAlerts = useMemo(() => {
    if (!filteredRows.length) return [];
    const xMinMs = filteredRows[0].timeMs;
    const xMaxMs = filteredRows[filteredRows.length - 1].timeMs;
    return alerts.filter((a) => a.endMs >= xMinMs && a.startMs <= xMaxMs);
  }, [alerts, filteredRows]);

  const plotlyTheme = useMemo(() => getPlotlyTheme(theme), [theme]);
  const sharedHoverLabel = plotlyTheme.hoverlabel;

  // (a) Anomaly Score Chart (threshold 0.70 + solid square breach markers)
  const scorePlot = useMemo(() => {
    if (!filteredScores.length) return { data: [], layout: {}, exceedCount: 0 };

    const xs = filteredScores.map((s) => s.timestamp);
    const ys = filteredScores.map((s) => s.anomaly_score);

    const exceedX = [];
    const exceedY = [];
    filteredScores.forEach((s) => {
      if (s.anomaly_score >= ANOMALY_THRESHOLD) {
        exceedX.push(s.timestamp);
        exceedY.push(s.anomaly_score);
      }
    });

    const primary = theme === 'light' ? PALETTE.black : PALETTE.white;
    const fillCol =
      theme === 'light' ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)';
    const bandEdge = theme === 'light' ? PALETTE.ash : PALETTE.mist;

    const shapes = [
      {
        type: 'line',
        xref: 'paper',
        yref: 'y',
        x0: 0,
        x1: 1,
        y0: ANOMALY_THRESHOLD,
        y1: ANOMALY_THRESHOLD,
        line: {
          color: primary,
          width: 1,
          dash: 'dash',
        },
      },
      ...visibleAlerts.map((alert) => {
        const isSelected = selectedAlertId === alert.id;
        return {
          type: 'rect',
          xref: 'x',
          yref: 'paper',
          x0: alert.start_time,
          x1: alert.end_time,
          y0: 0,
          y1: 1,
          fillcolor:
            theme === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)',
          line: {
            color: bandEdge,
            width: isSelected ? 1.5 : 0,
          },
          layer: 'below',
        };
      }),
    ];

    const annotations = [
      {
        xref: 'paper',
        yref: 'y',
        x: 0.008,
        y: ANOMALY_THRESHOLD,
        xanchor: 'left',
        yanchor: 'bottom',
        yshift: 4,
        text: `THRESHOLD ${ANOMALY_THRESHOLD.toFixed(2)}`,
        showarrow: false,
        bgcolor: primary,
        bordercolor: primary,
        borderpad: 2,
        font: {
          family: FONTS.mono,
          size: 9,
          color: theme === 'light' ? PALETTE.white : PALETTE.black,
        },
      },
    ];

    const data = [
      {
        type: 'scattergl',
        mode: 'lines',
        name: 'SCORE',
        x: xs,
        y: ys,
        line: { color: primary, width: 1.4 },
        fill: 'tozeroy',
        fillcolor: fillCol,
        hovertemplate: 'SCORE: %{y:.4f}<br>%{x}<extra></extra>',
      },
      {
        type: 'scattergl',
        mode: 'markers',
        name: `>= ${ANOMALY_THRESHOLD.toFixed(2)}`,
        x: exceedX,
        y: exceedY,
        marker: {
          symbol: 'square',
          size: 6,
          color: primary,
          line: { color: primary, width: 0 },
        },
        hovertemplate: 'BREACH: %{y:.4f}<br>%{x}<extra></extra>',
      },
    ];

    const layout = {
      autosize: true,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      showlegend: false,
      dragmode: 'zoom',
      hovermode: 'closest',
      margin: { l: isMobile ? 38 : 52, r: isMobile ? 10 : 22, t: 18, b: 34 },
      font: { family: FONTS.mono, size: 10, color: palette.text },
      hoverlabel: sharedHoverLabel,
      shapes,
      annotations,
      xaxis: {
        type: 'date',
        showgrid: true,
        gridcolor: palette.grid,
        gridwidth: 1,
        linecolor: palette.grid,
        mirror: true,
        tickfont: { family: FONTS.mono, size: 10, color: palette.text },
      },
      yaxis: {
        range: [0, 1.05],
        dtick: 0.25,
        showgrid: true,
        gridcolor: palette.grid,
        gridwidth: 1,
        zeroline: false,
        linecolor: palette.grid,
        mirror: true,
        tickfont: { family: FONTS.mono, size: 10, color: palette.text },
      },
      uirevision: `scr-${zoomRev}-${timeRange.startMs ?? 'a'}-${timeRange.endMs ?? 'b'}`,
    };

    return { data, layout, exceedCount: exceedX.length };
  }, [filteredScores, visibleAlerts, theme, palette, sharedHoverLabel, zoomRev, timeRange, selectedAlertId, isMobile]);

  // (b) Anomaly Heatmap (channels on Y, time buckets on X, strict greyscale)
  const heatmapPlot = useMemo(() => {
    if (!activeChannels.length || !filteredRows.length) return { data: [], layout: {} };

    const bucketCount = Math.min(48, Math.max(12, Math.floor(filteredRows.length / 20)));
    const bucketSize = Math.ceil(filteredRows.length / bucketCount);
    const xLabels = [];
    const z = activeChannels.map(() => new Array(bucketCount).fill(0));

    // Build timestamp-keyed Map so score join never relies on positional index
    const scoreByTime = new Map();
    for (let i = 0; i < filteredScores.length; i++) {
      scoreByTime.set(filteredScores[i].timeMs, filteredScores[i].anomaly_score);
    }

    for (let b = 0; b < bucketCount; b++) {
      const start = b * bucketSize;
      const end = Math.min(filteredRows.length, start + bucketSize);
      if (start >= filteredRows.length) break;

      const midRow = filteredRows[Math.floor((start + end - 1) / 2)];
      xLabels.push(midRow.timestamp);

      // Peak anomaly score within bucket joined by timestamp
      let bucketScore = 0;
      for (let i = start; i < end; i++) {
        const s = scoreByTime.get(filteredRows[i].timeMs) ?? 0;
        if (s > bucketScore) bucketScore = s;
      }

      const bStartMs = filteredRows[start].timeMs;
      const bEndMs = filteredRows[end - 1].timeMs;
      const overlappingAlert = visibleAlerts.find(
        (a) => a.endMs >= bStartMs && a.startMs <= bEndMs
      );

      activeChannels.forEach((ch, ci) => {
        // Compute normalized deviation outside [normal_min, normal_max]
        const range = ch.normal_max - ch.normal_min || 1;
        let maxDev = 0;
        for (let i = start; i < end; i++) {
          const val = filteredRows[i][ch.key];
          let dev = 0;
          if (val > ch.normal_max) dev = (val - ch.normal_max) / range;
          else if (val < ch.normal_min) dev = (ch.normal_min - val) / range;
          if (dev > maxDev) maxDev = dev;
        }
        const contrib = overlappingAlert
          ? overlappingAlert.channel_contributions[ch.key] ?? 0
          : 0;
        // Blend direct excursion with attributed alert weight & score
        const intensity = Math.min(
          1,
          Math.max(maxDev * 0.85, bucketScore * (contrib > 0 ? 0.45 + contrib * 0.85 : 0.14))
        );
        z[ci][b] = Number(intensity.toFixed(3));
      });
    }

    const colorscale =
      theme === 'light'
        ? [
            [0.0, PALETTE.white],
            [0.25, PALETTE.paper],
            [0.5, PALETTE.mist],
            [0.75, PALETTE.ash],
            [1.0, PALETTE.black],
          ]
        : [
            [0.0, PALETTE.black],
            [0.25, PALETTE.ink],
            [0.5, PALETTE.ash],
            [0.75, PALETTE.mist],
            [1.0, PALETTE.white],
          ];

    const yLabels = activeChannels.map((ch) => ch.key.toUpperCase());

    const data = [
      {
        type: 'heatmap',
        x: xLabels.slice(0, bucketCount),
        y: yLabels,
        z,
        zmin: 0,
        zmax: 1,
        colorscale,
        xgap: 1,
        ygap: 1,
        showscale: true,
        colorbar: {
          thickness: 10,
          outlinewidth: 1,
          outlinecolor: palette.grid,
          tickfont: { family: FONTS.mono, size: 9, color: palette.text },
          tickvals: [0, 0.5, 1],
          ticktext: ['0.0', '0.5', '1.0'],
          len: 0.9,
        },
        hovertemplate: 'CH: %{y}<br>TIME: %{x}<br>INTENSITY: %{z:.2f}<extra></extra>',
      },
    ];

    const layout = {
      autosize: true,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      margin: { l: isMobile ? 64 : 92, r: isMobile ? 34 : 44, t: 16, b: 34 },
      font: { family: FONTS.mono, size: 10, color: palette.text },
      hoverlabel: sharedHoverLabel,
      xaxis: {
        type: 'date',
        showgrid: false,
        linecolor: palette.grid,
        mirror: true,
        tickfont: { family: FONTS.mono, size: 9, color: palette.text },
      },
      yaxis: {
        autorange: 'reversed',
        showgrid: false,
        linecolor: palette.grid,
        mirror: true,
        tickfont: { family: FONTS.mono, size: 10, color: palette.textStrong },
      },
    };

    return { data, layout };
  }, [activeChannels, filteredRows, filteredScores, visibleAlerts, theme, palette, sharedHoverLabel, isMobile]);

  // (c) Anomaly Count Per Channel (horizontal monochrome bars with end values)
  const countPlot = useMemo(() => {
    if (!activeChannels.length) return { data: [], layout: {}, totalHits: 0 };

    const counts = activeChannels
      .map((ch) => ({
        key: ch.key.toUpperCase(),
        count: visibleAlerts.reduce(
          (acc, a) => acc + ((a.channel_contributions[ch.key] ?? 0) > 0 ? 1 : 0),
          0
        ),
      }))
      .sort((a, b) => a.count - b.count);

    const maxVal = Math.max(...counts.map((c) => c.count), 1);
    const barColor = theme === 'light' ? PALETTE.black : PALETTE.white;

    const data = [
      {
        type: 'bar',
        orientation: 'h',
        x: counts.map((c) => c.count),
        y: counts.map((c) => c.key),
        text: counts.map((c) => String(c.count)),
        textposition: 'outside',
        cliponaxis: false,
        textfont: {
          family: FONTS.mono,
          size: 11,
          color: palette.textStrong,
        },
        marker: {
          color: barColor,
          line: { width: 0 },
        },
        hovertemplate: '%{y}: %{x} ALERTS<extra></extra>',
      },
    ];

    const layout = {
      autosize: true,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      showlegend: false,
      bargap: 0.42,
      margin: { l: isMobile ? 64 : 92, r: isMobile ? 34 : 44, t: 16, b: 34 },
      font: { family: FONTS.mono, size: 10, color: palette.text },
      hoverlabel: sharedHoverLabel,
      xaxis: {
        range: [0, maxVal * 1.25],
        dtick: 1,
        showgrid: true,
        gridcolor: palette.grid,
        gridwidth: 1,
        zeroline: true,
        zerolinecolor: palette.grid,
        linecolor: palette.grid,
        mirror: true,
        tickfont: { family: FONTS.mono, size: 10, color: palette.text },
      },
      yaxis: {
        showgrid: false,
        linecolor: palette.grid,
        mirror: true,
        tickfont: { family: FONTS.mono, size: 10, color: palette.textStrong },
      },
    };

    const totalHits = counts.reduce((sum, c) => sum + c.count, 0);
    return { data, layout, totalHits };
  }, [activeChannels, visibleAlerts, theme, palette, sharedHoverLabel, isMobile]);

  // Build Plotly traces, stacked layout, anomaly bands + hatch fills, and left annotations
  const plotModel = useMemo(() => {
    const count = activeChannels.length;
    if (!count || !filteredRows.length) return { data: [], layout: {} };

    const xMinMs = filteredRows[0].timeMs;
    const xMaxMs = filteredRows[filteredRows.length - 1].timeMs;

    const visibleAlerts = alerts.filter(
      (a) => a.endMs >= xMinMs && a.startMs <= xMaxMs
    );

    const seriesColors =
      theme === 'light'
        ? [PALETTE.black, PALETTE.graphite, PALETTE.ash, PALETTE.black, PALETTE.ash, PALETTE.graphite]
        : [PALETTE.white, PALETTE.mist, PALETTE.silver, PALETTE.white, PALETTE.silver, PALETTE.mist];

    const bandFill =
      theme === 'light' ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.12)';
    const bandEdge = theme === 'light' ? PALETTE.ash : PALETTE.mist;
    const hatchFg = theme === 'light' ? PALETTE.black : PALETTE.white;

    const traces = [];
    const shapes = [];
    const annotations = [];

    const gap = count > 1 ? 0.045 : 0;
    const slotHeight = (1 - gap * (count - 1)) / count;

    const xMinIso = filteredRows[0].timestamp;
    const xMaxIso = filteredRows[filteredRows.length - 1].timestamp;

    const layout = {
      autosize: true,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      showlegend: false,
      dragmode: 'zoom',
      hovermode: 'x unified',
      margin: {
        l: isMobile ? 78 : 118,
        r: 14,
        t: 26,
        b: 40,
      },
      font: {
        family: FONTS.mono,
        size: 10,
        color: palette.text,
      },
      hoverlabel: {
        bgcolor: theme === 'light' ? PALETTE.white : PALETTE.black,
        bordercolor: theme === 'light' ? PALETTE.black : PALETTE.white,
        font: {
          family: FONTS.mono,
          size: 11,
          color: theme === 'light' ? PALETTE.black : PALETTE.white,
        },
      },
      uirevision: `tel-${zoomRev}-${selectedChannels.join(',')}-${timeRange.startMs ?? 'a'}-${timeRange.endMs ?? 'b'}`,
    };

    activeChannels.forEach((ch, idx) => {
      const axisNum = idx + 1;
      const xKey = idx === 0 ? 'xaxis' : `xaxis${axisNum}`;
      const yKey = idx === 0 ? 'yaxis' : `yaxis${axisNum}`;
      const xRef = idx === 0 ? 'x' : `x${axisNum}`;
      const yRef = idx === 0 ? 'y' : `y${axisNum}`;

      // Top-down vertical domain allocation
      const top = 1 - idx * (slotHeight + gap);
      const bottom = top - slotHeight;

      const yVals = filteredRows.map((r) => r[ch.key]);
      const dataMin = Math.min(...yVals);
      const dataMax = Math.max(...yVals);
      const span = dataMax - dataMin || 1;
      const yLo = dataMin - span * 0.14;
      const yHi = dataMax + span * 0.16;

      // Min/max downsampled SVG scatter trace so line.dash renders cleanly
      const ds = downsampleMinMax(filteredRows, ch.key, MAX_SCATTER_POINTS);
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: `${ch.key.toUpperCase()}`,
        x: ds.x,
        y: ds.y,
        xaxis: xRef,
        yaxis: yRef,
        line: {
          color: seriesColors[idx % seriesColors.length],
          width: 1.5,
          dash: DASH_MAP[ch.line_style] || 'solid',
        },
        hovertemplate: `${ch.key.toUpperCase()}: %{y:.3f} ${ch.unit}<extra></extra>`,
      });

      // Diagonal hatch overlay inside each anomaly window (scales cleanly on zoom/pan)
      visibleAlerts.forEach((alert) => {
        const isSelected = selectedAlertId === alert.id;
        traces.push({
          type: 'scatter',
          mode: 'none',
          x: [alert.start_time, alert.end_time, alert.end_time, alert.start_time],
          y: [yLo, yLo, yHi, yHi],
          xaxis: xRef,
          yaxis: yRef,
          fill: 'toself',
          fillcolor: bandFill,
          fillpattern: {
            shape: '/',
            fgcolor: hatchFg,
            fgopacity: isSelected ? 0.34 : 0.16,
            bgcolor: 'rgba(0,0,0,0)',
            size: 7,
            solidity: 0.2,
          },
          hoverinfo: 'skip',
          showlegend: false,
        });

        // Subtle crisp bounding rules for anomaly window
        shapes.push({
          type: 'rect',
          xref: xRef,
          yref: 'paper',
          x0: alert.start_time,
          x1: alert.end_time,
          y0: bottom,
          y1: top,
          fillcolor: 'rgba(0,0,0,0)',
          line: {
            color: bandEdge,
            width: isSelected ? 1.5 : 0.75,
            dash: isSelected ? 'solid' : 'dot',
          },
          layer: 'above',
        });

        // Compact clickable anomaly label at top of first subplot
        if (idx === 0) {
          annotations.push({
            x: alert.start_time,
            y: top,
            xref: xRef,
            yref: 'paper',
            text: toShortAlertLabel(alert.id),
            showarrow: false,
            captureevents: true,
            hovertext: `CLICK TO INSPECT ${toShortAlertLabel(alert.id)}`,
            xanchor: 'left',
            yanchor: 'bottom',
            yshift: 3,
            bgcolor: theme === 'light' ? PALETTE.black : PALETTE.white,
            bordercolor: theme === 'light' ? PALETTE.black : PALETTE.white,
            borderpad: 2,
            font: {
              family: FONTS.mono,
              size: 9,
              color: theme === 'light' ? PALETTE.white : PALETTE.black,
            },
          });
        }
      });

      // Shared X-axis config (exact filtered min/max range with no padding)
      layout[xKey] = {
        type: 'date',
        domain: [0, 1],
        anchor: yRef,
        matches: idx === 0 ? undefined : 'x',
        range: [xMinIso, xMaxIso],
        autorange: false,
        showticklabels: idx === count - 1,
        showgrid: true,
        gridcolor: palette.grid,
        gridwidth: 1,
        zeroline: false,
        linecolor: palette.grid,
        linewidth: 1,
        mirror: true,
        ticks: idx === count - 1 ? 'outside' : '',
        tickcolor: palette.axis,
        tickfont: {
          family: FONTS.mono,
          size: 10,
          color: palette.text,
        },
        showspikes: true,
        spikecolor: palette.axis,
        spikethickness: 1,
        spikedash: 'dot',
        spikemode: 'across',
      };

      // Y-axis config per subplot
      layout[yKey] = {
        domain: [bottom, top],
        anchor: xRef,
        range: [yLo, yHi],
        showgrid: true,
        gridcolor: palette.grid,
        gridwidth: 1,
        zeroline: false,
        linecolor: palette.grid,
        linewidth: 1,
        mirror: true,
        nticks: 4,
        tickcolor: palette.axis,
        tickfont: {
          family: FONTS.mono,
          size: 10,
          color: palette.text,
        },
      };

      // Left-side channel label replacing legend
      annotations.push({
        xref: 'paper',
        yref: 'paper',
        x: -0.02,
        y: (top + bottom) / 2,
        xanchor: 'right',
        yanchor: 'middle',
        align: 'right',
        showarrow: false,
        text: `<b>${ch.key.toUpperCase()}</b><br><span style="font-size:9px;color:${palette.text}">[${ch.unit}] / ${ch.line_style.toUpperCase()}</span>`,
        font: {
          family: FONTS.mono,
          size: 10,
          color: palette.textStrong,
        },
      });
    });

    layout.shapes = shapes;
    layout.annotations = annotations;

    return { data: traces, layout };
  }, [
    activeChannels,
    filteredRows,
    alerts,
    theme,
    palette,
    zoomRev,
    selectedChannels,
    timeRange,
    selectedAlertId,
    isMobile,
  ]);

  const jumpToAlert = useCallback(
    (dir) => {
      if (!alerts.length) return;
      const ordered = [...alerts].sort((a, b) => a.startMs - b.startMs);
      const curIdx = ordered.findIndex((a) => a.id === selectedAlertId);
      const nextIdx =
        curIdx === -1
          ? dir > 0
            ? 0
            : ordered.length - 1
          : (curIdx + dir + ordered.length) % ordered.length;
      const target = ordered[nextIdx];
      if (!target) return;
      setSelectedAlertId(target.id);
      const pad = Math.max(60 * 60_000, (target.endMs - target.startMs) * 1.2);
      setActivePreset('CUSTOM');
      setTimeRange({
        startMs: Math.max(dataExtent.minMs ?? target.startMs, target.startMs - pad),
        endMs: Math.min(dataExtent.maxMs ?? target.endMs, target.endMs + pad),
      });
      setZoomRev((r) => r + 1);
    },
    [alerts, selectedAlertId, setSelectedAlertId, setActivePreset, setTimeRange, dataExtent]
  );

  const handleAnnotationClick = useCallback(
    (ev) => {
      const label = ev?.annotation?.text;
      if (!label) return;
      const found = alerts.find((a) => toShortAlertLabel(a.id) === label);
      if (found) {
        setSelectedAlertId(found.id);
        scrollToSection('explainability-panel');
      }
    },
    [alerts, setSelectedAlertId, scrollToSection]
  );

  const handlePlotHover = useCallback(
    (ev) => {
      const pts = ev?.points;
      if (!pts?.length) return;
      const timeIso = pts[0].x;
      const tMs = Date.parse(timeIso);
      if (!Number.isFinite(tMs)) return;

      // Find nearest row for synchronized readout across all selected channels
      let best = filteredRows[0];
      let bestDiff = best ? Math.abs(best.timeMs - tMs) : Infinity;
      for (let i = 1; i < filteredRows.length; i++) {
        const diff = Math.abs(filteredRows[i].timeMs - tMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = filteredRows[i];
        }
      }
      if (best) setHoveredReadout(best);
    },
    [filteredRows]
  );

  const chartHeight = Math.max(320, activeChannels.length * 145);

  return (
    <Section
      id="telemetry"
      number="02"
      kicker="STREAMS"
      title="Telemetry"
      meta={
        <>
          <div>{filteredRows.length.toLocaleString('en-US')} VISIBLE PTS</div>
          <div>{activeChannels.length} / {channels.length} CHANNELS</div>
        </>
      }
    >
      {/* Sticky square hairline filter bar */}
      <div className="telemetry-sticky-bar sticky z-30 mb-6 border border-line bg-surface">
        <div className="flex flex-col divide-y divide-line lg:flex-row lg:items-center lg:justify-between lg:divide-x lg:divide-y-0">
          {/* Channel toggles */}
          <div className="flex flex-wrap items-center gap-2 p-3">
            <span className="mr-1 font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle">
              CHANNELS:
            </span>
            {channels.map((ch) => {
              const selected = selectedChannels.includes(ch.key);
              return (
                <button
                  key={ch.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleChannel(ch.key)}
                  className={`border px-3 py-1 font-mono text-micro uppercase tracking-[0.1em] transition-colors duration-fast ${
                    selected
                      ? 'border-inv-bg bg-inv-bg font-medium text-inv-fg hover:bg-bg hover:text-fg'
                      : 'border-line-strong bg-transparent text-fg-muted hover:border-inv-bg hover:bg-inv-bg hover:text-inv-fg'
                  }`}
                >
                  {ch.key.toUpperCase()}
                </button>
              );
            })}
          </div>

          {/* Time range presets + custom UTC inputs + RESET */}
          <div className="flex flex-wrap items-center gap-2 p-3">
            <div className="flex items-center gap-2 border border-line px-2 py-1">
              {PRESETS.map((preset, idx) => {
                const active = activePreset === preset.key;
                return (
                  <div key={preset.key} className="flex items-center gap-2">
                    {idx > 0 ? (
                      <span aria-hidden="true" className="h-3.5 w-px bg-line" />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`px-2 py-0.5 font-mono text-micro uppercase tracking-[0.1em] transition-colors duration-fast ${
                        active
                          ? 'bg-inv-bg font-medium text-inv-fg'
                          : 'bg-transparent text-fg-muted hover:bg-inv-bg hover:text-inv-fg'
                      }`}
                    >
                      {preset.label}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="datetime-local"
                aria-label="Start time UTC"
                value={toDatetimeLocal(timeRange.startMs ?? dataExtent.minMs)}
                onChange={(e) => {
                  const ms = fromDatetimeLocal(e.target.value);
                  setActivePreset('CUSTOM');
                  setTimeRange((prev) => ({ ...prev, startMs: ms }));
                }}
                className="h-7 max-w-full border border-line bg-bg px-2 font-mono text-micro uppercase text-fg tabular focus:border-fg"
              />
              <span className="font-mono text-micro text-fg-subtle">-</span>
              <input
                type="datetime-local"
                aria-label="End time UTC"
                value={toDatetimeLocal(timeRange.endMs ?? dataExtent.maxMs)}
                onChange={(e) => {
                  const ms = fromDatetimeLocal(e.target.value);
                  setActivePreset('CUSTOM');
                  setTimeRange((prev) => ({ ...prev, endMs: ms }));
                }}
                className="h-7 max-w-full border border-line bg-bg px-2 font-mono text-micro uppercase text-fg tabular focus:border-fg"
              />
            </div>

            <div className="flex items-center border border-line">
              <button
                type="button"
                onClick={() => jumpToAlert(-1)}
                title="Jump to previous alert"
                aria-label="Jump to previous alert"
                className="inline-flex h-7 items-center gap-1 border-r border-line px-2 font-mono text-micro uppercase tracking-[0.08em] text-fg-muted transition-colors hover:bg-inv-bg hover:text-inv-fg"
              >
                <ChevronLeft className="h-3 w-3" strokeWidth={1.5} />
              </button>
              <span className="px-2 font-mono text-[9px] uppercase tracking-[0.1em] text-fg-subtle">
                JUMP TO ALERT
              </span>
              <button
                type="button"
                onClick={() => jumpToAlert(1)}
                title="Jump to next alert"
                aria-label="Jump to next alert"
                className="inline-flex h-7 items-center gap-1 border-l border-line px-2 font-mono text-micro uppercase tracking-[0.08em] text-fg-muted transition-colors hover:bg-inv-bg hover:text-inv-fg"
              >
                <ChevronRight className="h-3 w-3" strokeWidth={1.5} />
              </button>
            </div>

            <Button size="sm" variant="outline" icon={RotateCcw} onClick={handleResetAll}>
              Reset
            </Button>
          </div>
        </div>
      </div>

      {/* Six-tile Channel Health summary panel */}
      {!loading && !error ? (
        <ChannelHealth
          telemetry={telemetry}
          alerts={alerts}
          channels={channels}
          selectedAlertId={selectedAlertId}
        />
      ) : null}

      {/* Main stacked Plotly ChartFrame */}
      <ChartFrame
        label="MULTI-CHANNEL STACKED TELEMETRY // SHARED X-AXIS"
        meta={
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline">DRAG TO ZOOM / DBL-CLICK</span>
            <Button
              size="sm"
              variant="ghost"
              icon={ZoomOut}
              onClick={handleResetZoom}
              className="py-1"
            >
              Reset Zoom
            </Button>
          </div>
        }
        loading={loading}
        empty={!loading && !error && (activeChannels.length === 0 || filteredRows.length === 0)}
        emptyTitle={
          activeChannels.length === 0 ? 'NO CHANNELS SELECTED' : 'NO SAMPLES IN RANGE'
        }
        emptyDetail={
          activeChannels.length === 0
            ? 'TOGGLE ONE OR MORE CHANNEL TAGS ABOVE'
            : 'ADJUST TIME RANGE OR PRESS RESET'
        }
        heightClass="min-h-[340px]"
        legend={
          <>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-px w-6 bg-fg" />
              SOLID
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-0 w-6 border-t border-dashed border-fg" />
              DASH
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-0 w-6 border-t border-dotted border-fg" />
              DOT
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-2.5 w-4 border border-fg hatch-pattern" />
              ANOMALY WINDOW (A-00X)
            </span>
            <span className={`ml-auto ${ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'}`}>
              HOVER: UNIFIED MONO READOUT
            </span>
          </>
        }
      >
        {error ? (
          <div className="p-6 font-mono text-xs uppercase text-fg">
            ADAPTER ERROR: {error}
          </div>
        ) : (
          <div>
            {/* Synced live hover readout bar */}
            <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 border border-line bg-bg px-3 py-2 font-mono text-[10px] uppercase tracking-[0.08em] tabular">
              <span className={ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'}>
                {hoveredReadout
                  ? `T ${hoveredReadout.timestamp.slice(0, 19).replace('T', ' ')}Z`
                  : 'HOVER TRACE FOR LIVE READOUT / CLICK A-00X TO INSPECT'}
              </span>
              {hoveredReadout
                ? activeChannels.map((ch) => (
                    <span key={ch.key} className="text-fg">
                      <span className="text-fg-subtle">{ch.key.toUpperCase()} </span>
                      {Number(hoveredReadout[ch.key]).toFixed(
                        Math.abs(hoveredReadout[ch.key]) < 1 ? 4 : 2
                      )}{' '}
                      {ch.unit}
                    </span>
                  ))
                : null}
            </div>
            <div className="w-full" style={{ height: `${chartHeight}px` }}>
              <Plot
                data={plotModel.data}
                layout={plotModel.layout}
                onHover={handlePlotHover}
                onUnhover={() => setHoveredReadout(null)}
                onClickAnnotation={handleAnnotationClick}
                config={plotlyTheme.minimalConfig}
                useResizeHandler
                style={{ width: '100%', height: '100%' }}
              />
            </div>
          </div>
        )}
      </ChartFrame>

      {/* Secondary analytics row: (a) Anomaly Score, (b) Heatmap, (c) Channel Count */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* (a) Anomaly Score */}
        <ChartFrame
          label="ANOMALY SCORE // 0.00 - 1.00"
          meta={`${scorePlot.exceedCount.toLocaleString('en-US')} PTS >= ${ANOMALY_THRESHOLD.toFixed(2)}`}
          loading={loading}
          empty={!loading && !error && filteredScores.length === 0}
          emptyTitle="NO SCORE DATA IN RANGE"
          emptyDetail="ADJUST TIME RANGE OR PRESS RESET"
          heightClass="min-h-[260px]"
          className="lg:col-span-12"
          legend={
            <>
              <span className="inline-flex items-center gap-2">
                <span className="inline-block h-px w-6 bg-fg" />
                SCORE TRACE
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="inline-block h-0 w-6 border-t border-dashed border-fg" />
                THRESHOLD {ANOMALY_THRESHOLD.toFixed(2)}
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="inline-block h-2 w-2 bg-fg" />
                BREACH MARKER
              </span>
            </>
          }
        >
          {error ? (
            <div className="p-6 font-mono text-xs uppercase text-fg">
              ADAPTER ERROR: {error}
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <Plot
                data={scorePlot.data}
                layout={scorePlot.layout}
                config={plotlyTheme.minimalConfig}
                useResizeHandler
                style={{ width: '100%', height: '100%' }}
              />
            </div>
          )}
        </ChartFrame>

        {/* One-line METHOD strip under the anomaly score chart */}
        <div
          className={`border border-line bg-surface px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.08em] lg:col-span-12 ${
            ESSENTIAL_LABEL_CONTRAST ? 'text-fg-muted' : 'text-fg-subtle'
          }`}
        >
          METHOD // Score = reconstruction error of windowed multichannel input / threshold{' '}
          {ANOMALY_THRESHOLD.toFixed(2)} / explanations = per-channel error share / mock data
          pending model.
        </div>

        {/* (b) Anomaly Heatmap */}
        <ChartFrame
          label="ANOMALY HEATMAP // CHANNEL x TIME"
          meta="BLACK LOW / WHITE HIGH"
          loading={loading}
          empty={!loading && !error && (activeChannels.length === 0 || filteredRows.length === 0)}
          emptyTitle={activeChannels.length === 0 ? 'NO CHANNELS SELECTED' : 'NO SAMPLES IN RANGE'}
          emptyDetail="SELECT CHANNELS ABOVE TO RENDER MATRIX"
          heightClass="min-h-[280px]"
          className="lg:col-span-7"
        >
          {error ? (
            <div className="p-6 font-mono text-xs uppercase text-fg">
              ADAPTER ERROR: {error}
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <Plot
                data={heatmapPlot.data}
                layout={heatmapPlot.layout}
                config={plotlyTheme.minimalConfig}
                useResizeHandler
                style={{ width: '100%', height: '100%' }}
              />
            </div>
          )}
        </ChartFrame>

        {/* (c) Anomaly Count Per Channel */}
        <ChartFrame
          label="ANOMALY COUNT PER CHANNEL"
          meta={`${visibleAlerts.length} VISIBLE ALERTS`}
          loading={loading}
          empty={!loading && !error && activeChannels.length === 0}
          emptyTitle="NO CHANNELS SELECTED"
          emptyDetail="TOGGLE ONE OR MORE CHANNELS ABOVE"
          heightClass="min-h-[280px]"
          className="lg:col-span-5"
        >
          {error ? (
            <div className="p-6 font-mono text-xs uppercase text-fg">
              ADAPTER ERROR: {error}
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <Plot
                data={countPlot.data}
                layout={countPlot.layout}
                config={plotlyTheme.minimalConfig}
                useResizeHandler
                style={{ width: '100%', height: '100%' }}
              />
            </div>
          )}
        </ChartFrame>
      </div>
    </Section>
  );
}
