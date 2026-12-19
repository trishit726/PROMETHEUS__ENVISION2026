"""Data loading, schema verification, caching, and read-only analytics helpers.

Never trains or fits any model. Only reads exported artifacts from ./outputs.
"""

from __future__ import annotations

import json
import math
import warnings as py_warnings
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
)

try:
    import joblib
except ImportError:  # pragma: no cover
    joblib = None  # type: ignore[assignment]

try:
    import streamlit as st

    cache_data = st.cache_data
except Exception:  # pragma: no cover - allows headless selftest without streamlit runtime
    def cache_data(*args: Any, **kwargs: Any):  # type: ignore[misc]
        def decorator(func):
            return func
        return decorator


from utils import (
    ERROR_MODEL_TO_SCORE_COL,
    SCORE_COL_TO_ERROR_MODEL,
    channel_label,
    channel_type,
    model_display_name,
    parse_top_features,
    synthesize_alert_text,
)

OUTPUTS_DIR = Path(__file__).resolve().parent / "outputs"

EXPECTED_SCORES_COLS = [
    "segment_id",
    "channel",
    "split",
    "label",
    "pca_score",
    "cfc_score",
    "lstm_score",
    "iforest_score",
    "anomaly_score_0_100",
    "alert_flag",
    "outcome_tag",
    "top_features",
    "alert_text",
]

EXPECTED_ERRORS_COLS = [
    "segment_id",
    "timestamp",
    "value",
    "error",
    "normalized_error",
    "in_alert_band",
]

ALL_CANDIDATE_MODEL_COLS = [
    "pca_score",
    "cfc_score",
    "cfc_context_score",
    "lstm_score",
    "persistence_score",
    "iforest_score",
]

LOCALIZER_PREFERRED_ORDER = [
    "cfc_context_False",
    "cfc_context_True",
    "lstm",
    "persistence",
]

ENVELOPE_GRID_SIZE = 100


@dataclass
class SchemaReport:
    files_found: list[str] = field(default_factory=list)
    files_missing: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    capabilities: dict[str, bool] = field(default_factory=dict)


@dataclass
class DashboardData:
    scores: pd.DataFrame
    timestep_errors: pd.DataFrame
    features: pd.DataFrame
    cleaned_segments: pd.DataFrame
    metrics: dict[str, Any] | None
    ablation_table: pd.DataFrame | None
    model_comparison: pd.DataFrame | None
    thresholds: dict[str, Any] | None
    default_threshold: float
    threshold_source: str
    error_band_threshold: float
    available_model_cols: list[str]
    available_error_models: list[str]
    default_error_model: str | None
    nominal_train_medians: dict[str, float]
    nominal_train_channel_medians: dict[str, dict[str, float]]
    pca_artifacts: dict[str, Any] | None
    segment_meta: pd.DataFrame
    schema: SchemaReport
    headline_model_col: str


