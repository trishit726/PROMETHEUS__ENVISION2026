# PROMETHEUS

Spacecraft anomaly intelligence using ESA Mission 2 telemetry. The notebook covers Round 1 data ingestion, quality checks, cleaning and exploratory analysis, followed by Round 2 interactive monitoring and anomaly summaries. It also includes an illustration of Euclidean and Riemannian SPD geometry.

## Run

Open [scratchpad.ipynb](scratchpad.ipynb) in Google Colab and run the cells in order. The notebook downloads the approximately 4.1 GB dataset from Zenodo, so use a runtime with internet access and sufficient free disk space. Wait for preparation and cleaning to finish before continuing.

The notebook uses Python, pandas, NumPy, SciPy, Plotly, Matplotlib and ipywidgets. Its download and extraction steps use wget and unzip.

## Data attribution

The [ESA Anomaly Dataset v2](https://zenodo.org/records/15237121) is provided by ESA and collaborators under [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/). The dataset is downloaded at runtime and is not included in this repository.
