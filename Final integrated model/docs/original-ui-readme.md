# Spacecraft Anomaly Intelligence (`SAT-07`)

**Satellite telemetry monitoring dashboard with explainable anomaly alerts**

[![React](https://img.shields.io/badge/React-18.3.1-000000?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4.11-000000?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4.14-000000?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Plotly.js](https://img.shields.io/badge/Plotly.js-2.35.2-000000?style=flat-square&logo=plotly&logoColor=white)](https://plotly.com/javascript/)
[![Three.js](https://img.shields.io/badge/Three.js-0.169.0-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-000000?style=flat-square)](./LICENSE)
[![Build](https://img.shields.io/badge/Vite_Build-Passing-000000?style=flat-square)](#15-performance)

zero border radius, tabular engineering readouts, interactive Plotly.js diagnostics, a procedural Three.js 3D spacecraft model, and a single plug-and-play data adapter layer.

- **Repository:** https://github.com/Sameerkaradbhajne/spacecraft-anomaly-intelligence
- **Local Preview:** `http://localhost:5173` (via `npm run dev`)
- **Team:** `TEAM <YOUR TEAM NAME>`
- **Hackathon / Round:** Datathon — Round 2: Data Visualization

---

## Table of Contents

1. [Title & Links](#spacecraft-anomaly-intelligence-sat-07) · 2. [Visual Showcase](#2-visual-showcase) · 3. [Problem Statement](#3-problem-statement) · 4. [Solution Overview](#4-solution-overview) · 5. [Round 2 Requirements Checklist](#5-round-2-requirements-checklist) · 6. [Features](#6-features) · 7. [3D Satellite Model](#7-3d-satellite-model) · 8. [Design System](#8-design-system) · 9. [Tech Stack](#9-tech-stack) · 10. [Architecture](#10-architecture) · 11. [Data Contract & Real Dataset Integration](#11-data-contract-and-real-dataset-integration) · 12. [Getting Started](#12-getting-started) · 13. [Configuration](#13-configuration) · 14. [Usage Guide](#14-usage-guide) · 15. [Performance](#15-performance) · 16. [Methodology & Roadmap (Round 3)](#16-methodology-and-roadmap-round-3) · 17. [Known Limitations](#17-known-limitations) · 18. [Image & Data Credits](#18-image-and-data-credits) · 19. [Team](#19-team) · 20. [License](#20-license)

---

## 2. Visual Showcase

![Close-up monochrome spacecraft solar array wing used in the dashboard interlude band](./public/images/interlude-solar-array.webp)

| Asset | Section | Subject |
|---|---|---|
| [`hero-earth-limb.webp`](./public/images/hero-earth-limb.webp) | Hero Backdrop | Earth horizon limb behind the 12-column grid and 3D spacecraft |
| [`interlude-solar-array.webp`](./public/images/interlude-solar-array.webp) | Interlude Band | Solar array truss between Overview and Telemetry |
| [`insight-battery.webp`](./public/images/insight-battery.webp) | `04 / Insights` (`FIG 02`) | Cylindrical lithium battery cell pack |
| [`insight-orbit.webp`](./public/images/insight-orbit.webp) | `04 / Insights` (`FIG 03`) | Curved orbital horizon |
| [`insight-gyro.webp`](./public/images/insight-gyro.webp) | `04 / Insights` (`FIG 04`) | Machined reaction wheel bearing assembly |
| [`insight-thermal.webp`](./public/images/insight-thermal.webp) | `04 / Insights` (`FIG 05`) | Thermal radiator ribs and foil insulation |
| [`footer-horizon.webp`](./public/images/footer-horizon.webp) | Footer | Orbital horizon behind closing title |

> **Note on live UI screenshots:** Automated headless browser screenshot capture (`docs/screenshots/`) could not be run in this offline environment. Start `npm run dev` and visit `http://localhost:5173` to inspect the live rendered Hero, Overview, Telemetry, Alerts, and Insights views in both dark and inverted light themes.

---

## 3. Problem Statement

Spacecraft operate in harsh orbital environments where physical repair is impossible once deployed. A single satellite streams dozens of coupled telemetry channels across power, thermal, and attitude subsystems on every pass. Fixed single-channel thresholds frequently miss slow multivariate drift or trigger noisy false alarms without context. Meanwhile, ground operators rarely receive labeled fault history and must triage unexplained alerts under strict pass-window deadlines. Delayed or misattributed fault diagnosis risks irreversible subsystem degradation or mission loss.

---

## 4. Solution Overview

**Spacecraft Anomaly Intelligence** consolidates multichannel orbital telemetry, anomaly scores, alert triage, per-channel attribution, and distribution diagnostics into a zero-distraction monochrome workspace.

- **Target users:** Satellite operators, mission control engineers, space agencies, and space-tech telemetry teams.
- **Key benefits:** Earlier fault awareness across coupled channels, trustworthy alerts backed by per-channel contribution shares, reduced manual plot inspection, and clearer evidence for preventive operational decisions.

---

## 5. Round 2 Requirements Checklist

| Requirement | Implementation | Source File | Status |
|---|---|---|---|
| Time-series plots for selectable channels | Stacked shared-x subplots with channel toggle chips and `MAX_SCATTER_POINTS = 1500` min/max downsampling | [`src/sections/Telemetry.jsx`](./src/sections/Telemetry.jsx) | Done |
| Normal vs abnormal comparison | Side-by-side `BOX` / `HIST` plot, `Δσ` shift readout, and `mean / std / min / max / delta` table synced to time range | [`src/sections/Alerts.jsx`](./src/sections/Alerts.jsx) | Done |
| Anomaly counts & scores across time/channels | Anomaly score trace (`0.70` threshold + breach markers), timestamp-joined heatmap, and per-channel bar chart | [`src/sections/Telemetry.jsx`](./src/sections/Telemetry.jsx) | Done |
| Filters for parameter & time range | Sticky filter bar (`6H`, `24H`, `3D`, `ALL`, custom UTC, channel toggles, `JUMP TO ALERT`, `RESET`) via `FilterContext` | [`src/data/FilterContext.jsx`](./src/data/FilterContext.jsx) | Done |
| 3 to 5 data-derived insights | 4 numbered editorial cards: top alert channel, orbit phase clustering, peak score/epoch, max `σ` deviation | [`src/sections/Insights.jsx`](./src/sections/Insights.jsx) | Done |
| Alerts & channel contribution explanation | Sortable alerts table, `CRIT/HIGH/MED/LOW` tags, attribution sentence, contribution bar chart, mini zoom trace | [`src/sections/Alerts.jsx`](./src/sections/Alerts.jsx) | Done |

---

## 6. Features

- **Hero & 3D Satellite:** `100vh` cover on a 12-column hairline grid, masked `Instrument Serif` headline, live UTC/orbit metadata, magnetic CTAs, adapter-driven marquee ticker, and interactive V3 3D spacecraft.
- **Overview (`01`):** Asymmetric `TOTAL ALERTS` count-up anchor (`LOW / MED / HIGH / CRIT` strip), `LATEST ANOMALY SCORE` sparkline, live `SATELLITE HEALTH`, `CHANNELS MONITORED`, and `DATA WINDOW`.
- **Telemetry (`02`):** Synced sticky filter bar, 6-tile **Channel Health** strip (`NORMAL` / `NEAR THRESHOLD` / `IN ALERT`), stacked subplots with dash differentiation, clickable `A-00X` hatched anomaly bands, synced vertical spike line + live hover readout bar, and prev/next `JUMP TO ALERT`.
- **Anomaly Scoring:** Reconstruction-style score trace (`ANOMALY_THRESHOLD = 0.70`), solid square breach markers, channel × time greyscale heatmap, anomaly count per channel, and `METHOD` strip.
- **Alerts (`03`):** Full-width sortable table (`ID`, `START UTC`, `DURATION`, `PEAK SCORE`, `SEVERITY`, `TOP CHANNELS`), `NO ALERTS DETECTED` empty state, and `EXPORT CSV` (`sat07-alerts.csv`).
- **Explainability:** Auto-generated one-line attribution sentence, sorted horizontal channel-contribution bars, and mini zoomed trace of the primary driver channel.
- **Normal vs Abnormal:** `BOX` / `HIST` toggle, `Δσ` shift card, time-range synchronization, and summary statistics table.
- **Insights (`04`):** Four auto-derived analytical cards with inline monochrome visualizations and subsystem figures.
- **Theme, DEMO & Motion:** Dark/light invert toggle (`INV`/`DRK`), one-click `DEMO` button (selects first `CRIT` alert and scrolls to Section `03`), context-aware `mix-blend-mode: difference` cursor (`OPEN`, `ROTATE`, `VIEW`, chart crosshair), `1px` top scroll progress bar, auto-hiding nav, and optional `1.2s` session intro curtain.

---

## 7. 3D Satellite Model

Built purely in code with `@react-three/fiber` and `@react-three/drei` (zero external `.glb`/`.gltf` files), controlled by `SATELLITE_VERSION` in [`src/config.js`](./src/config.js) (`3` = [`SatelliteCanvasV3.jsx`](./src/components/SatelliteCanvasV3.jsx), `2` = V2, `1` = V1).

- **Hardware parts (V3):** Rounded bus with `512×512` directional MLI foil `bumpMap` + `roughnessMap`, two raised tape bands, `512×512` bolted side panels, `5` radiator ribs, S-band patch antenna, optical lens assembly, `4` segmented solar wings with hinge pins and longitudinal truss struts, cylindrical SADM motor housings with collar rings, parabolic dish with `8` rear ribs and `3` feed-horn struts, `2` star trackers with sunshade baffles, `4` RCS thruster quads, `2` rear nozzles, `TubeGeometry` wire harness, whip antenna with `2s` blinking beacon LED, `150` twinkling stars, and tilted orbit ring.
- **Interactions & framing:** `50s` Y-axis auto-rotation, `6s` vertical float, damped mouse parallax, click-drag manual rotation (`3s` idle ease-back), `camera z = 9.0, fov = 30`, and dynamic `fitScale` so full wingspan fits at every angle.
- **Performance & fallbacks:** `React.lazy` code splitting, `dpr={[1, 1.5]}`, `IntersectionObserver` off-screen pause (`frameloop="demand"`), `CanvasErrorBoundary`, `webglcontextlost` listener, and static thin-line [`SatelliteSvgFallback.jsx`](./src/components/SatelliteSvgFallback.jsx).

---

## 8. Design System

- **Monochrome Palette (`src/styles/tokens.js` & `tailwind.config.js`):**

| Hex | Token | Role |
|---|---|---|
| `#000000` | `black` | Primary dark background, light-mode inverse ink |
| `#0A0A0A` | `void` | Primary panel surface, sticky filter bar |
| `#111111` | `ink` | Alternate surface, skeleton base |
| `#1A1A1A` | `graphite` | Table/row hover surface |
| `#2A2A2A` | `rule` | `1px` hairline borders, chart gridlines |
| `#6B6B6B` | `ash` | Subtle decorative labels, crosshairs, secondary chart strokes |
| `#A3A3A3` | `silver` | Essential muted labels, axis tick labels, metadata values |
| `#D4D4D4` | `mist` | Light-mode borders, secondary traces |
| `#F2F2F2` | `paper` | Light-mode panel surface and V3 3D backdrop |
| `#FFFFFF` | `white` | Primary dark-mode ink, inverted priority blocks |

- **Typography:** `Instrument Serif` (display headlines, numerals, section titles), `JetBrains Mono` (UI labels, tables, stats, `tabular-nums`), `Inter Tight` (Hero and Insights descriptive paragraphs).
- **Geometry & Accessibility:** `0px` border radius globally, `1px` hairline rules, 12-column grid, `+` corner crosshairs, `4%` film grain, `1px` focus-visible rings, `aria-expanded` + `Escape` mobile drawer handling, and `prefers-reduced-motion` guards.

---

## 9. Tech Stack

| Technology | Version (`package.json`) | Purpose |
|---|---|---|
| `react` / `react-dom` | `^18.3.1` | Component UI and lazy Suspense boundaries |
| `vite` | `^5.4.11` | Dev server and production bundler |
| `tailwindcss` | `^3.4.14` | Monochrome utility styling and theme tokens |
| `plotly.js-dist-min` / `react-plotly.js` | `^2.35.2` / `^2.6.0` | Stacked time-series, score, heatmap, bar, box, histogram plots |
| `three` / `@react-three/fiber` / `@react-three/drei` | `^0.169.0` / `^8.17.10` / `^9.117.3` | Procedural 3D satellite viewport |
| `framer-motion` | `^11.11.17` | Mask reveals, scroll progress, parallax, cursor springs |
| `lenis` | `^1.1.16` | Smooth wheel scrolling and offset section navigation |
| `lucide-react` | `^0.460.0` | Technical monochrome UI icons |

---

## 10. Architecture

Deeper technical details live in [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).

```mermaid
flowchart LR
  Data["public/data/\nCSV & JSON"] --> Adapter["src/data/adapter.js\nCOLUMN_MAP"]
  Adapter --> Hook["useData()"]
  Hook --> Sections["Hero / Overview / Telemetry / Alerts / Insights"]
  Filters["FilterContext"] <--> Sections
  Sections --> Charts["Plotly Charts & 3D Viewport"]
```

```mermaid
flowchart LR
  RealData["Real Mission Telemetry\n+ Model Inference"] --> Adapter["src/data/adapter.js\n(Rename via COLUMN_MAP)"]
  Adapter --> Dashboard["SAT-07 Dashboard UI"]
```

```text
├── public/
│   ├── data/                   # telemetry.csv, anomaly_scores.csv, alerts.json, channels.json, manifest.json
│   └── images/                 # 7 local monochrome .webp assets (384.7 KB total)
├── scripts/
│   └── generate-mock-data.mjs  # Deterministic 5,000-row mock telemetry generator
├── docs/
│   ├── ARCHITECTURE.md         # Data flow, lazy splitting, theme/motion architecture
│   └── DATA_CONTRACT.md        # Complete schema reference & troubleshooting
└── src/
    ├── config.js               # Feature flags, TEAM_NAME, ANOMALY_THRESHOLD
    ├── data/                   # adapter.js (single data boundary) & FilterContext.jsx
    ├── hooks/                  # LenisContext.jsx, useData.js, useTheme.js, useUtcClock.js
    ├── components/             # TopNav, Logo, CustomCursor, Magnetic, Figure, ChannelHealth, etc.
    ├── sections/               # Hero, Overview, Telemetry (lazy), Alerts (lazy), Insights
    ├── styles/                 # tokens.js & globals.css
    └── utils/                  # plotlyTheme.js
```

---

## 11. Data Contract and Real Dataset Integration

Full field specifications are documented in [`docs/DATA_CONTRACT.md`](./docs/DATA_CONTRACT.md).

| File | Required Columns / Fields | Example |
|---|---|---|
| `telemetry.csv` | `timestamp, batt_v, temp_c, current_a, gyro_rads, solar_w, wheel_rpm` | `2026-12-15T00:00:00.000Z,28.017,18.61,5.146,-0.00068,0.44,2227.5` |
| `anomaly_scores.csv` | `timestamp, anomaly_score` (`0`–`1`) | `2026-12-15T00:00:00.000Z,0.0529` |
| `alerts.json` | `id, type, start_time, end_time, peak_score, severity, channel_contributions` | `{"id":"ALT-005","severity":"CRIT","peak_score":0.999,...}` |
| `channels.json` | `key, label, unit, line_style, normal_min, normal_max` | `{"key":"batt_v","unit":"V","line_style":"solid",...}` |
| `manifest.json` | `vehicle, orbit, link, alt_km, inc_deg, epoch` | `{"vehicle":"SAT-07","orbit":4182,"link":"NOMINAL",...}` |

**How to plug in your real dataset:**
1. Replace the 5 files in `public/data/` with your real CSV/JSON outputs.
2. Edit only `COLUMN_MAP` in [`src/data/adapter.js`](./src/data/adapter.js) to map your column names to the internal keys.
3. Ensure timestamps parse cleanly via `Date.parse()` (ISO-8601 UTC recommended).
4. If adding or removing channels, update `channels.json` and the row mapper in `getTelemetry()`.

| Symptom | Cause | Fix |
|---|---|---|
| Empty charts / `ADAPTER ERROR` | Missing file or header mismatch in `public/data/` | Verify filenames and `COLUMN_MAP` keys in `src/data/adapter.js` |
| Misaligned heatmap or blank ranges | Non-ISO timestamps returning `NaN` from `Date.parse()` | Format timestamps as ISO-8601 UTC (`YYYY-MM-DDTHH:mm:ss.000Z`) |
| Missing channel subplot | Key mismatch between `channels.json` and `telemetry.csv` | Ensure `channels.json` `key` matches `getTelemetry()` output keys |

---

## 12. Getting Started

**Prerequisites:** Node.js `v18+` (verified on Node `v24.13.0`, npm `11.6.2`).

```bash
npm install
```

```bash
npm run dev       # Start Vite dev server at http://localhost:5173
```

```bash
npm run build     # Build production bundle into dist/
```

```bash
npm run preview   # Serve dist/ locally at http://localhost:4173
```

```bash
node scripts/generate-mock-data.mjs   # Regenerate deterministic mock data in public/data/
```

---

## 13. Configuration

All feature flags and constants live in [`src/config.js`](./src/config.js):

| Constant | Default | Effect |
|---|---|---|
| `TEAM_NAME` | `'TEAM <YOUR TEAM NAME>'` | Team credit displayed in the footer |
| `SATELLITE_VERSION` | `3` | `3` loads V3 aerospace satellite, `2` loads V2, `1` loads legacy V1 |
| `USE_SATELLITE_V2` | `true` | Legacy fallback flag when `SATELLITE_VERSION` is not `3` |
| `IMAGES_ENABLED` | `true` | Toggles Hero limb, Interlude band, Insights figures, and Footer horizon |
| `INTRO_ENABLED` | `true` | Toggles the session-once `1.2s` mono intro curtain |
| `ANOMALY_THRESHOLD` | `0.7` | Shared threshold across Overview sparkline, Telemetry score plot/`METHOD`, and Insights gauge |

---

## 14. Usage Guide

**60-Second Demo Walkthrough:**
1. Load the page — observe the `1.2s` intro curtain, masked Hero headline, and interactive 3D `SAT-07` spacecraft.
2. Click **`DEMO`** in the top nav — selects `ALT-005` (`CRIT`, `0.999`) and smooth-scrolls to `03 / ALERTS`.
3. Inspect the **Explainability** sentence, contribution bars, and mini zoom trace; toggle **`BOX` / `HIST`** in **Normal vs Abnormal**.
4. Scroll to `02 / TELEMETRY` — toggle channel chips, switch `6H / 24H / 3D / ALL`, step through `JUMP TO ALERT`, or click any `A-00X` band label.
5. Click **`INV` / `DRK`** in the top nav to preview full monochrome light-mode inversion.

**Keyboard & Mouse Tips:** Click-drag the 3D satellite to inspect rear dish ribs (`3s` auto-resume); press `Tab` + `Enter` on Alerts table rows to select; press `Escape` to close the mobile nav drawer.

---

## 15. Performance

Verified `npm run build` output (`2562` modules):

| Chunk | Minified Size | Gzip Size | Loading |
|---|---:|---:|---|
| `dist/assets/index-*.js` | `351.66 kB` | `109.10 kB` | Initial critical path |
| `dist/assets/index-*.css` | `28.72 kB` | `6.95 kB` | Initial stylesheet |
| `dist/assets/Telemetry-*.js` | `24.47 kB` | `7.99 kB` | Lazy (`React.lazy`) |
| `dist/assets/Alerts-*.js` | `17.48 kB` | `5.88 kB` | Lazy (`React.lazy`) |
| `dist/assets/SatelliteCanvasV3-*.js` | `916.60 kB` | `251.76 kB` | Lazy (`React.lazy`) |
| `dist/assets/plotlyTheme-*.js` | `4,685.90 kB` | `1,420.07 kB` | Shared lazy Plotly chunk |

---

## 16. Methodology & Roadmap (Round 3)

> **Mock Data Notice:** The current Round 2 dashboard runs on deterministic mock telemetry (`public/data/`). No live ML inference server is connected yet.

For Round 3, a windowed multichannel autoencoder / LSTM model will compute `anomaly_score` as windowed reconstruction error, attribute per-channel reconstruction error shares into `alerts.json`, and evaluate precision/recall on held-out orbital windows — plugging directly into `src/data/adapter.js`.

- [x] Round 2: Monochrome UI system, 3D spacecraft, single `adapter.js` boundary, interactive diagnostics
- [ ] Round 3: Train multichannel reconstruction model on mission dataset
- [ ] Round 3: Export model scores & attributions via `adapter.js`
- [ ] Post-hackathon: Live ground-pass streaming ingestion & multi-satellite selector

---

## 17. Known Limitations

- Powered by synthetic orbital telemetry (`scripts/generate-mock-data.mjs`) pending Round 3 model integration.
- `plotly.js-dist-min` (`~1.42 MB` gzip) is required because `plotly.js-basic-dist-min` omits `heatmap`, `box`, and `histogram`.
- Custom cursor effects and radial hero grid glow are disabled on touch devices and under `prefers-reduced-motion: reduce`.

---

## 18. Image & Data Credits

- **Imagery (`public/images/`):** Local monochrome `.webp` assets (`384.7 KB` total) stored directly in the repository (zero external hotlinking).
- **Typography:** `Instrument Serif`, `JetBrains Mono`, and `Inter Tight` via Google Fonts (SIL Open Font License).
- **Libraries:** React, Vite, Tailwind CSS, Plotly.js, Three.js / R3F / Drei, Framer Motion, Lenis, Lucide.

---

## 19. Team

**Mentor / Institution:** `<MENTOR / COLLEGE PLACEHOLDER>`

| Name | Role | Responsibility |
|---|---|---|
| `<MEMBER 1 NAME>` | `<Role>` | Telemetry UI, Design System & 3D Spacecraft |
| `<MEMBER 2 NAME>` | `<Role>` | Data Pipeline, Anomaly Modeling & Explainability |
| `<MEMBER 3 NAME>` | `<Role>` | Validation, Documentation & Presentation |

---

## 20. License

Distributed under the **MIT License**. See [`LICENSE`](./LICENSE) for details. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for contribution guidelines.