def _safe_read_json(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    try:
        with path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {"value": data}
    except Exception:
        return None


def _safe_read_csv(path: Path) -> pd.DataFrame | None:
    if not path.exists():
        return None
    try:
        return pd.read_csv(path)
    except Exception:
        return None


def _safe_read_parquet(path: Path) -> pd.DataFrame | None:
    if not path.exists():
        return None
    try:
        return pd.read_parquet(path)
    except Exception:
        return None


def _load_pca_artifacts(outputs_dir: Path) -> tuple[dict[str, Any] | None, str | None]:
    """Load pre-trained imputer/scaler/pca joblib files strictly for .transform()."""
    if joblib is None:
        return None, "joblib not installed; using standardized median-deviation attribution."
    imp_p = outputs_dir / "imputer.joblib"
    sc_p = outputs_dir / "scaler.joblib"
    pca_p = outputs_dir / "pca.joblib"
    if not (imp_p.exists() and sc_p.exists() and pca_p.exists()):
        return None, None
    try:
        with py_warnings.catch_warnings():
            py_warnings.simplefilter("ignore")
            imputer = joblib.load(imp_p)
            scaler = joblib.load(sc_p)
            pca = joblib.load(pca_p)
        feat_names = list(getattr(imputer, "feature_names_in_", []))
        if not feat_names:
            return None, "PCA artifacts lack feature_names_in_; using fallback attribution."
        return {
            "imputer": imputer,
            "scaler": scaler,
            "pca": pca,
            "feature_names": feat_names,
        }, None
    except Exception as exc:
        return None, f"Could not load PCA joblib artifacts ({type(exc).__name__}); using fallback attribution."


def _compute_pca_residual_matrix(
    features_df: pd.DataFrame,
    pca_artifacts: dict[str, Any],
) -> tuple[dict[int, dict[str, float]], dict[int, float]]:
    """Apply exported imputer/scaler/pca.transform() to compute exact squared residual per feature."""
    if features_df.empty:
        return {}, {}
    cols = pca_artifacts["feature_names"]
    missing = [c for c in cols if c not in features_df.columns]
    if missing:
        return {}, {}
    with py_warnings.catch_warnings():
        py_warnings.simplefilter("ignore")
        X = pca_artifacts["imputer"].transform(features_df[cols])
        Xs = pca_artifacts["scaler"].transform(X)
        Xr = pca_artifacts["pca"].inverse_transform(pca_artifacts["pca"].transform(Xs))
    res_sq = (Xs - Xr) ** 2
    totals = res_sq.sum(axis=1)
    by_seg: dict[int, dict[str, float]] = {}
    tot_by_seg: dict[int, float] = {}
    seg_ids = features_df["segment_id"].to_numpy()
    for i, sid in enumerate(seg_ids):
        sid_int = int(sid)
        tot_by_seg[sid_int] = float(totals[i])
        by_seg[sid_int] = {cols[j]: float(res_sq[i, j]) for j in range(len(cols))}
    return by_seg, tot_by_seg


def infer_threshold_from_scores(scores: pd.DataFrame) -> float:
    """Infer default alert threshold midpoint from existing alert_flag boundary."""
    if scores.empty or "anomaly_score_0_100" not in scores.columns:
        return 85.0
    if "alert_flag" not in scores.columns:
        return float(np.nanpercentile(scores["anomaly_score_0_100"], 95))
    flagged = scores.loc[scores["alert_flag"] == 1, "anomaly_score_0_100"]
    unflagged = scores.loc[scores["alert_flag"] == 0, "anomaly_score_0_100"]
    if len(flagged) > 0 and len(unflagged) > 0:
        return round(float((flagged.min() + unflagged.max()) / 2.0), 1)
    if len(flagged) > 0:
        return round(float(flagged.min()), 1)
    return 90.0


def _pick_driver_model(row: pd.Series, pct_lookup: dict[str, dict[int, float]]) -> str:
    """Identify which available model gave the highest percentile rank for this segment."""
    sid = int(row["segment_id"])
    best_col = ""
    best_pct = -1.0
    for col, seg_map in pct_lookup.items():
        pct = seg_map.get(sid, -1.0)
        if pct > best_pct:
            best_pct = pct
            best_col = col
    return best_col


def _compute_percentiles(scores: pd.DataFrame, model_cols: list[str]) -> dict[str, dict[int, float]]:
    lookup: dict[str, dict[int, float]] = {}
    if scores.empty or "segment_id" not in scores.columns:
        return lookup
    sids = scores["segment_id"].astype(int).to_numpy()
    for col in model_cols:
        if col in scores.columns and scores[col].notna().any():
            ranks = scores[col].rank(pct=True, method="average").to_numpy() * 100.0
            lookup[col] = {int(sids[i]): float(ranks[i]) for i in range(len(sids))}
    return lookup


@cache_data(show_spinner=False)
def load_dashboard_data(outputs_dir_str: str | None = None) -> DashboardData:
    """Load, validate, and harmonize all exported telemetry artifacts with caching."""
    outputs_dir = Path(outputs_dir_str) if outputs_dir_str else OUTPUTS_DIR
    report = SchemaReport()

    # Check expected files
    scores_path = outputs_dir / "scores.csv"
    errors_path = outputs_dir / "timestep_errors.parquet"
    fallback_errors_path = outputs_dir / "per_timestep_errors.parquet"
    features_path = outputs_dir / "features.parquet"
    cleaned_path = outputs_dir / "cleaned_segments.parquet"
    metrics_path = outputs_dir / "metrics.json"
    ablation_path = outputs_dir / "ablation_table.csv"
    comparison_path = outputs_dir / "model_comparison.csv"
    thresholds_path = outputs_dir / "thresholds.json"

    for name, p in [
        ("scores.csv", scores_path),
        ("features.parquet", features_path),
        ("cleaned_segments.parquet", cleaned_path),
        ("metrics.json", metrics_path),
        ("ablation_table.csv", ablation_path),
        ("model_comparison.csv", comparison_path),
        ("thresholds.json", thresholds_path),
    ]:
        if p.exists():
            report.files_found.append(name)
        else:
            report.files_missing.append(name)
            if name in ("metrics.json", "ablation_table.csv", "model_comparison.csv", "thresholds.json"):
                report.warnings.append(f"Missing file `{name}` — dependent static panel(s) adapted or hidden.")
            else:
                report.warnings.append(f"Missing required file `{name}` — dependent panels are hidden.")

    # Handle timestep_errors filename variant cleanly
    errors_source_path: Path | None = None
    if errors_path.exists():
        errors_source_path = errors_path
        report.files_found.append("timestep_errors.parquet")
    elif fallback_errors_path.exists():
        errors_source_path = fallback_errors_path
        report.files_found.append("per_timestep_errors.parquet")
        report.notes.append(
            "Using `per_timestep_errors.parquet` in place of `timestep_errors.parquet`."
        )
    else:
        report.files_missing.append("timestep_errors.parquet")
        report.warnings.append(
            "Missing `timestep_errors.parquet` (and `per_timestep_errors.parquet`) — error curve plot hidden."
        )

    # Load primary tables
    raw_scores = _safe_read_csv(scores_path)
    scores = raw_scores.copy() if raw_scores is not None else pd.DataFrame()
    raw_features = _safe_read_parquet(features_path)
    features = raw_features.copy() if raw_features is not None else pd.DataFrame()
    raw_cleaned = _safe_read_parquet(cleaned_path)
    cleaned = raw_cleaned.copy() if raw_cleaned is not None else pd.DataFrame()
    raw_errors = _safe_read_parquet(errors_source_path) if errors_source_path else None
    errors = raw_errors.copy() if raw_errors is not None else pd.DataFrame()

    metrics = _safe_read_json(metrics_path)
    ablation_table = _safe_read_csv(ablation_path)
    model_comparison = _safe_read_csv(comparison_path)
    thresholds = _safe_read_json(thresholds_path)

    # Normalize scores schema
    if not scores.empty:
        missing_score_cols = [c for c in EXPECTED_SCORES_COLS if c not in scores.columns]
        # Handle anomaly_score_0_100 alias cleanly
        if "anomaly_score_0_100" not in scores.columns and "final_score_0_100" in scores.columns:
            scores["anomaly_score_0_100"] = pd.to_numeric(scores["final_score_0_100"], errors="coerce")
            report.notes.append("Mapped `final_score_0_100` to `anomaly_score_0_100`.")
            missing_score_cols = [c for c in missing_score_cols if c != "anomaly_score_0_100"]

        if missing_score_cols:
            report.warnings.append(
                "Missing column(s) in `scores.csv`: "
                + ", ".join(f"`{c}`" for c in missing_score_cols)
                + " — derived where possible or hidden."
            )

        if "segment_id" in scores.columns:
            scores["segment_id"] = pd.to_numeric(scores["segment_id"], errors="coerce").astype("Int64")

        if "channel" in scores.columns:
            scores["channel"] = scores["channel"].astype(str).str.strip().str.upper()
            scores["sensor_type"] = scores["channel"].map(channel_type)
            scores["channel_label"] = scores["channel"].map(channel_label)
        else:
            scores["channel"] = "UNKNOWN"
            scores["sensor_type"] = "Unknown"
            scores["channel_label"] = "Unknown"

        # Derive split from features.parquet if missing
        if "split" not in scores.columns:
            if not features.empty and "train" in features.columns and "segment_id" in features.columns:
                split_map = features.set_index("segment_id")["train"].map({1: "train", 0: "test"}).to_dict()
                scores["split"] = scores["segment_id"].map(split_map).fillna("test")
            else:
                scores["split"] = "test"
        scores["split"] = scores["split"].astype(str).str.strip().str.lower()

        # Numeric coercions
        if "label" in scores.columns:
            scores["label"] = pd.to_numeric(scores["label"], errors="coerce").fillna(0).astype(int)
        if "alert_flag" in scores.columns:
            scores["alert_flag"] = pd.to_numeric(scores["alert_flag"], errors="coerce").fillna(0).astype(int)
        if "anomaly_score_0_100" in scores.columns:
            scores["anomaly_score_0_100"] = pd.to_numeric(scores["anomaly_score_0_100"], errors="coerce")

        # Available model columns
        available_model_cols = [
            c for c in ALL_CANDIDATE_MODEL_COLS if c in scores.columns and scores[c].notna().any()
        ]
        for c in available_model_cols:
            scores[c] = pd.to_numeric(scores[c], errors="coerce")

        # Parse top_features (JSON or comma-separated)
        if "top_features" in scores.columns:
            scores["top_features_list"] = scores["top_features"].apply(lambda v: parse_top_features(v, limit=5))
        else:
            scores["top_features_list"] = [[] for _ in range(len(scores))]

        # Check for NaNs in score columns
        nan_cols = [
            c for c in available_model_cols + (["anomaly_score_0_100"] if "anomaly_score_0_100" in scores.columns else [])
            if scores[c].isna().any()
        ]
        if nan_cols:
            report.warnings.append(
                "NaN values detected in score column(s): " + ", ".join(f"`{c}`" for c in nan_cols)
            )
    else:
        available_model_cols = []

    # Determine default alert threshold
    default_threshold = 90.0
    threshold_source = "fallback default (90.0)"
    if thresholds:
        for key in ("alert_threshold_0_100", "alert_threshold", "threshold_0_100", "threshold"):
            val = thresholds.get(key)
            if isinstance(val, (int, float)) and math.isfinite(val):
                default_threshold = float(val)
                threshold_source = f"`thresholds.json` ({key})"
                break
    elif not scores.empty:
        default_threshold = infer_threshold_from_scores(scores)
        threshold_source = "inferred from `scores.csv` `alert_flag` boundary (`thresholds.json` missing)"

    # Normalize cleaned_segments timestamps & build segment metadata
    segment_meta = pd.DataFrame()
    if not cleaned.empty:
        cleaned["channel"] = cleaned["channel"].astype(str).str.strip().str.upper()
        cleaned["timestamp"] = pd.to_datetime(cleaned["timestamp"], utc=True, errors="coerce")
        cleaned["value"] = pd.to_numeric(cleaned["value"], errors="coerce")
        cleaned = cleaned.dropna(subset=["timestamp"]).sort_values(["segment_id", "timestamp"])
        segment_meta = (
            cleaned.groupby("segment_id", as_index=False)
            .agg(
                start_time=("timestamp", "min"),
                end_time=("timestamp", "max"),
                n_samples=("timestamp", "count"),
                val_min=("value", "min"),
                val_max=("value", "max"),
                val_std=("value", "std"),
            )
        )
        segment_meta["duration_s"] = (
            (segment_meta["end_time"] - segment_meta["start_time"]).dt.total_seconds()
        )
        segment_meta["start_hour_utc"] = segment_meta["start_time"].dt.hour

    # Merge start/end metadata into scores
    if not scores.empty and not segment_meta.empty:
        scores = scores.merge(segment_meta, on="segment_id", how="left")
    elif not scores.empty:
        scores["start_time"] = pd.NaT
        scores["end_time"] = pd.NaT
        scores["n_samples"] = np.nan
        scores["duration_s"] = np.nan
        scores["start_hour_utc"] = np.nan

    # Normalize timestep errors
    available_error_models: list[str] = []
    default_error_model: str | None = None
    error_band_threshold = 4.0
    if not errors.empty:
        missing_err_cols = [c for c in EXPECTED_ERRORS_COLS if c not in errors.columns]
        if "error" not in errors.columns and "absolute_error" in errors.columns:
            errors["error"] = pd.to_numeric(errors["absolute_error"], errors="coerce")
            missing_err_cols = [c for c in missing_err_cols if c != "error"]
        if "timestamp" in errors.columns:
            errors["timestamp"] = pd.to_datetime(errors["timestamp"], utc=True, errors="coerce")
        if "normalized_error" in errors.columns:
            errors["normalized_error"] = pd.to_numeric(errors["normalized_error"], errors="coerce")
        if "model" in errors.columns:
            errors["model"] = errors["model"].astype(str)
            available_error_models = sorted(errors["model"].unique().tolist())
            for pref in LOCALIZER_PREFERRED_ORDER:
                if pref in available_error_models:
                    default_error_model = pref
                    break
            if default_error_model is None and available_error_models:
                default_error_model = available_error_models[0]
        else:
            errors["model"] = "default"
            available_error_models = ["default"]
            default_error_model = "default"

        if "in_alert_band" not in errors.columns:
            # Derive per-timestep band threshold from robust percentile (explicitly noted)
            ref_model = default_error_model or available_error_models[0]
            ref_errs = errors.loc[errors["model"] == ref_model, "normalized_error"].dropna()
            if thresholds and isinstance(thresholds.get("error_band_threshold"), (int, float)):
                error_band_threshold = float(thresholds["error_band_threshold"])
            elif len(ref_errs) > 0:
                p95 = float(np.nanpercentile(ref_errs, 95))
                error_band_threshold = round(max(p95, 1.0), 2)
            errors["in_alert_band"] = errors["normalized_error"].fillna(-1.0) >= error_band_threshold
            report.notes.append(
                f"`in_alert_band` not in error file; derived as `normalized_error >= {error_band_threshold:.2f}` "
                f"(95th pct of `{ref_model}`)."
            )
            missing_err_cols = [c for c in missing_err_cols if c != "in_alert_band"]
        else:
            errors["in_alert_band"] = errors["in_alert_band"].fillna(False).astype(bool)

        if "value" not in errors.columns and not cleaned.empty:
            # Note: joined lazily per segment in get_segment_timeseries() for fast startup
            report.notes.append("`value` joined on demand from `cleaned_segments.parquet`.")
            missing_err_cols = [c for c in missing_err_cols if c != "value"]

        if missing_err_cols:
            report.warnings.append(
                "Missing column(s) in timestep errors file: " + ", ".join(f"`{c}`" for c in missing_err_cols)
            )

    # Nominal train medians (global & per-channel) for "Nx nominal median"
    nominal_train_medians: dict[str, float] = {}
    nominal_train_channel_medians: dict[str, dict[str, float]] = {}
    if not features.empty:
        features["channel"] = features["channel"].astype(str).str.strip().str.upper()
        if "train" in features.columns and "label" in features.columns:
            nom_tr = features[(features["train"] == 1) & (features["label"] == 0)]
        elif "label" in features.columns:
            nom_tr = features[features["label"] == 0]
        else:
            nom_tr = features
        num_cols = nom_tr.select_dtypes(include=[np.number]).columns
        for col in num_cols:
            if col in ("segment_id", "label", "train"):
                continue
            if nom_tr[col].notna().any():
                med = nom_tr[col].median()
                if pd.notna(med):
                    nominal_train_medians[col] = float(med)
        for ch, g in nom_tr.groupby("channel"):
            ch_meds: dict[str, float] = {}
            for col in num_cols:
                if col in ("segment_id", "label", "train"):
                    continue
                if g[col].notna().any():
                    med = g[col].median()
                    if pd.notna(med):
                        ch_meds[col] = float(med)
            nominal_train_channel_medians[str(ch)] = ch_meds

    # Load exported PCA artifacts for exact residual attribution (read-only)
    pca_artifacts, pca_note = _load_pca_artifacts(outputs_dir)
    if pca_note:
        report.notes.append(pca_note)

    # Driver model + alert_text synthesis if absent
    pct_lookup = _compute_percentiles(scores, available_model_cols)
    if not scores.empty:
        scores["driver_model"] = scores.apply(lambda r: _pick_driver_model(r, pct_lookup), axis=1)
        scores["driver_model_name"] = scores["driver_model"].map(model_display_name)
        scores["is_ramp_like"] = False
        if not errors.empty and default_error_model is not None:
            band_counts = (
                errors.loc[errors["model"] == default_error_model]
                .groupby("segment_id")["in_alert_band"]
                .sum()
            )
            scores["alert_band_points"] = scores["segment_id"].map(band_counts).fillna(0).astype(int)
        else:
            scores["alert_band_points"] = 0

        if "alert_text" not in scores.columns:
            feat_by_seg = (
                features.set_index("segment_id") if not features.empty and "segment_id" in features.columns else None
            )
            texts: list[str] = []
            for _, row in scores.iterrows():
                sid = int(row["segment_id"]) if pd.notna(row["segment_id"]) else -1
                top_f = row["top_features_list"]
                ratios: list[dict[str, Any]] = []
                if feat_by_seg is not None and sid in feat_by_seg.index:
                    f_row = feat_by_seg.loc[sid]
                    if isinstance(f_row, pd.DataFrame):
                        f_row = f_row.iloc[0]
                    for fname in top_f[:3]:
                        if fname in f_row.index and fname in nominal_train_medians:
                            val = f_row[fname]
                            med = nominal_train_medians[fname]
                            if pd.notna(val) and med not in (0, None) and math.isfinite(med):
                                ratios.append({"feature": fname, "ratio_vs_median": abs(float(val) / float(med))})
                            else:
                                ratios.append({"feature": fname, "ratio_vs_median": None})
                texts.append(
                    synthesize_alert_text(
                        channel=str(row["channel"]),
                        score=float(row.get("anomaly_score_0_100", 0.0) or 0.0),
                        threshold=default_threshold,
                        driver_model=str(row.get("driver_model", "")),
                        top_features=top_f,
                        feature_ratios=ratios,
                    )
                )
            scores["alert_text"] = texts
        else:
            scores["alert_text"] = scores["alert_text"].fillna("").astype(str)

        # Ensure dynamic outcome_tag column exists
        if "outcome_tag" not in scores.columns and "label" in scores.columns:
            scores["outcome_tag"] = compute_outcome_tags(
                scores["label"].to_numpy(), scores["alert_flag"].to_numpy()
            )
        elif "outcome_tag" not in scores.columns:
            scores["outcome_tag"] = "N/A"

    # Decide headline model column for metrics/bootstrap comparisons
    headline_model_col = "anomaly_score_0_100"
    if metrics and isinstance(metrics.get("headline_model"), str):
        cand = metrics["headline_model"]
        if cand in scores.columns:
            headline_model_col = cand
    elif not scores.empty and "anomaly_score_0_100" not in scores.columns and available_model_cols:
        headline_model_col = available_model_cols[0]

    # Capabilities map for clean panel gating
    report.capabilities = {
        "scores": not scores.empty,
        "labels": not scores.empty and "label" in scores.columns,
        "errors": not errors.empty,
        "cleaned": not cleaned.empty,
        "features": not features.empty,
        "metrics_file": metrics is not None,
        "ablation": ablation_table is not None and not ablation_table.empty,
        "model_comparison_file": model_comparison is not None and not model_comparison.empty,
        "thresholds_file": thresholds is not None,
        "pca_artifacts": pca_artifacts is not None,
        "overlap_b": not features.empty and "overlap_B_magnitude_cv" in features.columns,
    }

    return DashboardData(
        scores=scores,
        timestep_errors=errors,
        features=features,
        cleaned_segments=cleaned,
        metrics=metrics,
        ablation_table=ablation_table,
        model_comparison=model_comparison,
        thresholds=thresholds,
        default_threshold=default_threshold,
        threshold_source=threshold_source,
        error_band_threshold=error_band_threshold,
        available_model_cols=available_model_cols,
        available_error_models=available_error_models,
        default_error_model=default_error_model,
        nominal_train_medians=nominal_train_medians,
        nominal_train_channel_medians=nominal_train_channel_medians,
        pca_artifacts=pca_artifacts,
        segment_meta=segment_meta,
        schema=report,
        headline_model_col=headline_model_col,
    )


def compute_outcome_tags(y_true: np.ndarray, y_pred: np.ndarray) -> np.ndarray:
    tags = np.empty(len(y_true), dtype=object)
    yt = np.asarray(y_true).astype(int)
    yp = np.asarray(y_pred).astype(int)
    tags[(yt == 1) & (yp == 1)] = "TP"
    tags[(yt == 0) & (yp == 1)] = "FP"
    tags[(yt == 1) & (yp == 0)] = "FN"
    tags[(yt == 0) & (yp == 0)] = "TN"
    return tags


def recompute_alerts(scores: pd.DataFrame, threshold: float) -> pd.DataFrame:
    """Recompute alert_flag, outcome_tag, and status live for a given 0-100 threshold."""
    if scores.empty:
        return scores.copy()
    df = scores.copy()
    sc = df["anomaly_score_0_100"].fillna(0.0).to_numpy()
    flags = (sc >= threshold).astype(int)
    df["alert_flag"] = flags
    if "label" in df.columns:
        df["outcome_tag"] = compute_outcome_tags(df["label"].to_numpy(), flags)
    df["is_near_threshold"] = (sc < threshold) & (sc >= threshold - 10.0)
    return df


def compute_binary_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, Any]:
    """Compute precision, recall, F1, accuracy, false alarms, and confusion matrix."""
    yt = np.asarray(y_true).astype(int)
    yp = np.asarray(y_pred).astype(int)
    if len(yt) == 0:
        return {
            "precision": 0.0,
            "recall": 0.0,
            "f1": 0.0,
            "accuracy": 0.0,
            "false_alarms": 0,
            "tp": 0,
            "fp": 0,
            "fn": 0,
            "tn": 0,
            "cm": np.array([[0, 0], [0, 0]]),
        }
    cm = confusion_matrix(yt, yp, labels=[0, 1])
    tn, fp, fn, tp = (int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1]))
    return {
        "precision": float(precision_score(yt, yp, zero_division=0)),
        "recall": float(recall_score(yt, yp, zero_division=0)),
        "f1": float(f1_score(yt, yp, zero_division=0)),
        "accuracy": float(accuracy_score(yt, yp)),
        "false_alarms": fp,
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "cm": cm,
    }


