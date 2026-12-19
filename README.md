# PROMETHEUS — Spacecraft Anomaly Intelligence

> **Interactive dashboard:** the React/Vite application in [`PROMETHEUS_Dashboard/`](PROMETHEUS_Dashboard/README.md) compares the exported OPS-SAT-AD models and includes interactive evaluation charts, channel and feature heatmaps, an alert queue, and segment inspection. Run it locally with Node.js 20+ using `cd PROMETHEUS_Dashboard`, `npm ci`, and `npm run dev`.

> **Main Application:** Interactive **Streamlit Satellite Telemetry Monitoring Console** (`app.py`) for exported **ESA OPS-SAT-AD** anomaly detection results — featuring live threshold recomputation, Operator/Analyst view modes, explainable feature attribution, synced telemetry & error localization, data-driven insights, Guided Demo mode, and transparent model evaluation.
>
> This repository also preserves the earlier **ESA Mission 2** exploratory notebook, reference report, geometry comparison, and published interactive Plotly gallery (`docs/`).

[![Open Mission 2 Notebook in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/trishit726/PROMETHEUS__ENVISION2026/blob/main/PS03_Mission2_Rounds_1_2.ipynb)

---

## Main: Spacecraft Anomaly Intelligence Console (ESA OPS-SAT-AD)

A polished, demo-ready, **read-only** Streamlit dashboard that reads exported artifacts from `./outputs` and never trains or fits any model at runtime. Pre-trained `imputer.joblib`, `scaler.joblib`, and `pca.joblib` artifacts are used strictly via `.transform()` for exact per-feature reconstruction residual attribution.

### Quick Start

```bash
pip install -r requirements.txt
streamlit run app.py
```

Run the automated data and component verification suite:

```bash
python selftest.py
```

### Dashboard Pages

1. **Overview** — KPI cards (plus precision, recall, F1, and false alarms in Analyst view), clickable UTC alert timeline, sortable alert queue with progress-bar score column and CSV export, active alerts per channel bar chart, and channel × hour-of-day heatmap.
2. **Segment Investigator** — 0–100 score gauge with threshold marker, synced raw telemetry (`value (raw units)`) + normalized prediction error plot with contiguous `in_alert_band` shading (or whole-segment PCA profile notice for ramp-type anomalies), top-5 residual feature attribution (`Nx nominal median ↑/↓`), plain-English alert summary, normal vs abnormal envelope & side-by-side nearest nominal comparison, per-model scores, triage buttons (`Acknowledge` / `Mark false alarm` / `Escalate`), Previous/Next alert stepping, and self-contained HTML incident report download.
3. **Channel Health** — Per-channel health cards (segment count, alert rate, mean score, plus AUC-PR and recall in Analyst view), score distributions (nominal vs flagged), 2-feature scatter explorer, and Spearman correlation heatmap.
4. **Insights** — Up to 5 live-computed operational insights (zero hard-coded numbers) with supporting Plotly charts and operator takeaways.
5. **Model Evaluation & Transparency** — Model comparison table with chance & all-nominal baselines, test-split PR curves, live confusion matrix & threshold explorer, bootstrap 95% CI, ablation chart (shown when `ablation_table.csv` is exported), model decisions cards (`Kept` / `Localizer-only` / `Baseline / Dropped`), methodology & leakage guardrails, and single-dataset disclaimer.

### Key Console Features

- **Global Sidebar Filters** (shared via `st.session_state`): sensor type (`Magnetometer` for `CADC0872`–`0874`, `Photodiode` for other `CADC*` channels), filtered channel multiselect, segment ID search, UTC date range & time-of-day overlap filter, split selector (`Test` default / `Train` / `All`), live 0–100 alert threshold slider, **Operator view** vs **Analyst view** mode toggle, outcome-tag pre-filter (Analyst view), Reset filters button, live `N of M segments match` counter, and filtered CSV export.
- **Guided Demo Mode** — Sidebar button stepping through curated cases automatically selected from `outcome_tag` (best true positive, localized spike, ramp/whole-segment PCA case, false positive, and false negative), automatically switching to Analyst view for FP/FN review.
- **Schema Resilience** — Missing files or columns never crash the dashboard; a collapsible startup **Schema check** banner names what is missing and hides only dependent panels.

### Current OPS-SAT-AD Test Results Snapshot (529 Test Segments)

| Artifact / Check | Status |
| --- | --- |
| `scores.csv` | 529 test segments, 0 NaNs across all exported score columns |
| `per_timestep_errors.parquet` | Covers 529 / 529 test segments (`cfc_context_False`, `cfc_context_True`, `lstm`, `persistence`) |
| Standalone `pca_score` | AUC-PR **0.904**, ROC-AUC **0.944** (primary detector & residual attribution) |
| Blended `final_score_0_100` | AUC-PR **0.530**, ROC-AUC **0.768** (default boundary threshold inferred at `90.5`: 31 active alerts, 25 TP / 6 FP) |
| `selftest.py` | **10 / 10 PASS** (load time ~1.2s) |

> **Schema note:** `./outputs` currently provides `scores.csv` (using `final_score_0_100` and comma-separated `top_features`), `per_timestep_errors.parquet`, `features.parquet`, `cleaned_segments.parquet`, and pre-trained `.joblib`/`.pt` artifacts. Optional files `metrics.json`, `model_comparison.csv`, `thresholds.json`, and `ablation_table.csv` are adapted/computed live or gracefully hidden when absent.

### Screenshots

- _Overview (Operator View)_ — placeholder
- _Segment Investigator (Localized Spike & Feature Attribution)_ — placeholder
- _Channel Health & Feature Explorer_ — placeholder
- _Data-Driven Insights_ — placeholder
- _Model Evaluation & Transparency_ — placeholder

### Repository Structure

| Path | Purpose |
| --- | --- |
| `app.py` | **Main** Streamlit console, global sidebar filters, Guided Demo mode, and 5 pages |
| `data.py` | Cached data loading (`@st.cache_data`), schema validation, live metrics, bootstrap CI, nominal envelopes |
| `charts.py` | Shared dark mission-control Plotly template and all chart builders |
| `insights.py` | Live-computed insight generators (zero hard-coded statistics) |
| `utils.py` | Design palette, strict channel naming rules, UTC formatting, downsampling, HTML incident report export |
| `selftest.py` | Automated verification suite printing `PASS` / `FAIL` |
| `requirements.txt` | Python dependencies (`streamlit>=1.35`, `plotly`, `pandas`, `numpy`, `pyarrow`, `scikit-learn`, `joblib`) |
| `.streamlit/config.toml` | Dark mission-control Streamlit theme |
| `outputs/` | Exported OPS-SAT-AD telemetry tables, scores, errors, and read-only model artifacts |
| `PS03_Mission2_Rounds_1_2.ipynb` | Earlier ESA Mission 2 exploration, cleaning, and analysis Colab notebook |
| `PROMETHEUS_PS03_ESA_Mission2_Data_Reference_Report_BW.pdf` | ESA Mission 2 data reference report |
| `plot_riemannian_vs_euclidean.py` | Euclidean vs Riemannian covariance geometry visualization script |
| `scripts/build_dashboard.py` | Static generator for the Mission 2 HTML dashboard in `docs/` |
| `docs/` | Published interactive Plotly graph gallery and Mission 2 hourly channel dashboard |
| `PROMETHEUS_Dashboard/` | React/Vite dashboard with OPS-SAT-AD model comparison, heatmaps, alert review, and historical Mission 2 replay |

---

## Archive & Companion Work: ESA Mission 2 Interactive Graph Gallery

Open the [graph gallery](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/index.html) for interactive Plotly charts from the earlier ESA Mission 2 exploratory phase. The gallery is served from the public repository through the third-party RawGitHack renderer. Use the chart toolbar to zoom and reset, hover for values, and select legend entries to show or hide series.

**[Open the Mission 2 channel dashboard](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/dashboard.html)** to switch between all Mission 2 channels, choose dates, and view ESA annotation intervals. The dashboard uses published hourly summaries. Missing physical units appear as "unit unavailable."

| Graph | Interactive view |
| --- | --- |
| Sampling intervals by channel | [Explore](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/sampling_intervals.html) |
| Annotation categories | [Explore](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/annotation_categories.html) |
| Hourly channel correlations | [Explore](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/hourly_correlations.html) |
| Anomaly intervals by channel | [Explore](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/anomaly_intervals_by_channel.html) |
| Annotation timeline | [Explore](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/annotation_timeline.html) |
| Saved example telemetry view | [Explore](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/example_telemetry.html) |
| Euclidean and Riemannian geometry | [Explore](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/riemannian_vs_euclidean.html) |

The gallery contains saved chart views. The full channel and date selector runs in the [Colab notebook](https://colab.research.google.com/github/trishit726/PROMETHEUS__ENVISION2026/blob/main/PS03_Mission2_Rounds_1_2.ipynb).

### Graph Previews

#### Sampling intervals
[![Sampling intervals](docs/previews/sampling_intervals.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/sampling_intervals.html)

#### Annotation categories
[![Annotation categories](docs/previews/annotation_categories.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/annotation_categories.html)

#### Hourly correlations
[![Hourly correlations](docs/previews/hourly_correlations.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/hourly_correlations.html)

#### Anomaly intervals by channel
[![Anomaly intervals](docs/previews/anomaly_intervals_by_channel.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/anomaly_intervals_by_channel.html)

#### Annotation timeline
[![Annotation timeline](docs/previews/annotation_timeline.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/annotation_timeline.html)

#### Geometry comparison
[![Geometry comparison](docs/previews/riemannian_vs_euclidean.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/riemannian_vs_euclidean.html)

### Run the Mission 2 Notebook

Open [PS03_Mission2_Rounds_1_2.ipynb](PS03_Mission2_Rounds_1_2.ipynb) in Colab and run the cells in order. The notebook downloads the approximately 4.1 GB Mission 2 archive and needs additional runtime disk space for extraction and cleaning. Wait for cleaning to complete before running the analysis cells.

The ESA channels are anonymized. Charts use the published channel and subsystem identifiers. Physical sensor names cannot be reliably inferred from normalized values.

---

## Data Attribution & Disclaimer

- **ESA OPS-SAT-AD** exported test/train telemetry artifacts used by the main Streamlit console (`./outputs`). Evaluated on one dataset (529 test segments); not validated on other missions.
- **ESA Anomaly Dataset v2, Mission 2**, by ESA and collaborators. [Dataset on Zenodo](https://zenodo.org/records/15237121), licensed under [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/). The full Mission 2 telemetry dataset is downloaded at runtime by the Colab notebook.
