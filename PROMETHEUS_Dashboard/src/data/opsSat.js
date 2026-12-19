/**
 * Data loader and client-side live metric helpers for the ESA OPS-SAT-AD
 * multi-model anomaly detection suite inside PROMETHEUS_Dashboard.
 */

export async function loadOpsSatSummary() {
  const res = await fetch('/ops-sat/summary.json');
  if (!res.ok) throw new Error(`summary.json HTTP ${res.status}`);
  return res.json();
}

export async function loadOpsSatSegments() {
  const res = await fetch('/ops-sat/segments.json');
  if (!res.ok) throw new Error(`segments.json HTTP ${res.status}`);
  return res.json();
}

export async function loadOpsSatEnvelopes() {
  const res = await fetch('/ops-sat/envelopes.json');
  if (!res.ok) throw new Error(`envelopes.json HTTP ${res.status}`);
  return res.json();
}

let waveformCache = null;
export async function loadOpsSatWaveforms() {
  if (waveformCache) return waveformCache;
  const res = await fetch('/ops-sat/waveforms.json');
  if (!res.ok) throw new Error(`waveforms.json HTTP ${res.status}`);
  waveformCache = await res.json();
  return waveformCache;
}

export async function loadAllOpsSat() {
  const [summary, segments, envelopes] = await Promise.all([
    loadOpsSatSummary(),
    loadOpsSatSegments(),
    loadOpsSatEnvelopes(),
  ]);
  return { summary, segments, envelopes };
}

export function getScoreKeyValue(seg, scoreKey, threshold) {
  const val = Number(seg?.scores?.[scoreKey] ?? 0);
  if (!Number.isFinite(val)) return 0;
  return val;
}

export function computeOutcomeTag(label, flagged) {
  if (label === 1 && flagged) return 'TP';
  if (label === 0 && flagged) return 'FP';
  if (label === 1 && !flagged) return 'FN';
  return 'TN';
}

export function computeBinaryStats(segments, threshold) {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const s of segments) {
    const flag = (s.scores?.final_score_0_100 ?? 0) >= threshold;
    if (s.label === 1 && flag) tp += 1;
    else if (s.label === 0 && flag) fp += 1;
    else if (s.label === 1 && !flag) fn += 1;
    else tn += 1;
  }
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const total = tp + fp + fn + tn;
  const accuracy = total > 0 ? (tp + tn) / total : 0;
  return { tp, fp, fn, tn, precision, recall, f1, accuracy, alerts: tp + fp, total };
}