def compute_model_comparison_table(data: DashboardData, threshold: float) -> tuple[pd.DataFrame, str]:
    """Return comparison table from model_comparison.csv or computed live from scores.csv."""
    if data.model_comparison is not None and not data.model_comparison.empty:
        df = data.model_comparison.copy()
        return df, "model_comparison.csv"

    scores = data.scores
    if scores.empty or "label" not in scores.columns:
        return pd.DataFrame(), "unavailable"

    test_df = scores[scores["split"] == "test"] if "split" in scores.columns else scores
    if test_df.empty:
        test_df = scores

    y = test_df["label"].to_numpy().astype(int)
    prevalence = float(y.mean()) if len(y) else 0.0
    rows: list[dict[str, Any]] = []

    cols_to_eval = list(data.available_model_cols)
    if "anomaly_score_0_100" in test_df.columns and "anomaly_score_0_100" not in cols_to_eval:
        cols_to_eval.append("anomaly_score_0_100")

    for col in cols_to_eval:
        vals = test_df[col].to_numpy(dtype=float)
        if not np.isfinite(vals).all():
            valid = np.isfinite(vals)
            yv, vv = y[valid], vals[valid]
        else:
            yv, vv = y, vals
        if len(np.unique(yv)) < 2:
            continue
        ap = float(average_precision_score(yv, vv))
        ra = float(roc_auc_score(yv, vv))
        if col == "anomaly_score_0_100":
            yp = (vv >= threshold).astype(int)
            eval_note = f"At threshold {threshold:.1f}"
        else:
            # Best F1 threshold on PR curve? No, avoid leaking test threshold: use 90th pct or matching alert count
            k = int((test_df["anomaly_score_0_100"] >= threshold).sum()) if "anomaly_score_0_100" in test_df.columns else max(1, int(0.06 * len(vv)))
            if k <= 0:
                yp = np.zeros_like(yv)
            else:
                cutoff = np.sort(vv)[::-1][min(k - 1, len(vv) - 1)]
                yp = (vv >= cutoff).astype(int)
            eval_note = f"Top-{k} matched alert rate"
        m = compute_binary_metrics(yv, yp)
        rows.append(
            {
                "model": model_display_name(col),
                "score_column": col,
                "AUC-PR": ap,
                "ROC-AUC": ra,
                "Accuracy": m["accuracy"],
                "Precision": m["precision"],
                "Recall": m["recall"],
                "F1": m["f1"],
                "False Alarms": m["false_alarms"],
                "Operating Point": eval_note,
            }
        )

    # Baselines: chance and all-nominal
    rows.append(
        {
            "model": "Chance baseline",
            "score_column": "—",
            "AUC-PR": prevalence,
            "ROC-AUC": 0.5,
            "Accuracy": prevalence * prevalence + (1 - prevalence) ** 2,
            "Precision": prevalence,
            "Recall": prevalence,
            "F1": prevalence,
            "False Alarms": int(round((1 - prevalence) * prevalence * len(y))),
            "Operating Point": "Random classifier",
        }
    )
    rows.append(
        {
            "model": "All-nominal baseline",
            "score_column": "—",
            "AUC-PR": prevalence,
            "ROC-AUC": 0.5,
            "Accuracy": 1.0 - prevalence,
            "Precision": 0.0,
            "Recall": 0.0,
            "F1": 0.0,
            "False Alarms": 0,
            "Operating Point": "Always predict nominal",
        }
    )

    out = pd.DataFrame(rows)
    return out, "live from scores.csv (model_comparison.csv not found)"


