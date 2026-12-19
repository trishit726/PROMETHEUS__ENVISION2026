"""Export ESA OPS-SAT-AD results from ../outputs/ into static JSON assets for PROMETHEUS_Dashboard.

Strictly read-only on models: never trains or fits any model.
Applies pre-trained imputer.joblib / scaler.joblib / pca.joblib via .transform() only
for exact per-feature reconstruction residual attribution.
"""

from __future__ import annotations

import json
import math
import warnings
from pathlib import Path

import joblib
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
    roc_curve,
)

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
OUTPUTS_DIR = ROOT / "outputs"
OUT_DIR = Path(__file__).resolve().parents[1] / "public" / "ops-sat"
OUT_DIR.mkdir(parents=True, exist_ok=True)

MAGNETOMETER_CHANNELS = {"CADC0872", "CADC0873", "CADC0874"}
MODEL_COLS = [
    "pca_score",
    "cfc_context_score",
    "lstm_score",
    "cfc_score",
    "persistence_score",
    "final_score_0_100",
]
MODEL_LABELS = {
    "pca_score": "PCA Profile",
    "cfc_context_score": "CfC (context)",
    "cfc_score": "CfC (no context)",
    "lstm_score": "LSTM",
    "persistence_score": "Persistence",
    "final_score_0_100": "Ensemble (0–100)",
}
ERROR_MODELS = ["cfc_context_False", "cfc_context_True", "lstm", "persistence"]
HEATMAP_FEATURES = [
    "fft_high_frequency_ratio",
    "highpass_residual_std",
    "lomb_spectral_entropy",
    "sample_entropy",
    "gap_count",
    "dt_std_s",
    "dxdt_std",
    "d2xdt2_std",
    "diff2_var",
    "jerk_std",
    "longest_flatline_duration_s",
    "overlap_B_magnitude_cv",
    "signal_std",
    "peak_count",
]


def ch_type(cid: str) -> str:
    return "Magnetometer" if cid in MAGNETOMETER_CHANNELS else "Photodiode"


def ch_label(cid: str) -> str:
    return f"{ch_type(cid)} ({cid})"


def clean_num(v, ndigits: int | None = None):
    if v is None:
        return None
    try:
        fv = float(v)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(fv):
        return None
    return round(fv, ndigits) if ndigits is not None else fv


def stratified_bootstrap_ap_ci(y: np.ndarray, s: np.ndarray, n_boot: int = 300, seed: int = 42):
    rng = np.random.default_rng(seed)
    pos = np.where(y == 1)[0]
    neg = np.where(y == 0)[0]
    boots = np.empty(n_boot, dtype=float)
    for i in range(n_boot):
        idx = np.concatenate([
            rng.choice(pos, size=len(pos), replace=True),
            rng.choice(neg, size=len(neg), replace=True),
        ])
        boots[i] = average_precision_score(y[idx], s[idx])
    lo, hi = np.percentile(boots, [2.5, 97.5])
    return float(lo), float(hi)


def downsample_idx(n: int, max_pts: int = 180) -> np.ndarray:
    if n <= max_pts:
        return np.arange(n, dtype=int)
    return np.unique(np.linspace(0, n - 1, num=max_pts, dtype=int))


