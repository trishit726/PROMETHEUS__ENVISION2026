# PROMETHEUS Event Monitor

A historical ESA Mission 2 telemetry dashboard with the original animated landing page, a working model replay, alert review, and an interactive EDA explorer.

## Run locally

Install Node.js 20 or newer, then run

```powershell
npm install
npm run dev
```

Open the URL printed by Vite, normally http://localhost:5173. For a production build run `npm run build`, followed by `npm run preview`. The `dist` directory can be served from the root of a static web host. Opening index.html directly from disk is unsupported.

## Explore

- Open Dashboard shows the frozen model's historical test metrics.
- Telemetry replay supports play, pause, window navigation, channel selection, score and threshold charts, and the largest channel deviations.
- Alert episodes can be filtered by historical annotation overlap and inspected in the replay.
- EDA offers a channel and date selector, hourly observations and ranges, annotation overlays, interactive research figures, and saved notebook plots.
- The SPD geometry figure is a separate synthetic illustration. It is not the score used by Event Monitor v1.

## Model and interpretation

The included frozen model is `models/PROMETHEUS_Event_Monitor_v1.npz`. The browser uses its exported centers, scales and threshold in `public/event-monitor/model.json`, with historical 30-minute channel means in `means.f32`. It computes the mean of the three largest absolute robustly scaled channel-mean deviations across 47 channels. The threshold is 8.953077667130533. Scores are unbounded and are not probabilities. The model was evaluated against the union of Anomaly and Rare Event annotations. A flag is a review signal and does not establish a physical fault.

The held-out test results are 95.72% window precision, 53.73% window recall, 89.72% event precision and 83.50% event recall. Strict anomaly event recall is 1 of 5 (20%). Event recall counts reference events with any overlapping flagged window. The replay uses recorded test windows and does not connect to a live spacecraft feed.

Channel and subsystem identifiers are anonymized. Physical sensor identities cannot be inferred reliably from values alone. The explorer uses the available metadata and shows units only when supplied.

## Verification

Run `npm test` to verify replay scoring against the stored test-window and episode counts. Run `npm run build` to check the production bundle. The browser recomputes scores from the exported feature values. The original evaluation metrics are retained in `models/metrics.json`.

## Assets and provenance

EDA series and annotation overlays derive from the cleaned ESA Mission 2 data. Interactive research figures and saved plots are from the project’s original Mission 2 and Event Monitor notebooks. Original UI documentation is preserved in `docs/original-ui-readme.md`. The landing spacecraft illustration is decorative. Original asset credits and license information remain in the project documentation and LICENSE.