@cache_data(show_spinner=False)
def compute_pr_curves_data(scores_df: pd.DataFrame, model_cols: tuple[str, ...]) -> dict[str, dict[str, Any]]:
    """Compute precision-recall curves on the test split for each model score column."""
    if scores_df.empty or "label" not in scores_df.columns:
        return {}
    test_df = scores_df[scores_df["split"] == "test"] if "split" in scores_df.columns else scores_df
    y = test_df["label"].to_numpy().astype(int)
    if len(np.unique(y)) < 2:
        return {}
    curves: dict[str, dict[str, Any]] = {}
    for col in model_cols:
        if col not in test_df.columns:
            continue
        vals = test_df[col].to_numpy(dtype=float)
        mask = np.isfinite(vals)
        if mask.sum() < 2 or len(np.unique(y[mask])) < 2:
            continue
        prec, rec, _ = precision_recall_curve(y[mask], vals[mask])
        ap = float(average_precision_score(y[mask], vals[mask]))
        # Thin curves if very long
        if len(prec) > 400:
            idx = np.linspace(0, len(prec) - 1, 400, dtype=int)
            prec, rec = prec[idx], rec[idx]
        curves[col] = {
            "precision": prec,
            "recall": rec,
            "ap": ap,
            "label": model_display_name(col),
        }
    return curves


