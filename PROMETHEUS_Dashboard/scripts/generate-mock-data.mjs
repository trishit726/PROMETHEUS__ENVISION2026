/**
 * Generates deterministic mock spacecraft telemetry for Step 2.
 * Outputs to public/data/:
 *   - telemetry.csv       (5,000 rows, 1-min intervals, 95-min orbital cycle)
 *   - anomaly_scores.csv  (5,000 rows, anomaly_score 0..1)
 *   - alerts.json         (5 injected anomalies, channel_contributions sum to 1)
 *   - channels.json       (6 channel definitions with monochrome line styles)
 */

import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'data');
fs.mkdirSync(OUT_DIR, { recursive: true });

const ROWS = 5000;
const ORBIT_MIN = 95;
const START_MS = Date.parse('2026-12-15T00:00:00.000Z');

// Deterministic PRNG (Mulberry32)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(704182);
function gauss() {
  const u1 = Math.max(rand(), 1e-7);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const round = (n, d = 4) => Number(n.toFixed(d));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const channels = [
  {
    key: 'batt_v',
    label: 'BATTERY BUS VOLTAGE',
    unit: 'V',
    line_style: 'solid',
    normal_min: 27.2,
    normal_max: 29.4,
  },
  {
    key: 'temp_c',
    label: 'CORE THERMAL PLATE',
    unit: 'C',
    line_style: 'dash',
    normal_min: 14.0,
    normal_max: 32.0,
  },
  {
    key: 'current_a',
    label: 'BUS LOAD CURRENT',
    unit: 'A',
    line_style: 'dot',
    normal_min: 3.0,
    normal_max: 7.4,
  },
  {
    key: 'gyro_rads',
    label: 'GYRO Z-AXIS RATE',
    unit: 'rad/s',
    line_style: 'dashdot',
    normal_min: -0.015,
    normal_max: 0.015,
  },
  {
    key: 'solar_w',
    label: 'SOLAR ARRAY OUTPUT',
    unit: 'W',
    line_style: 'solid',
    normal_min: 0.0,
    normal_max: 490.0,
  },
  {
    key: 'wheel_rpm',
    label: 'REACTION WHEEL 02',
    unit: 'RPM',
    line_style: 'longdash',
    normal_min: 1850,
    normal_max: 2550,
  },
];

// 5 distinct injected anomaly windows (index ranges in [0, 4999])
const anomalies = [
  {
    id: 'ALT-001',
    type: 'SOLAR_DROP',
    startIdx: 620,
    endIdx: 710,
    severity: 'LOW',
    peak_score: 0.54,
    weights: { solar_w: 0.62, batt_v: 0.24, current_a: 0.14 },
  },
  {
    id: 'ALT-002',
    type: 'BATTERY_SAG',
    startIdx: 1480,
    endIdx: 1545,
    severity: 'MED',
    peak_score: 0.71,
    weights: { batt_v: 0.51, current_a: 0.34, temp_c: 0.15 },
  },
  {
    id: 'ALT-003',
    type: 'WHEEL_OSCILLATION',
    startIdx: 2410,
    endIdx: 2515,
    severity: 'HIGH',
    peak_score: 0.86,
    weights: { wheel_rpm: 0.58, gyro_rads: 0.32, current_a: 0.1 },
  },
  {
    id: 'ALT-004',
    type: 'THERMAL_RAMP',
    startIdx: 3320,
    endIdx: 3490,
    severity: 'HIGH',
    peak_score: 0.89,
    weights: { temp_c: 0.64, current_a: 0.22, batt_v: 0.14 },
  },
  {
    id: 'ALT-005',
    type: 'ATTITUDE_LOSS_TRANSIENT',
    startIdx: 4280,
    endIdx: 4365,
    severity: 'CRIT',
    peak_score: 0.98,
    weights: { gyro_rads: 0.35, wheel_rpm: 0.28, batt_v: 0.15, temp_c: 0.08, current_a: 0.08, solar_w: 0.06 },
  },
];

const telemetryLines = ['timestamp,batt_v,temp_c,current_a,gyro_rads,solar_w,wheel_rpm'];
const scoreLines = ['timestamp,anomaly_score'];
const timestamps = new Array(ROWS);
const scoresArr = new Array(ROWS);

for (let i = 0; i < ROWS; i++) {
  const ts = new Date(START_MS + i * 60_000).toISOString();
  timestamps[i] = ts;

  const phase = (2 * Math.PI * i) / ORBIT_MIN;
  const slowDrift = Math.sin((2 * Math.PI * i) / 1440);
  const sunlit = Math.max(0, Math.sin(phase));
  const eclipse = sunlit < 0.05 ? 1 : 0;

  // Baseline orbital values with realistic noise
  let solar_w = eclipse ? Math.max(0, 1.8 * rand()) : 420 * Math.pow(sunlit, 0.72) + 18 * slowDrift + 6 * gauss();
  let batt_v = 28.45 + 0.52 * Math.sin(phase - 0.35) - 0.25 * eclipse + 0.06 * gauss();
  let temp_c = 22.8 + 5.8 * Math.sin(phase - 0.75) + 1.1 * slowDrift + 0.22 * gauss();
  let current_a = 4.65 + 1.05 * (eclipse ? 0.65 : 0.2 * Math.cos(phase)) + 0.25 * Math.sin(phase * 2) + 0.11 * gauss();
  let gyro_rads = 0.0022 * Math.sin(phase * 3) + 0.0011 * Math.cos(phase * 0.5) + 0.0014 * gauss();
  let wheel_rpm = 2190 + 135 * Math.sin(phase * 2 + 0.4) + 45 * slowDrift + 12 * gauss();

  // Baseline anomaly score (low background noise)
  let score = clamp(0.05 + 0.035 * Math.abs(gauss()) + 0.015 * Math.sin(phase * 0.5), 0.01, 0.22);

  // Inject anomalies
  for (const a of anomalies) {
    if (i >= a.startIdx && i <= a.endIdx) {
      const len = a.endIdx - a.startIdx;
      const u = (i - a.startIdx) / len; // 0..1
      const env = Math.sin(Math.PI * u); // smooth bell envelope
      const sharp = Math.pow(env, 0.55);

      if (a.id === 'ALT-001') {
        // Gradual solar panel occlusion dip
        solar_w *= 1 - 0.72 * env;
        batt_v -= 1.35 * env;
        current_a += 0.7 * env;
      } else if (a.id === 'ALT-002') {
        // Sharp battery brownout + load spike
        const spike = Math.exp(-Math.pow((u - 0.48) / 0.16, 2));
        batt_v -= 3.9 * spike + 0.9 * env;
        current_a += 3.8 * spike + 0.8 * env;
        temp_c += 3.4 * env;
      } else if (a.id === 'ALT-003') {
        // Reaction wheel high-frequency runaway oscillation
        const osc = Math.sin(u * Math.PI * 16);
        wheel_rpm += 690 * osc * sharp + 340 * env;
        gyro_rads += 0.029 * Math.sin(u * Math.PI * 12) * sharp;
        current_a += 1.9 * Math.abs(osc) * env;
      } else if (a.id === 'ALT-004') {
        // Sustained thermal radiator failure ramp
        const ramp = u < 0.75 ? u / 0.75 : 1 - (u - 0.75) / 0.25 * 0.55;
        temp_c += 21.5 * ramp + 0.9 * gauss();
        current_a += 2.1 * ramp;
        batt_v -= 1.15 * ramp;
      } else if (a.id === 'ALT-005') {
        // Critical multi-channel attitude loss transient
        const burst = Math.exp(-Math.pow((u - 0.42) / 0.14, 2));
        gyro_rads += 0.082 * burst * Math.sin(u * Math.PI * 22) + 0.03 * env;
        wheel_rpm += 1180 * burst - 450 * Math.sin(u * Math.PI * 8) * env;
        batt_v -= 3.2 * burst + 1.1 * env;
        temp_c += 9.5 * env;
        current_a += 4.3 * burst;
        solar_w *= 1 - 0.65 * burst;
      }

      const targetScore = 0.24 + (a.peak_score - 0.24) * sharp + 0.025 * gauss();
      score = Math.max(score, clamp(targetScore, 0, 0.999));
    }
  }

  telemetryLines.push(
    [
      ts,
      round(batt_v, 3),
      round(temp_c, 2),
      round(current_a, 3),
      round(gyro_rads, 5),
      round(Math.max(0, solar_w), 2),
      round(wheel_rpm, 1),
    ].join(',')
  );

  const finalScore = round(score, 4);
  scoresArr[i] = finalScore;
  scoreLines.push(`${ts},${finalScore}`);
}

// Normalize channel_contributions to sum to exactly 1.0000
// and compute peak_score directly from the generated anomaly_scores slice.
const alerts = anomalies.map((a) => {
  const contribs = {
    batt_v: 0,
    temp_c: 0,
    current_a: 0,
    gyro_rads: 0,
    solar_w: 0,
    wheel_rpm: 0,
    ...a.weights,
  };
  const keys = Object.keys(contribs);
  const sum = keys.reduce((acc, k) => acc + contribs[k], 0);
  let running = 0;
  keys.forEach((k, idx) => {
    if (idx === keys.length - 1) {
      contribs[k] = round(Math.max(0, 1 - running), 4);
    } else {
      contribs[k] = round(contribs[k] / sum, 4);
      running += contribs[k];
    }
  });

  let actualPeak = 0;
  for (let i = a.startIdx; i <= a.endIdx; i++) {
    if (scoresArr[i] > actualPeak) actualPeak = scoresArr[i];
  }

  return {
    id: a.id,
    type: a.type,
    start_time: timestamps[a.startIdx],
    end_time: timestamps[a.endIdx],
    peak_score: round(actualPeak, 4),
    severity: a.severity,
    channel_contributions: contribs,
  };
});

fs.writeFileSync(path.join(OUT_DIR, 'telemetry.csv'), telemetryLines.join('\n') + '\n', 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'anomaly_scores.csv'), scoreLines.join('\n') + '\n', 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'alerts.json'), JSON.stringify(alerts, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'channels.json'), JSON.stringify(channels, null, 2) + '\n', 'utf8');

console.log(`Generated: telemetry=${ROWS} rows, scores=${ROWS} rows, alerts=${alerts.length}, channels=${channels.length}`);
