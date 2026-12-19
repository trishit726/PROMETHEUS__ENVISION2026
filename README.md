# PROMETHEUS

Spacecraft anomaly intelligence using ESA Mission 2 telemetry. The notebook covers data preparation, exploratory analysis, an interactive monitoring dashboard and an illustration of Euclidean and Riemannian covariance geometry.

[![Open in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/trishit726/PROMETHEUS__ENVISION2026/blob/main/PS03_Mission2_Rounds_1_2.ipynb)

## Interactive graphs

Open the [graph gallery](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/index.html) for interactive Plotly charts. The gallery is served from the public repository through the third-party RawGitHack renderer. Use the chart toolbar to zoom and reset, hover for values, and select legend entries to show or hide series.

**[Open the channel dashboard](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/dashboard.html)** to switch between all Mission 2 channels, choose dates and view ESA annotation intervals. The dashboard uses published hourly summaries. Missing physical units appear as “unit unavailable.”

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

## Graph previews

### Sampling intervals

[![Sampling intervals](docs/previews/sampling_intervals.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/sampling_intervals.html)

### Annotation categories

[![Annotation categories](docs/previews/annotation_categories.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/annotation_categories.html)

### Hourly correlations

[![Hourly correlations](docs/previews/hourly_correlations.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/hourly_correlations.html)

### Anomaly intervals by channel

[![Anomaly intervals](docs/previews/anomaly_intervals_by_channel.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/anomaly_intervals_by_channel.html)

### Annotation timeline

[![Annotation timeline](docs/previews/annotation_timeline.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/annotation_timeline.html)

### Geometry comparison

[![Geometry comparison](docs/previews/riemannian_vs_euclidean.png)](https://raw.githack.com/trishit726/PROMETHEUS__ENVISION2026/main/docs/graphs/riemannian_vs_euclidean.html)

## Run the notebook

Open [PS03_Mission2_Rounds_1_2.ipynb](PS03_Mission2_Rounds_1_2.ipynb) in Colab and run the cells in order. The notebook downloads the approximately 4.1 GB Mission 2 archive and needs additional runtime disk space for extraction and cleaning. Wait for cleaning to complete before running the analysis cells.

The ESA channels are anonymized. Charts use the published channel and subsystem identifiers. Physical sensor names cannot be reliably inferred from normalized values.

## Data attribution

ESA Anomaly Dataset v2, Mission 2, by ESA and collaborators. [Dataset on Zenodo](https://zenodo.org/records/15237121), licensed under [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/). The full telemetry dataset is downloaded at runtime.
