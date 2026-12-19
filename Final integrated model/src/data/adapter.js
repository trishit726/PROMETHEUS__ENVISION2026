/**
 * ============================================================================
 * SINGLE DATA ADAPTER — Spacecraft Anomaly Intelligence
 * ============================================================================
 * This file is the ONLY place in the app that fetches, parses, or maps raw
 * data files from `public/data`. Components never fetch or hardcode data.
 *
 * EXPECTED SOURCE FILES & SCHEMAS (under /public/data/):
 *
 * 1. telemetry.csv (CSV, header row required)
 *    Expected columns (rename via COLUMN_MAP.telemetry if yours differ):
 *      - timestamp  : ISO-8601 UTC string (e.g. "2026-12-15T00:00:00.000Z")
 *      - batt_v     : number (Battery bus voltage, V)
 *      - temp_c     : number (Core thermal plate temperature, C)
 *      - current_a  : number (Bus load current, A)
 *      - gyro_rads  : number (Gyro rate, rad/s)
 *      - solar_w    : number (Solar array output, W)
 *      - wheel_rpm  : number (Reaction wheel speed, RPM)
 *    Internal return shape (Array<TelemetryRow>):
 *      { timestamp: string, timeMs: number, batt_v: number, temp_c: number,
 *        current_a: number, gyro_rads: number, solar_w: number, wheel_rpm: number }
 *
 * 2. anomaly_scores.csv (CSV, header row required)
 *    Expected columns (rename via COLUMN_MAP.scores):
 *      - timestamp      : ISO-8601 UTC string
 *      - anomaly_score  : number in [0, 1]
 *    Internal return shape (Array<ScoreRow>):
 *      { timestamp: string, timeMs: number, anomaly_score: number }
 *
 * 3. alerts.json (JSON array of objects)
 *    Expected fields (rename via COLUMN_MAP.alerts):
 *      - id                    : string (unique alert ID, e.g. "ALT-001")
 *      - start_time            : ISO-8601 UTC string
 *      - end_time              : ISO-8601 UTC string
 *      - peak_score            : number in [0, 1]
 *      - severity              : "LOW" | "MED" | "HIGH" | "CRIT"
 *      - channel_contributions : Record<channelKey, number> summing to 1.0
 *      - type                  : optional string label (defaults to "ANOMALY")
 *    Internal return shape (Array<AlertRecord>):
 *      { id, type, start_time, end_time, startMs, endMs, peak_score,
 *        severity, channel_contributions }
 *
 * 4. channels.json (JSON array of objects)
 *    Expected fields (rename via COLUMN_MAP.channels):
 *      - key        : string (matches telemetry column key)
 *      - label      : string (display name)
 *      - unit       : string (engineering unit)
 *      - line_style : "solid" | "dash" | "dot" | "dashdot" | "longdash"
 *      - normal_min : number
 *      - normal_max : number
 *    Internal return shape (Array<ChannelMeta>)
 *
 * 5. manifest.json (JSON object, optional shell metadata)
 *    { vehicle, orbit, link, mode, epoch, channels[], ticker[] }
 * ============================================================================
 */

const DATA_ROOT = '/data';

/**
 * RENAME YOUR REAL DATASET COLUMNS / FIELDS HERE.
 * Format: { internalKey: 'columnNameInYourFile' }
 */
export const COLUMN_MAP = {
  telemetry: {
    timestamp: 'timestamp',
    batt_v: 'batt_v',
    temp_c: 'temp_c',
    current_a: 'current_a',
    gyro_rads: 'gyro_rads',
    solar_w: 'solar_w',
    wheel_rpm: 'wheel_rpm',
  },
  scores: {
    timestamp: 'timestamp',
    anomaly_score: 'anomaly_score',
  },
  alerts: {
    id: 'id',
    type: 'type',
    start_time: 'start_time',
    end_time: 'end_time',
    peak_score: 'peak_score',
    severity: 'severity',
    channel_contributions: 'channel_contributions',
  },
  channels: {
    key: 'key',
    label: 'label',
    unit: 'unit',
    line_style: 'line_style',
    normal_min: 'normal_min',
    normal_max: 'normal_max',
  },
};

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim());
  const rows = new Array(lines.length - 1);

  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(',');
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = cells[j] !== undefined ? cells[j].trim() : '';
    }
    rows[i - 1] = obj;
  }
  return rows;
}

async function fetchText(filename) {
  const res = await fetch(`${DATA_ROOT}/${filename}`);
  if (!res.ok) {
    throw new Error(`ADAPTER_FETCH_FAILED: ${filename} (${res.status})`);
  }
  return res.text();
}

async function fetchJson(filename) {
  const res = await fetch(`${DATA_ROOT}/${filename}`);
  if (!res.ok) {
    throw new Error(`ADAPTER_FETCH_FAILED: ${filename} (${res.status})`);
  }
  return res.json();
}

export async function getManifest() {
  return fetchJson('manifest.json');
}

export async function getTelemetry() {
  const raw = await fetchText('telemetry.csv');
  const map = COLUMN_MAP.telemetry;
  return parseCsv(raw).map((r) => {
    const timestamp = r[map.timestamp];
    return {
      timestamp,
      timeMs: Date.parse(timestamp),
      batt_v: Number(r[map.batt_v]),
      temp_c: Number(r[map.temp_c]),
      current_a: Number(r[map.current_a]),
      gyro_rads: Number(r[map.gyro_rads]),
      solar_w: Number(r[map.solar_w]),
      wheel_rpm: Number(r[map.wheel_rpm]),
    };
  });
}

export async function getScores() {
  const raw = await fetchText('anomaly_scores.csv');
  const map = COLUMN_MAP.scores;
  return parseCsv(raw).map((r) => {
    const timestamp = r[map.timestamp];
    return {
      timestamp,
      timeMs: Date.parse(timestamp),
      anomaly_score: Number(r[map.anomaly_score]),
    };
  });
}

export async function getAlerts() {
  const raw = await fetchJson('alerts.json');
  const map = COLUMN_MAP.alerts;
  return raw.map((r) => ({
    id: String(r[map.id]),
    type: r[map.type] ? String(r[map.type]) : 'ANOMALY',
    start_time: r[map.start_time],
    end_time: r[map.end_time],
    startMs: Date.parse(r[map.start_time]),
    endMs: Date.parse(r[map.end_time]),
    peak_score: Number(r[map.peak_score]),
    severity: String(r[map.severity]).toUpperCase(),
    channel_contributions: { ...(r[map.channel_contributions] || {}) },
  }));
}

export async function getChannels() {
  const raw = await fetchJson('channels.json');
  const map = COLUMN_MAP.channels;
  return raw.map((r) => ({
    key: String(r[map.key]),
    label: String(r[map.label]),
    unit: String(r[map.unit]),
    line_style: String(r[map.line_style] || 'solid'),
    normal_min: Number(r[map.normal_min]),
    normal_max: Number(r[map.normal_max]),
  }));
}