@cache_data(show_spinner=False)
def compute_bootstrap_auc_pr_ci(
    y_true: tuple[int, ...],
    scores_vals: tuple[float, ...],
    n_boot: int = 500,
    seed: int = 42,
) -> tuple[float, float, float]:
    """Deterministic bootstrap 95% CI for AUC-PR (evaluation statistic only)."""
    y = np.asarray(y_true, dtype=int)
    s = np.asarray(scores_vals, dtype=float)
    point = float(average_precision_score(y, s))
    rng = np.random.default_rng(seed)
    pos_idx = np.where(y == 1)[0]
    neg_idx = np.where(y == 0)[0]
    boots = np.empty(n_boot, dtype=float)
    for b in range(n_boot):
        idx = np.concatenate([
            rng.choice(pos_idx, size=len(pos_idx), replace=True),
            rng.choice(neg_idx, size=len(neg_idx), replace=True),
        ])
        boots[b] = average_precision_score(y[idx], s[idx])
    lo, hi = np.percentile(boots, [2.5, 97.5])
    return point, float(lo), float(hi)


def get_segment_timeseries(
    data: DashboardData,
    segment_id: int,
    error_model: str | None = None,
) -> pd.DataFrame:
    """Return merged raw value + normalized error DataFrame for one segment."""
    seg_raw = (
        data.cleaned_segments[data.cleaned_segments["segment_id"] == segment_id][["timestamp", "value"]]
        .sort_values("timestamp")
        .copy()
        if not data.cleaned_segments.empty
        else pd.DataFrame(columns=["timestamp", "value"])
    )

    if data.timestep_errors.empty:
        seg_raw["normalized_error"] = np.nan
        seg_raw["error"] = np.nan
        seg_raw["in_alert_band"] = False
        return seg_raw

    model_key = error_model or data.default_error_model
    err_sub = data.timestep_errors[data.timestep_errors["segment_id"] == segment_id]
    if model_key and "model" in err_sub.columns:
        err_sub = err_sub[err_sub["model"] == model_key]
    err_cols = [c for c in ("timestamp", "value", "error", "normalized_error", "in_alert_band") if c in err_sub.columns]
    err_sub = err_sub[err_cols].sort_values("timestamp").copy()

    if seg_raw.empty:
        return err_sub
    if "value" in err_sub.columns and err_sub["value"].notna().any():
        return err_sub

    merged = seg_raw.merge(
        err_sub.drop(columns=["value"], errors="ignore"),
        on="timestamp",
        how="left",
    )
    if "in_alert_band" in merged.columns:
        merged["in_alert_band"] = merged["in_alert_band"].fillna(False).astype(bool)
    else:
        merged["in_alert_band"] = False
    return merged


