# PROMETHEUS Final Integrated Model

Interactive ESA Mission 2 telemetry dashboard with two selectable models.

| Model | Artifact | Score |
| --- | --- | --- |
| Statistical model | `models/PROMETHEUS_Event_Monitor_v1.npz` | Mean of the three largest absolute robust channel deviations |
| LSTM autoencoder | `models/PROMETHEUS_LSTM_Autoencoder_v1.pt` | Mean squared reconstruction error for the last window of a nine-window sequence |

## Run locally

Install Node.js 20 or newer, then run these commands from this folder.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. In **Event Monitor**, select **Statistical model (.npz)** or **LSTM autoencoder (.pt)**. The replay, threshold, alert episodes, channel details and evaluation metrics follow the selected model.

```bash
npm test
npm run build
npm run preview
```

## Model results

The held-out broad label combines ESA Anomaly and Rare Event annotations.

| Model | Window precision | Window recall | Event recall |
| --- | ---: | ---: | ---: |
| Statistical | 95.72% | 53.73% | 83.50% |
| LSTM | 94.88% | 54.78% | 85.48% |

Strict anomaly detection remains limited. Both models detected 1 of 5 strict anomaly events. Scores are unbounded and their scales differ. An alert indicates a window for review.

## How the replay works

The original model artifacts are included in `models/`. The browser uses exported statistical parameters and LSTM weights from `public/event-monitor/` and `public/event-monitor-lstm/`. LSTM inference follows the saved two-layer encoder and decoder with dropout disabled. Historical scores are precomputed for replay and selected-window reconstruction errors are calculated in the browser. Tests compare browser inference with the exported checkpoint replay.

The dashboard uses historical 30-minute test windows and does not connect to a live spacecraft feed. Channel and subsystem identifiers are anonymized. Interactive EDA and saved research figures are available in the dashboard.
