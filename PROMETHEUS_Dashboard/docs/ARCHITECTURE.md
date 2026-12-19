# Architecture

Detailed technical architecture for **Spacecraft Anomaly Intelligence (`SAT-07`)**.

## 1. Data & State Flow

```mermaid
flowchart LR
  subgraph StaticFiles["public/data/ (Static Assets)"]
    T["telemetry.csv"]
    S["anomaly_scores.csv"]
    A["alerts.json"]
    C["channels.json"]
    M["manifest.json"]
  end

  subgraph Adapter["Single Data Boundary"]
    AD["src/data/adapter.js\n(COLUMN_MAP + parsers)"]
  end

  subgraph State["React Hooks & Context"]
    UD["useData()\nloading / error / reload"]
    FC["FilterContext\nselectedChannels / timeRange / activePreset / selectedAlertId"]
    LC["LenisContext\nsmooth scroll + nav offset"]
    UT["useTheme()\ndark <-> light invert"]
  end

  subgraph Sections["Dashboard Sections"]
    HR["Hero + SatelliteCanvasV3 (lazy)"]
    OV["01 / Overview"]
    IB["InterludeBand"]
    TL["02 / Telemetry (lazy)\n+ ChannelHealth"]
    AL["03 / Alerts (lazy)"]
    IN["04 / Insights"]
  end

  T & S & A & C & M --> AD --> UD
  UD --> HR & OV & TL & AL & IN
  FC <--> OV & TL & AL & IN
  UT --> HR & TL & AL
  LC --> HR & TL
```

## 2. Single Data Boundary (`src/data/adapter.js`)

All network reads go through `fetchText()` and `fetchJson()` in `src/data/adapter.js`, which exposes:

- `getTelemetry()` -> `Array<TelemetryRow>`
- `getScores()` -> `Array<ScoreRow>`
- `getAlerts()` -> `Array<AlertRecord>`
- `getChannels()` -> `Array<ChannelMeta>`
- `getManifest()` -> `ManifestObject`

Every raw column or field name passes through `COLUMN_MAP` before reaching React state. Downstream components consume normalized shapes (`timeMs`, `startMs`, `endMs`, `anomaly_score`, `channel_contributions`, `severity`).

## 3. Shared Filter Synchronization (`src/data/FilterContext.jsx`)

`FilterProvider` wraps the root app in `src/main.jsx` and synchronizes:

| State | Consumers | Effect |
|---|---|---|
| `selectedChannels` | `Telemetry` | Adds/removes stacked subplots, heatmap rows, and channel count bars. Guarded by `initializedRef` in `App.jsx` so deselecting all channels stays empty. |
| `timeRange` & `activePreset` | `Overview`, `Telemetry`, `Alerts`, `Insights` | Filters time-series points, scores, heatmap buckets, and Normal vs Abnormal samples; updates the `ALL DATA` / `FILTERED: ...` badge. |
| `selectedAlertId` | `Telemetry`, `Alerts`, `ChannelHealth` | Highlights the selected anomaly band on stacked charts, highlights the active row in the Alerts table, drives Explainability & Mini Zoom, and flags alert channels in `ChannelHealth`. |

## 4. Code Splitting & Rendering Pipeline

To keep initial load fast despite heavy visualization libraries (`plotly.js-dist-min` and `three`):

- **Critical path (`index` chunk, `351.66 kB` / `109.10 kB` gzip):** `App.jsx`, `TopNav`, `Hero`, `Overview`, `InterludeBand`, `Insights`, `CustomCursor`, `ScrollProgress`, `IntroCurtain`.
- **Lazy 3D chunk (`SatelliteCanvasV3`, `916.60 kB` / `251.76 kB` gzip):** Loaded via `React.lazy` in `Hero.jsx` based on `SATELLITE_VERSION` in `src/config.js`, wrapped in `CanvasErrorBoundary` + `Suspense` with `SatelliteSvgFallback`. Pauses rendering off-screen via `IntersectionObserver`.
- **Lazy Plotly sections (`Telemetry` `24.47 kB`, `Alerts` `17.48 kB`, shared `plotlyTheme` `4,685.90 kB`):** Loaded via `React.lazy` + `Suspense` in `App.jsx` with hairline skeleton fallbacks.
- **Stacked chart performance:** `Telemetry.jsx` uses SVG `type: 'scatter'` (so `line.dash` renders reliably) paired with `downsampleMinMax()` (`MAX_SCATTER_POINTS = 1500`) to preserve sharp spikes without DOM bloat.
- **Heatmap join:** `Telemetry.jsx` joins `anomaly_scores.csv` to `telemetry.csv` using a `Map` keyed by `timeMs`, avoiding positional index drift.

## 5. Theme & Motion Architecture

- **Theme (`useTheme.js` + `globals.css`):** Toggles `data-theme="dark" | "light"` on `<html>`, inverting semantic CSS variables (`--color-bg`, `--color-fg`, etc.) and re-theming Plotly layouts via `src/utils/plotlyTheme.js`. A temporary `data-theme-transitioning="true"` attribute applies a `180ms` surface transition while explicitly excluding `.js-plotly-plot`.
- **Sticky sync (`TopNav.jsx` + `globals.css`):** `TopNav` sets `data-nav-hidden="true" | "false"` on `<html>` when hiding on scroll down, allowing `.telemetry-sticky-bar` to transition smoothly between `top: 56px` and `top: 0px` without wrapping ancestors in `transform` or `overflow: hidden`.
- **Reduced motion:** Respects `prefers-reduced-motion: reduce` across Framer Motion (`<MotionConfig reducedMotion="user">`), Lenis, `CustomCursor`, `Magnetic`, `IntroCurtain`, `InterludeBand` parallax, and `SatelliteCanvasV3`.