def get_top_feature_contributors(
    data: DashboardData,
    segment_id: int,
    top_k: int = 5,
) -> tuple[list[dict[str, Any]], str]:
    """Return top-k contributing features with % of total residual and Nx nominal median.

    Uses exported PCA artifacts (.transform() only) when available; falls back to
    standardized deviation against nominal-train median otherwise.
    """
    if data.features.empty:
        return [], "unavailable"
    row_df = data.features[data.features["segment_id"] == segment_id]
    if row_df.empty:
        return [], "unavailable"
    row = row_df.iloc[0]

    method_label = "PCA reconstruction residual"
    contribs: dict[str, float] = {}

    if data.pca_artifacts is not None:
        cols = data.pca_artifacts["feature_names"]
        if all(c in row_df.columns for c in cols):
            with py_warnings.catch_warnings():
                py_warnings.simplefilter("ignore")
                X = data.pca_artifacts["imputer"].transform(row_df.iloc[[0]][cols])
                Xs = data.pca_artifacts["scaler"].transform(X)
                Xr = data.pca_artifacts["pca"].inverse_transform(
                    data.pca_artifacts["pca"].transform(Xs)
                )
            res_sq = ((Xs - Xr) ** 2)[0]
            contribs = {cols[j]: float(res_sq[j]) for j in range(len(cols))}

    if not contribs:
        method_label = "standardized deviation vs nominal median"
        nom = data.features[(data.features.get("train", 1) == 1) & (data.features.get("label", 0) == 0)]
        num_cols = [
            c for c in nom.select_dtypes(include=[np.number]).columns
            if c not in ("segment_id", "label", "train", "mag_range_check_available", "mag_within_configured_limits")
        ]
        for c in num_cols:
            med = nom[c].median()
            iqr = nom[c].quantile(0.75) - nom[c].quantile(0.25)
            std = nom[c].std()
            scale = float(std) if pd.notna(std) and std > 0 else (float(iqr) if pd.notna(iqr) and iqr > 0 else 0.0)
            val = row[c]
            if pd.notna(val) and scale > 0:
                contribs[c] = float(((float(val) - float(med)) / scale) ** 2)

    total = sum(contribs.values()) or 1.0
    ordered = sorted(contribs.items(), key=lambda kv: kv[1], reverse=True)[:top_k]

    result: list[dict[str, Any]] = []
    for fname, sq_err in ordered:
        seg_val = float(row[fname]) if fname in row.index and pd.notna(row[fname]) else None
        nom_med = data.nominal_train_medians.get(fname)
        ratio: float | None = None
        if seg_val is not None and nom_med is not None and math.isfinite(nom_med) and nom_med != 0:
            ratio = float(seg_val / nom_med)
        result.append(
            {
                "feature": fname,
                "pct_residual": 100.0 * float(sq_err) / total,
                "raw_residual": float(sq_err),
                "value": seg_val,
                "nominal_median": nom_med,
                "ratio_vs_median": ratio,
            }
        )
    return result, method_label