def main() -> None:
    print(f"Reading artifacts from {OUTPUTS_DIR} ...")
    scores = pd.read_csv(OUTPUTS_DIR / "scores.csv")
    scores["channel"] = scores["channel"].astype(str).str.strip().str.upper()
    scores["sensor_type"] = scores["channel"].map(ch_type)
    scores["channel_label"] = scores["channel"].map(ch_label)
    scores["segment_id"] = scores["segment_id"].astype(int)
    scores["label"] = scores["label"].astype(int)
    scores["alert_flag"] = scores["alert_flag"].astype(int)

    features = pd.read_parquet(OUTPUTS_DIR / "features.parquet")
    features["channel"] = features["channel"].astype(str).str.strip().str.upper()
    features["sensor_type"] = features["channel"].map(ch_type)
    features["segment_id"] = features["segment_id"].astype(int)

    cleaned = pd.read_parquet(OUTPUTS_DIR / "cleaned_segments.parquet")
    cleaned["channel"] = cleaned["channel"].astype(str).str.strip().str.upper()
    cleaned["timestamp"] = pd.to_datetime(cleaned["timestamp"], utc=True)
    cleaned = cleaned.sort_values(["segment_id", "timestamp"])

    errors = pd.read_parquet(OUTPUTS_DIR / "per_timestep_errors.parquet")
    errors["timestamp"] = pd.to_datetime(errors["timestamp"], utc=True)
    errors["segment_id"] = errors["segment_id"].astype(int)

    # Pre-trained PCA artifacts (read-only transform!)
    imputer = joblib.load(OUTPUTS_DIR / "imputer.joblib")
    scaler = joblib.load(OUTPUTS_DIR / "scaler.joblib")
    pca = joblib.load(OUTPUTS_DIR / "pca.joblib")
    pca_cols = list(imputer.feature_names_in_)

    # Segment metadata
    seg_meta = (
        cleaned.groupby("segment_id", as_index=False)
        .agg(
            start_time=("timestamp", "min"),
            end_time=("timestamp", "max"),
            n_samples=("timestamp", "count"),
        )
    )
    seg_meta["duration_s"] = (seg_meta["end_time"] - seg_meta["start_time"]).dt.total_seconds()
    seg_meta["start_hour_utc"] = seg_meta["start_time"].dt.hour

    scores = scores.merge(seg_meta, on="segment_id", how="left")

    # Nominal train medians
    nom_tr = features[(features["train"] == 1) & (features["label"] == 0)]
    nom_medians = {}
    for c in features.select_dtypes(include=[np.number]).columns:
        if c in ("segment_id", "label", "train"):
            continue
        if nom_tr[c].notna().any():
            nom_medians[c] = float(nom_tr[c].median())

    # Exact PCA residuals on test split (version-safe read-only transform)
    feat_test = features[features["segment_id"].isin(scores["segment_id"])].set_index("segment_id").loc[scores["segment_id"]]
    raw_mat = feat_test[pca_cols].to_numpy(dtype=float)
    fill_vals = np.asarray(imputer.statistics_, dtype=float)
    X = np.where(np.isnan(raw_mat), fill_vals[None, :], raw_mat)
    Xs = (X - np.asarray(scaler.mean_, dtype=float)[None, :]) / np.where(
        np.asarray(scaler.scale_, dtype=float) == 0, 1.0, np.asarray(scaler.scale_, dtype=float)
    )[None, :]
    centered = Xs - np.asarray(pca.mean_, dtype=float)[None, :]
    comps = np.asarray(pca.components_, dtype=float)
    Xr = (centered @ comps.T) @ comps + np.asarray(pca.mean_, dtype=float)[None, :]
    res_sq = (Xs - Xr) ** 2
    res_totals = np.maximum(res_sq.sum(axis=1), 1e-12)

    # Per-model percentiles
    pct_maps = {}
    for col in MODEL_COLS:
        pct_maps[col] = scores[col].rank(pct=True, method="average").to_numpy() * 100.0

    # Error-band thresholds (95th pct of each localizer model)
    err_thresholds = {}
    for m in ERROR_MODELS:
        vals = errors.loc[errors["model"] == m, "normalized_error"].dropna()
        err_thresholds[m] = round(max(float(np.nanpercentile(vals, 95)), 1.0), 2) if len(vals) else 4.0

    # Band counts per segment per error model
    band_counts_by_model = {}
    for m in ERROR_MODELS:
        thr = err_thresholds[m]
        sub = errors[errors["model"] == m]
        bc = (sub["normalized_error"].fillna(-1.0) >= thr).groupby(sub["segment_id"]).sum()
        band_counts_by_model[m] = {int(k): int(v) for k, v in bc.to_dict().items()}

    # Default alert threshold inferred from scores.csv boundary
    flagged_min = float(scores.loc[scores["alert_flag"] == 1, "final_score_0_100"].min())
    unflagged_max = float(scores.loc[scores["alert_flag"] == 0, "final_score_0_100"].max())
    default_threshold = round((flagged_min + unflagged_max) / 2.0, 1)

    # Build segments.json
    segments_out = []
    for i, row in scores.iterrows():
        sid = int(row["segment_id"])
        top_idx = np.argsort(res_sq[i])[::-1][:5]
        contribs = []
        for j in top_idx:
            fname = pca_cols[j]
            val = clean_num(feat_test.iloc[i][fname])
            med = nom_medians.get(fname)
            ratio = clean_num(val / med, 3) if (val is not None and med not in (None, 0)) else None
            contribs.append({
                "feature": fname,
                "pct": round(float(100.0 * res_sq[i, j] / res_totals[i]), 1),
                "value": val,
                "nominal_median": clean_num(med),
                "ratio": ratio,
            })

        # Primary driver across standalone models (highest percentile rank)
        standalone_cols = ["pca_score", "cfc_context_score", "cfc_score", "lstm_score", "persistence_score"]
        driver_col = max(standalone_cols, key=lambda c: float(pct_maps[c][i]))
        driver_lbl = MODEL_LABELS[driver_col]

        # Key scatter/explorer features
        feat_vals = {
            c: clean_num(feat_test.iloc[i][c])
            for c in HEATMAP_FEATURES
            if c in feat_test.columns
        }

        top3_txt = ", ".join(
            f"{c['feature']} ({c['ratio']:.1f}×)" if (c["ratio"] is not None and abs(c["ratio"]) >= 1)
            else c["feature"]
            for c in contribs[:3]
        )
        sc_val = float(row["final_score_0_100"])
        if row["alert_flag"] == 1:
            alert_text = (
                f"Alert on {row['channel_label']} (score {sc_val:.1f}/100 >= {default_threshold:.1f}), "
                f"driven by {driver_lbl}; top PCA shifts: {top3_txt}."
            )
        else:
            alert_text = (
                f"Nominal profile on {row['channel_label']} (score {sc_val:.1f}/100 vs threshold {default_threshold:.1f}); "
                f"largest relative terms: {top3_txt}."
            )

        segments_out.append({
            "segment_id": sid,
            "channel": str(row["channel"]),
            "channel_label": str(row["channel_label"]),
            "sensor_type": str(row["sensor_type"]),
            "label": int(row["label"]),
            "alert_flag_default": int(row["alert_flag"]),
            "start_time": row["start_time"].isoformat() if pd.notna(row["start_time"]) else None,
            "end_time": row["end_time"].isoformat() if pd.notna(row["end_time"]) else None,
            "duration_s": clean_num(row["duration_s"], 1),
            "n_samples": int(row["n_samples"]) if pd.notna(row["n_samples"]) else 0,
            "start_hour_utc": int(row["start_hour_utc"]) if pd.notna(row["start_hour_utc"]) else 0,
            "scores": {c: clean_num(row[c], 6) for c in MODEL_COLS},
            "percentiles": {c: round(float(pct_maps[c][i]), 1) for c in MODEL_COLS},
            "driver_model": driver_col,
            "driver_model_label": driver_lbl,
            "top_features": contribs,
            "alert_text": alert_text,
            "features": feat_vals,
            "band_points": {m: band_counts_by_model[m].get(sid, 0) for m in ERROR_MODELS},
        })

    # Per-model evaluation metrics, PR curves, ROC curves, bootstrap CI
    y = scores["label"].to_numpy().astype(int)
    prevalence = float(y.mean())
    n_test = len(scores)
    k_default = int((scores["alert_flag"] == 1).sum())

    model_metrics = []
    pr_curves = {}
    roc_curves = {}
    decision_map = {
        "pca_score": ("KEPT · PRIMARY", "Strongest whole-segment detector and exact feature residual attribution across channels."),
        "cfc_context_score": ("LOCALIZER-ONLY", "Best contextual CfC localizer for spike timing; raw errors can explode on tiny-scale flatlines."),
        "lstm_score": ("LOCALIZER-ONLY", "Strong sequence localizer for sharp transient spikes; complementary to whole-segment PCA."),
        "cfc_score": ("LOCALIZER-ONLY", "Baseline CfC without context; supplies per-timestep normalized error bands."),
        "persistence_score": ("BASELINE · DROPPED", "Naive last-value predictor retained strictly as a benchmark sanity check."),
        "final_score_0_100": ("BLENDED ENSEMBLE", "Legacy rank-blended 0–100 score exported by notebook; lower AUC-PR than standalone PCA."),
    }

    for col in MODEL_COLS:
        s = scores[col].to_numpy(dtype=float)
        ap = float(average_precision_score(y, s))
        ra = float(roc_auc_score(y, s))
        ci_lo, ci_hi = stratified_bootstrap_ap_ci(y, s, n_boot=300, seed=42)

        if col == "final_score_0_100":
            yp = (s >= default_threshold).astype(int)
            op_note = f"Score ≥ {default_threshold:.1f}"
        else:
            cutoff = float(np.sort(s)[::-1][max(0, k_default - 1)])
            yp = (s >= cutoff).astype(int)
            op_note = f"Top-{k_default} matched rate"

        cm = confusion_matrix(y, yp, labels=[0, 1])
        tn, fp, fn, tp = int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1])

        order = np.argsort(s)[::-1]
        topk = {str(k): round(float(y[order[:k]].mean() * 100.0), 1) for k in (10, 20, 50) if k <= n_test}

        dec_status, dec_note = decision_map[col]
        model_metrics.append({
            "key": col,
            "label": MODEL_LABELS[col],
            "decision": dec_status,
            "note": dec_note,
            "auc_pr": round(ap, 4),
            "auc_pr_ci95": [round(ci_lo, 4), round(ci_hi, 4)],
            "roc_auc": round(ra, 4),
            "precision": round(float(precision_score(y, yp, zero_division=0)), 4),
            "recall": round(float(recall_score(y, yp, zero_division=0)), 4),
            "f1": round(float(f1_score(y, yp, zero_division=0)), 4),
            "accuracy": round(float(accuracy_score(y, yp)), 4),
            "tp": tp, "fp": fp, "fn": fn, "tn": tn,
            "operating_point": op_note,
            "topk_precision_pct": topk,
        })

        # PR curve thinned to <= 220 points
        prec, rec, _ = precision_recall_curve(y, s)
        idx = downsample_idx(len(prec), 200)
        pr_curves[col] = {
            "label": MODEL_LABELS[col],
            "ap": round(ap, 4),
            "recall": [round(float(v), 4) for v in rec[idx]],
            "precision": [round(float(v), 4) for v in prec[idx]],
        }

        # ROC curve thinned
        fpr, tpr, _ = roc_curve(y, s)
        idx_r = downsample_idx(len(fpr), 200)
        roc_curves[col] = {
            "label": MODEL_LABELS[col],
            "auc": round(ra, 4),
            "fpr": [round(float(v), 4) for v in fpr[idx_r]],
            "tpr": [round(float(v), 4) for v in tpr[idx_r]],
        }

    # Live threshold sweep for ensemble 0-100
    ens_s = scores["final_score_0_100"].to_numpy(dtype=float)
    threshold_sweep = []
    for thr in range(0, 101, 2):
        yp = (ens_s >= thr).astype(int)
        cm = confusion_matrix(y, yp, labels=[0, 1])
        threshold_sweep.append({
            "t": thr,
            "precision": round(float(precision_score(y, yp, zero_division=0)), 4),
            "recall": round(float(recall_score(y, yp, zero_division=0)), 4),
            "f1": round(float(f1_score(y, yp, zero_division=0)), 4),
            "alerts": int(yp.sum()),
            "fp": int(cm[0, 1]),
        })

    # PCA explained variance
    evr = pca.explained_variance_ratio_
    pca_variance = {
        "components": [int(i + 1) for i in range(len(evr))],
        "individual_pct": [round(float(v * 100.0), 2) for v in evr],
        "cumulative_pct": [round(float(v * 100.0), 2) for v in np.cumsum(evr)],
    }

    # Heatmaps
    channels_sorted = sorted(scores["channel"].unique().tolist())

    # 1. Channel x Model AUC-PR heatmap
    ch_model_aucpr = []
    for ch in channels_sorted:
        sub = scores[scores["channel"] == ch]
        yc = sub["label"].to_numpy().astype(int)
        row_vals = []
        for col in MODEL_COLS:
            if len(np.unique(yc)) < 2:
                row_vals.append(None)
            else:
                row_vals.append(round(float(average_precision_score(yc, sub[col].to_numpy(dtype=float))), 3))
        ch_model_aucpr.append({
            "channel": ch,
            "label": ch_label(ch),
            "n": int(len(sub)),
            "pos": int(yc.sum()),
            "values": row_vals,
        })

    # 2. Spearman correlation among all 6 model scores
    model_corr = scores[MODEL_COLS].corr(method="spearman").fillna(0.0).round(3).to_numpy().tolist()

    # 3. Channel x Feature log2 shift heatmap (labeled anomaly vs nominal median)
    ft_joined = feat_test.reset_index().drop(columns=["label", "channel"], errors="ignore").merge(
        scores[["segment_id", "channel", "label"]], on="segment_id"
    )
    shift_features = [f for f in HEATMAP_FEATURES if f in ft_joined.columns and f != "gap_count" and f != "dt_std_s"]
    ch_feature_shift = []
    for ch in channels_sorted:
        sub = ft_joined[ft_joined["channel"] == ch]
        an = sub[sub["label"] == 1]
        no = sub[sub["label"] == 0]
        vals = []
        for f in shift_features:
            if len(an) == 0 or len(no) == 0:
                vals.append(None)
                continue
            am = float(an[f].median()) if an[f].notna().any() else np.nan
            nm = float(no[f].median()) if no[f].notna().any() else np.nan
            if math.isfinite(am) and math.isfinite(nm) and am > 0 and nm > 0:
                vals.append(round(float(np.clip(math.log2(am / nm), -5.0, 5.0)), 2))
            else:
                vals.append(0.0 if (math.isfinite(am) and math.isfinite(nm)) else None)
        ch_feature_shift.append({
            "channel": ch,
            "label": ch_label(ch),
            "values": vals,
        })

    # 4. Feature Spearman correlations (all, Magnetometer, Photodiode)
    valid_hm_feats = [f for f in HEATMAP_FEATURES if f in ft_joined.columns]
    feat_corr = {}
    for scope_name, scope_df in [
        ("All", ft_joined),
        ("Magnetometer", ft_joined[ft_joined["channel"].isin(MAGNETOMETER_CHANNELS)]),
        ("Photodiode", ft_joined[~ft_joined["channel"].isin(MAGNETOMETER_CHANNELS)]),
    ]:
        corr_df = scope_df[valid_hm_feats].corr(method="spearman").fillna(0.0).round(3)
        feat_corr[scope_name] = corr_df.to_numpy().tolist()

    # 5. Score distributions (percentile-normalized 0-100 for fair visual comparison across scales)
    score_dist = {}
    for col in MODEL_COLS:
        pcts = pct_maps[col]
        score_dist[col] = {
            "label": MODEL_LABELS[col],
            "nominal": [round(float(v), 1) for v in pcts[y == 0]],
            "anomalous": [round(float(v), 1) for v in pcts[y == 1]],
        }

    # Nominal-train 10-90% envelopes per channel on 100-pt normalized time axis
    envelopes = {}
    grid = np.linspace(0.0, 1.0, 80)
    nom_clean = cleaned[(cleaned["train"] == 1) & (cleaned["anomaly"] == 0)]
    for ch in channels_sorted:
        curves = []
        for _, g in nom_clean[nom_clean["channel"] == ch].groupby("segment_id"):
            vals = g["value"].dropna().to_numpy(dtype=float)
            if len(vals) < 3:
                continue
            curves.append(np.interp(grid, np.linspace(0.0, 1.0, len(vals)), vals))
        if curves:
            mat = np.vstack(curves)
            envelopes[ch] = {
                "n": len(curves),
                "t": [round(float(x), 3) for x in grid],
                "p10": [clean_num(x) for x in np.nanpercentile(mat, 10, axis=0)],
                "med": [clean_num(x) for x in np.nanpercentile(mat, 50, axis=0)],
                "p90": [clean_num(x) for x in np.nanpercentile(mat, 90, axis=0)],
            }

    # Compact waveforms for ALL 529 test segments (instant click-to-inspect!)
    print("Building compact waveforms.json for all 529 test segments ...")
    test_ids = set(scores["segment_id"].tolist())
    raw_by_seg = {int(sid): g for sid, g in cleaned[cleaned["segment_id"].isin(test_ids)].groupby("segment_id")}
    err_by_seg_model = {}
    for (sid, m), g in errors.groupby(["segment_id", "model"]):
        err_by_seg_model[(int(sid), str(m))] = g.sort_values("timestamp")

    waveforms = {}
    for sid in sorted(test_ids):
        g_raw = raw_by_seg.get(sid)
        if g_raw is None or g_raw.empty:
            continue
        idx = downsample_idx(len(g_raw), 140)
        sub_raw = g_raw.iloc[idx]
        ts_arr = sub_raw["timestamp"].dt.strftime("%Y-%m-%dT%H:%M:%SZ").tolist()
        val_arr = [clean_num(v) for v in sub_raw["value"].to_numpy(dtype=float)]
        raw_ts_index = pd.Index(sub_raw["timestamp"])

        errs_out = {}
        for m in ERROR_MODELS:
            ge = err_by_seg_model.get((sid, m))
            if ge is None or ge.empty:
                errs_out[m] = []
                continue
            aligned = ge.set_index("timestamp")["normalized_error"].reindex(raw_ts_index)
            errs_out[m] = [clean_num(v, 3) for v in aligned.to_numpy(dtype=float)]

        waveforms[str(sid)] = {
            "t": ts_arr,
            "v": val_arr,
            "e": errs_out,
        }

    # Guided Demo curated cases
    df_sc = pd.DataFrame([
        {
            "segment_id": s["segment_id"],
            "channel_label": s["channel_label"],
            "label": s["label"],
            "flag": s["alert_flag_default"],
            "score": s["scores"]["final_score_0_100"],
            "pca": s["scores"]["pca_score"],
            "driver": s["driver_model_label"],
            "band": s["band_points"]["cfc_context_False"],
        }
        for s in segments_out
    ])
    df_sc["tag"] = np.where((df_sc["label"] == 1) & (df_sc["flag"] == 1), "TP",
                   np.where((df_sc["label"] == 0) & (df_sc["flag"] == 1), "FP",
                   np.where((df_sc["label"] == 1) & (df_sc["flag"] == 0), "FN", "TN")))
    demo_cases = []
    used = set()
    for title, mask, sort_col, caption_fn, force_analyst in [
        ("1 · Best True Positive", df_sc["tag"] == "TP", "score",
         lambda r: f"Highest-scoring true anomaly ({r['score']:.1f}/100) on {r['channel_label']}, driven by {r['driver']}.", False),
        ("2 · Localized Spike", (df_sc["tag"] == "TP") & (df_sc["band"] > 0), "band",
         lambda r: f"Compact localized error run ({int(r['band'])} samples above threshold) on {r['channel_label']}.", False),
        ("3 · Whole-Segment PCA Shift", df_sc["label"] == 1, "pca",
         lambda r: f"Extreme PCA profile residual ({r['pca']:.1f}) indicating a segment-wide anomaly on {r['channel_label']}.", False),
        ("4 · False Positive (Analyst)", df_sc["tag"] == "FP", "score",
         lambda r: f"Nominal segment scored {r['score']:.1f}/100 on {r['channel_label']} — illustrates triage separation.", True),
        ("5 · False Negative (Analyst)", df_sc["tag"] == "FN", "pca",
         lambda r: f"Labeled anomaly missed by blended threshold (score {r['score']:.1f}/100, PCA {r['pca']:.1f}) on {r['channel_label']}.", True),
    ]:
        cands = df_sc[mask & (~df_sc["segment_id"].isin(used))]
        if cands.empty:
            continue
        r = cands.sort_values(sort_col, ascending=(title.startswith("2"))).iloc[0]
        used.add(int(r["segment_id"]))
        demo_cases.append({
            "segment_id": int(r["segment_id"]),
            "title": title,
            "caption": caption_fn(r),
            "force_analyst": force_analyst,
        })

    # Write files
    summary = {
        "dataset": "ESA OPS-SAT-AD",
        "test_segments": n_test,
        "train_segments": int((features["train"] == 1).sum()),
        "positive_count": int(y.sum()),
        "prevalence": round(prevalence, 4),
        "default_threshold": default_threshold,
        "time_start": scores["start_time"].min().isoformat(),
        "time_end": scores["end_time"].max().isoformat(),
        "channels": [
            {"id": ch, "label": ch_label(ch), "type": ch_type(ch)}
            for ch in channels_sorted
        ],
        "model_cols": MODEL_COLS,
        "model_labels": MODEL_LABELS,
        "error_models": ERROR_MODELS,
        "error_thresholds": err_thresholds,
        "model_metrics": model_metrics,
        "pr_curves": pr_curves,
        "roc_curves": roc_curves,
        "threshold_sweep": threshold_sweep,
        "pca_variance": pca_variance,
        "heatmaps": {
            "channel_model_aucpr": ch_model_aucpr,
            "model_spearman": model_corr,
            "shift_features": shift_features,
            "channel_feature_shift": ch_feature_shift,
            "corr_features": valid_hm_feats,
            "feature_spearman": feat_corr,
        },
        "score_distributions": score_dist,
        "guided_demo": demo_cases,
    }

    (OUT_DIR / "summary.json").write_text(json.dumps(summary, separators=(",", ":")), encoding="utf-8")
    (OUT_DIR / "segments.json").write_text(json.dumps(segments_out, separators=(",", ":")), encoding="utf-8")
    (OUT_DIR / "envelopes.json").write_text(json.dumps(envelopes, separators=(",", ":")), encoding="utf-8")
    (OUT_DIR / "waveforms.json").write_text(json.dumps(waveforms, separators=(",", ":")), encoding="utf-8")

    for p in sorted(OUT_DIR.glob("*.json")):
        print(f"  wrote {p.name:20s} {p.stat().st_size / 1024:8.1f} KB")
    print("Done!")


if __name__ == "__main__":
    main()