export function formatUtcShort(iso) {
  if (!iso) return 'N/A';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${d.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

export function formatSciJs(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return 'N/A';
  const n = Number(val);
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a < 1e-2 || a >= 1e5) return n.toExponential(2);
  if (a >= 100) return n.toFixed(1);
  if (a >= 1) return n.toFixed(2);
  return n.toFixed(4);
}

export function computeContiguousRuns(timestamps, values, threshold) {
  const runs = [];
  let start = null;
  for (let i = 0; i < values.length; i += 1) {
    const hit = values[i] !== null && values[i] !== undefined && Number.isFinite(values[i]) && values[i] >= threshold;
    if (hit && start === null) start = i;
    else if (!hit && start !== null) {
      runs.push([timestamps[start], timestamps[i - 1]]);
      start = null;
    }
  }
  if (start !== null && timestamps.length > 0) {
    runs.push([timestamps[start], timestamps[timestamps.length - 1]]);
  }
  return runs;
}

export function computeChannelHourMatrix(segments, channels, threshold, mode = 'alerts') {
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const z = channels.map((ch) => {
    return hours.map((h) => {
      const bin = segments.filter((s) => s.channel === ch.id && s.start_hour_utc === h);
      if (bin.length === 0) return mode === 'alerts' ? 0 : null;
      if (mode === 'alerts') {
        return bin.filter((s) => (s.scores?.final_score_0_100 ?? 0) >= threshold).length;
      }
      if (mode === 'mean_score') {
        return Number((bin.reduce((acc, s) => acc + (s.scores?.final_score_0_100 ?? 0), 0) / bin.length).toFixed(1));
      }
      if (mode === 'mean_pca_pct') {
        return Number((bin.reduce((acc, s) => acc + (s.percentiles?.pca_score ?? 0), 0) / bin.length).toFixed(1));
      }
      if (mode === 'anomaly_rate') {
        return Number(((bin.filter((s) => s.label === 1).length / bin.length) * 100).toFixed(1));
      }
      return 0;
    });
  });
  return { hours, z };
}

export function buildIncidentReportHtml(seg, wf, errorModel, threshold, errorThr, triageStatus, outcomeTag) {
  const score = seg.scores?.final_score_0_100 ?? 0;
  const status = score >= threshold ? 'ALERT' : score >= threshold - 10 ? 'NEAR THRESHOLD' : 'NOMINAL';
  const color = status === 'ALERT' ? '#EF4444' : status === 'NEAR THRESHOLD' ? '#F59E0B' : '#14B8A6';
  const rows = (seg.top_features || [])
    .map(
      (f) =>
        `<tr><td>${f.feature}</td><td>${f.pct.toFixed(1)}%</td><td>${formatSciJs(f.value)}</td><td>${formatSciJs(f.nominal_median)}</td><td>${
          f.ratio !== null && f.ratio !== undefined ? `${f.ratio.toFixed(2)}× ${f.ratio >= 1 ? '↑' : '↓'}` : 'N/A'
        }</td></tr>`
    )
    .join('');
  const modelRows = Object.entries(seg.scores || {})
    .map(
      ([k, v]) =>
        `<tr><td>${k}</td><td>${formatSciJs(v)}</td><td>${(seg.percentiles?.[k] ?? 0).toFixed(1)}th</td></tr>`
    )
    .join('');
  const safeAlert = String(seg.alert_text || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>Incident Report — Segment ${seg.segment_id}</title>
<style>body{background:#0B1020;color:#E8EEF9;font-family:system-ui,sans-serif;padding:28px;margin:0}
.wrap{max-width:960px;margin:0 auto}.card{background:#131A2E;border:1px solid #24304F;border-radius:10px;padding:18px;margin:14px 0}
.badge{display:inline-block;padding:6px 12px;border-radius:999px;background:${color}29;border:1px solid ${color};color:${color};font-weight:700;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:8px;text-align:left;border-bottom:1px solid #24304F}
th{color:#94A3B8;font-size:11px;text-transform:uppercase}</style></head><body><div class="wrap">
<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #24304F;padding-bottom:14px">
<div><h1 style="margin:0;font-size:22px">PROMETHEUS — Incident Report</h1>
<div style="color:#94A3B8;font-size:13px">Segment ${seg.segment_id} · ${seg.channel_label} · ${formatUtcShort(seg.start_time)} → ${formatUtcShort(seg.end_time)}</div></div>
<span class="badge">${status} · ${score.toFixed(1)}/100</span></div>
<div class="card"><strong>Operator Summary</strong><p style="margin:8px 0 0">${safeAlert}</p>
<p style="color:#94A3B8;font-size:12px;margin:8px 0 0">Triage: ${triageStatus} · Driver: ${seg.driver_model_label} · Localizer: ${errorModel} (band thr ${errorThr})${outcomeTag ? ` · Outcome: ${outcomeTag}` : ''}</p></div>
<div class="card"><strong>Top PCA Residual Contributors</strong><table><thead><tr><th>Feature</th><th>% Residual</th><th>Value</th><th>Nom. Median</th><th>Shift</th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card"><strong>Per-Model Scores</strong><table><thead><tr><th>Model</th><th>Raw Score</th><th>Test Percentile</th></tr></thead><tbody>${modelRows}</tbody></table></div>
<div class="card" style="font-size:12px;color:#94A3B8">Waveform points exported: ${wf?.t?.length ?? 0}. Evaluated on one dataset (529 ESA OPS-SAT-AD test segments); not validated on other missions.</div>
</div></body></html>`;
}