@cache_data(show_spinner=False)
def get_channel_nominal_envelope(
    cleaned_segments: pd.DataFrame,
    channel: str,
    n_grid: int = ENVELOPE_GRID_SIZE,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, int]:
    """Compute nominal-train median and 10-90% envelope on normalized time axis (0-1).

    Strictly display-only reference envelope.
    """
    grid = np.linspace(0.0, 1.0, n_grid)
    if cleaned_segments.empty:
        zeros = np.full(n_grid, np.nan)
        return grid, zeros, zeros, zeros, 0

    ch_df = cleaned_segments[cleaned_segments["channel"] == channel]
    if "train" in ch_df.columns:
        ch_df = ch_df[ch_df["train"] == 1]
    if "anomaly" in ch_df.columns:
        ch_df = ch_df[ch_df["anomaly"] == 0]
    elif "label" in ch_df.columns:
        ch_df = ch_df[ch_df["label"].astype(str).str.lower().isin(["0", "nominal", "normal"])]

    curves: list[np.ndarray] = []
    for _, g in ch_df.groupby("segment_id"):
        vals = g["value"].dropna().to_numpy(dtype=float)
        if len(vals) < 3:
            continue
        t = np.linspace(0.0, 1.0, len(vals))
        curves.append(np.interp(grid, t, vals))

    if not curves:
        zeros = np.full(n_grid, np.nan)
        return grid, zeros, zeros, zeros, 0

    mat = np.vstack(curves)
    p10 = np.nanpercentile(mat, 10, axis=0)
    med = np.nanpercentile(mat, 50, axis=0)
    p90 = np.nanpercentile(mat, 90, axis=0)
    return grid, med, p10, p90, len(curves)


