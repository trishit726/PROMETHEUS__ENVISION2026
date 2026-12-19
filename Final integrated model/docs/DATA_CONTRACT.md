# Data Contract & Real Dataset Integration

All telemetry, anomaly scores, alert windows, channel definitions, and vehicle metadata are loaded from `public/data/` exclusively through **`src/data/adapter.js`**.

## 1. File Schemas

### `public/data/telemetry.csv`
CSV with a header row. Default mock dataset contains `5,000` rows at 1-minute intervals (`2026-12-15T00:00:00.000Z` to `2026-12-18T11:19:00.000Z`).

| Column | Type | Unit | Description |
|---|---|---|---|
| `timestamp` | ISO-8601 UTC string | UTC | Sample timestamp, parsed via `Date.parse()` |
| `batt_v` | number | `V` | Battery bus voltage |
| `temp_c` | number | `C` | Core thermal plate temperature |
| `current_a` | number | `A` | Bus load current |
| `gyro_rads` | number | `rad/s` | Gyro Z-axis angular rate |
| `solar_w` | number | `W` | Solar array power output |
| `wheel_rpm` | number | `RPM` | Reaction wheel 02 speed |

Example:
```csv
timestamp,batt_v,temp_c,current_a,gyro_rads,solar_w,wheel_rpm
2026-12-15T00:00:00.000Z,28.017,18.61,5.146,-0.00068,0.44,2227.5
```

---

### `public/data/anomaly_scores.csv`
CSV with a header row. Default mock dataset contains `5,000` rows aligned to `telemetry.csv` timestamps.

| Column | Type | Range | Description |
|---|---|---|---|
| `timestamp` | ISO-8601 UTC string | UTC | Sample timestamp |
| `anomaly_score` | number | `[0, 1]` | Windowed reconstruction-error score (`>= 0.70` breaches threshold) |

Example:
```csv
timestamp,anomaly_score
2026-12-15T00:00:00.000Z,0.0529
```

---

### `public/data/alerts.json`
JSON array of flagged anomaly windows.

| Field | Type | Description |
|---|---|---|
| `id` | string | Unique identifier (e.g., `"ALT-001"`, rendered as `A-001` on chart tags) |
| `type` | string | Optional fault class label (defaults to `"ANOMALY"`) |
| `start_time` | ISO-8601 UTC string | Window start timestamp |
| `end_time` | ISO-8601 UTC string | Window end timestamp |
| `peak_score` | number | Maximum `anomaly_score` in `[0, 1]` within `[start_time, end_time]` |
| `severity` | string | `"LOW"` \| `"MED"` \| `"HIGH"` \| `"CRIT"` |
| `channel_contributions` | object | Map of `channelKey -> share`, normalized so values sum to `1.0` |

Example:
```json
{
  "id": "ALT-005",
  "type": "ATTITUDE_LOSS_TRANSIENT",
  "start_time": "2026-12-17T23:20:00.000Z",
  "end_time": "2026-12-18T00:45:00.000Z",
  "peak_score": 0.999,
  "severity": "CRIT",
  "channel_contributions": {
    "batt_v": 0.15,
    "temp_c": 0.08,
    "current_a": 0.08,
    "gyro_rads": 0.35,
    "solar_w": 0.06,
    "wheel_rpm": 0.28
  }
}
```

---

### `public/data/channels.json`
JSON array defining each monitored channel's metadata, monochrome line style, and nominal envelope.

| Field | Type | Description |
|---|---|---|
| `key` | string | Telemetry column key (must match internal key) |
| `label` | string | Human-readable subsystem label |
| `unit` | string | Engineering unit (`V`, `C`, `A`, `rad/s`, `W`, `RPM`) |
| `line_style` | string | `"solid"` \| `"dash"` \| `"dot"` \| `"dashdot"` \| `"longdash"` |
| `normal_min` | number | Lower nominal bound (used by Heatmap & Channel Health) |
| `normal_max` | number | Upper nominal bound (used by Heatmap & Channel Health) |

---

### `public/data/manifest.json`
JSON object supplying vehicle and orbital shell metadata.

```json
{
  "vehicle": "SAT-07",
  "orbit": 4182,
  "link": "NOMINAL",
  "alt_km": 542,
  "inc_deg": 97.4,
  "epoch": "2026-12-19T08:13:00Z"
}
```

## 2. Plugging In Your Real Dataset

1. Replace the 5 files inside `public/data/` with your mission files.
2. Open `src/data/adapter.js` and edit **`COLUMN_MAP`** to map your real CSV/JSON column names to the internal keys:
   ```js
   export const COLUMN_MAP = {
     telemetry: {
       timestamp: 'utc_time',
       batt_v: 'bus_voltage',
       // ...
     },
     // ...
   };
   ```
3. Ensure all timestamps parse cleanly with `Date.parse()` (ISO-8601 UTC recommended, e.g., `2026-12-15T00:00:00.000Z`).
4. If you add or remove channels, update `channels.json` and the `getTelemetry()` row mapper in `src/data/adapter.js` so every key in `channels.json` exists on each returned telemetry row.
5. Run `npm run build` and `npm run preview` to verify.