def find_nearest_nominal_segment(
    cleaned_segments: pd.DataFrame,
    channel: str,
    target_segment_id: int,
    n_grid: int = ENVELOPE_GRID_SIZE,
) -> tuple[int | None, np.ndarray, np.ndarray, np.ndarray]:
    """Find the nominal-train segment in the same channel closest in normalized shape."""
    grid = np.linspace(0.0, 1.0, n_grid)
    empty = np.full(n_grid, np.nan)
    if cleaned_segments.empty:
        return None, grid, empty, empty

    target_vals = (
        cleaned_segments[cleaned_segments["segment_id"] == target_segment_id]["value"]
        .dropna()
        .to_numpy(dtype=float)
    )
    if len(target_vals) < 3:
        return None, grid, empty, empty
    target_curve = np.interp(grid, np.linspace(0.0, 1.0, len(target_vals)), target_vals)

    ch_df = cleaned_segments[
        (cleaned_segments["channel"] == channel) & (cleaned_segments["segment_id"] != target_segment_id)
    ]
    if "train" in ch_df.columns:
        ch_df = ch_df[ch_df["train"] == 1]
    if "anomaly" in ch_df.columns:
        ch_df = ch_df[ch_df["anomaly"] == 0]

    best_sid: int | None = None
    best_dist = float("inf")
    best_curve = empty

    # Compare shape after centering so minor offset doesn't dominate shape match
    target_z = target_curve - np.nanmean(target_curve)
    for sid, g in ch_df.groupby("segment_id"):
        vals = g["value"].dropna().to_numpy(dtype=float)
        if len(vals) < 3:
            continue
        curve = np.interp(grid, np.linspace(0.0, 1.0, len(vals)), vals)
        dist = float(np.sqrt(np.nanmean((target_z - (curve - np.nanmean(curve))) ** 2)))
        if dist < best_dist:
            best_dist = dist
            best_sid = int(sid)
            best_curve = curve

    return best_sid, grid, target_curve, best_curve


def pick_guided_demo_cases(data: DashboardData, scores_df: pd.DataFrame) -> list[dict[str, Any]]:
    """Automatically pick curated demo cases from outcome_tag and anomaly characteristics."""
    if scores_df.empty:
        return []
    df = scores_df.copy()
    cases: list[dict[str, Any]] = []
    used_ids: set[int] = set()

    def _add(sid: int, title: str, caption: str, force_analyst: bool = False) -> None:
        used_ids.add(int(sid))
        cases.append(
            {
                "segment_id": int(sid),
                "title": title,
                "caption": caption,
                "force_analyst": force_analyst,
            }
        )

    # 1. Best true positive (highest score TP)
    tps = df[df["outcome_tag"] == "TP"].sort_values("anomaly_score_0_100", ascending=False)
    if not tps.empty:
        r = tps.iloc[0]
        _add(
            int(r["segment_id"]),
            "1. Best True Positive",
            f"Highest-scoring true anomaly ({r['anomaly_score_0_100']:.1f}/100) on {channel_label(r['channel'])}, driven by {r['driver_model_name']}.",
        )

    # 2. Localized spike case (TP or flagged segment with non-empty alert band run)
    band_cands = df[
        (df["alert_band_points"] > 0)
        & (df["alert_flag"] == 1)
        & (~df["segment_id"].isin(used_ids))
    ].sort_values("alert_band_points", ascending=True)
    if not band_cands.empty:
        # Prefer TP with compact localized band
        tp_band = band_cands[band_cands["outcome_tag"] == "TP"]
        r = tp_band.iloc[0] if not tp_band.empty else band_cands.iloc[0]
        _add(
            int(r["segment_id"]),
            "2. Localized Spike",
            f"Compact localized error run ({int(r['alert_band_points'])} samples above band threshold) on {channel_label(r['channel'])}.",
        )

    # 3. Ramp-type / whole-segment PCA profile anomaly (flagged with 0 band points, else high PCA / low band)
    ramp_exact = df[
        (df["alert_flag"] == 1)
        & (df["alert_band_points"] == 0)
        & (~df["segment_id"].isin(used_ids))
    ].sort_values("pca_score" if "pca_score" in df.columns else "anomaly_score_0_100", ascending=False)
    if not ramp_exact.empty:
        r = ramp_exact.iloc[0]
        _add(
            int(r["segment_id"]),
            "3. Ramp-Type Anomaly (Whole-Segment PCA)",
            f"Flagged without a localized error band — caught by whole-segment PCA profile on {channel_label(r['channel'])}.",
        )
    elif "pca_score" in df.columns:
        alt_ramp = df[
            (df["label"] == 1) & (~df["segment_id"].isin(used_ids))
        ].sort_values("pca_score", ascending=False)
        if not alt_ramp.empty:
            r = alt_ramp.iloc[0]
            _add(
                int(r["segment_id"]),
                "3. Whole-Segment Shape Case",
                f"Extreme PCA reconstruction score ({r['pca_score']:.1f}) highlighting a segment-wide profile shift on {channel_label(r['channel'])}.",
            )

    # 4. One false positive (auto-switch to Analyst view)
    fps = df[(df["outcome_tag"] == "FP") & (~df["segment_id"].isin(used_ids))].sort_values(
        "anomaly_score_0_100", ascending=False
    )
    if not fps.empty:
        r = fps.iloc[0]
        _add(
            int(r["segment_id"]),
            "4. False Positive (Analyst Review)",
            f"Nominal segment scored {r['anomaly_score_0_100']:.1f}/100 on {channel_label(r['channel'])} — illustrating how operator triage separates noise from real faults.",
            force_analyst=True,
        )

    # 5. One false negative (auto-switch to Analyst view)
    fns = df[(df["outcome_tag"] == "FN") & (~df["segment_id"].isin(used_ids))]
    if not fns.empty:
        if "pca_score" in fns.columns:
            fns = fns.sort_values("pca_score", ascending=False)
        else:
            fns = fns.sort_values("anomaly_score_0_100", ascending=False)
        r = fns.iloc[0]
        _add(
            int(r["segment_id"]),
            "5. False Negative (Analyst Review)",
            f"Labeled anomaly missed at threshold (ensemble score {r['anomaly_score_0_100']:.1f}/100) on {channel_label(r['channel'])}; compare PCA score against the ensemble.",
            force_analyst=True,
        )

    return cases
