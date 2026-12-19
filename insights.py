"""Data-driven insight card generators (zero hard-coded statistics).

Each insight returns a dict with:
- id, title, headline, so_what, fig, analyst_only
If a required column or statistic cannot be computed, that insight is silently skipped.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots

from data import DashboardData
from utils import PALETTE, channel_label, format_sci, register_plotly_template

TEMPLATE = register_plotly_template()


def _apply_template(fig: go.Figure, title: str, height: int = 290, **extra: Any) -> go.Figure:
    kwargs: dict[str, Any] = {
        "template": TEMPLATE,
        "title": {"text": title, "x": 0.0, "xanchor": "left", "font": {"size": 13}},
        "height": height,
        "margin": {"l": 56, "r": 24, "t": 48, "b": 48},
    }
    kwargs.update(extra)
    fig.update_layout(**kwargs)
    return fig


def _insight_a_channel_rate(scores: pd.DataFrame) -> dict[str, Any] | None:
    """a) Which channel has the highest alert rate vs the median channel."""
    if scores.empty or "channel" not in scores.columns or "alert_flag" not in scores.columns:
        return None
    agg = (
        scores.groupby(["channel", "channel_label"], as_index=False)
        .agg(n=("segment_id", "count"), alerts=("alert_flag", "sum"), rate=("alert_flag", "mean"))
    )
    if len(agg) < 2 or agg["alerts"].sum() == 0:
        return None
    agg["rate_pct"] = agg["rate"] * 100.0
    agg = agg.sort_values("rate_pct", ascending=True)
    top = agg.iloc[-1]
    med_rate = float(agg["rate_pct"].median())
    diff_pp = float(top["rate_pct"] - med_rate)

    if med_rate > 0:
        rel_str = f"{top['rate_pct'] / med_rate:.1f}× the median channel ({med_rate:.1f}%)"
    else:
        rel_str = f"+{diff_pp:.1f} pp above the median channel ({med_rate:.1f}%)"

    sample_note = f" (note: small sample n={int(top['n'])})" if int(top["n"]) < 10 else f" (n={int(top['n'])})"
    headline = (
        f"{top['channel_label']} has the highest alert rate at {top['rate_pct']:.1f}%"
        f"{sample_note} — {rel_str}."
    )

    # Also highlight largest-volume alerted channel if different
    vol_top = agg.sort_values("alerts", ascending=False).iloc[0]
    if vol_top["channel"] != top["channel"] and vol_top["alerts"] > 0:
        so_what = (
            f"Check sample size before prioritizing hardware: {top['channel_label']} leads by rate "
            f"({int(top['alerts'])}/{int(top['n'])}), while {vol_top['channel_label']} generates the most "
            f"total alerts ({int(vol_top['alerts'])}/{int(vol_top['n'])}, {vol_top['rate_pct']:.1f}%)."
        )
    else:
        so_what = (
            f"Prioritize calibration and trend review on {top['channel_label']}, which accounts for "
            f"{int(top['alerts'])} of {int(agg['alerts'].sum())} active alerts in view."
        )

    colors = [
        PALETTE["alert"] if r == top["rate_pct"] else (PALETTE["amber"] if r > med_rate else PALETTE["nominal"])
        for r in agg["rate_pct"]
    ]
    fig = go.Figure(
        go.Bar(
            x=agg["rate_pct"],
            y=agg["channel_label"],
            orientation="h",
            marker={"color": colors},
            text=[f"{r:.1f}% (n={int(n)})" for r, n in zip(agg["rate_pct"], agg["n"])],
            textposition="outside",
            textfont={"color": PALETTE["text"], "size": 10},
        )
    )
    fig.add_vline(
        x=med_rate,
        line_dash="dash",
        line_color=PALETTE["context"],
        line_width=1.4,
        annotation_text=f"Median ({med_rate:.1f}%)",
        annotation_position="top",
        annotation_font={"color": PALETTE["muted"], "size": 10},
    )
    max_x = max(float(agg["rate_pct"].max()), 1.0)
    fig.update_xaxes(title_text="Alert Rate (%)", range=[0, max_x * 1.32])
    fig.update_layout(margin={"l": 168, "r": 28, "t": 48, "b": 44})
    _apply_template(fig, "Alert Rate by Channel vs Median Channel", height=300, margin={"l": 168, "r": 28, "t": 48, "b": 44})

    return {
        "id": "a",
        "title": "Highest Alert-Rate Channel",
        "headline": headline,
        "so_what": so_what,
        "fig": fig,
        "analyst_only": False,
    }


def _insight_b_spectral_noise(joined: pd.DataFrame) -> dict[str, Any] | None:
    """b) High-frequency spectral energy & noise-floor separation (alert vs nominal median ratio)."""
    cand_cols = [c for c in ("fft_high_frequency_ratio", "highpass_residual_std", "lomb_spectral_entropy") if c in joined.columns]
    if "fft_high_frequency_ratio" not in cand_cols or len(cand_cols) < 1:
        return None
    alerts = joined[joined["alert_flag"] == 1]
    noms = joined[joined["alert_flag"] == 0]
    if alerts.empty or noms.empty:
        return None

    stats = []
    for c in cand_cols:
        a_med = alerts[c].median()
        n_med = noms[c].median()
        if pd.notna(a_med) and pd.notna(n_med) and n_med > 0:
            stats.append((c, float(a_med), float(n_med), float(a_med / n_med)))
    if not stats:
        return None

    primary = next((s for s in stats if s[0] == "fft_high_frequency_ratio"), stats[0])
    noise_pair = next((s for s in stats if s[0] == "highpass_residual_std"), None)

    if noise_pair is not None:
        headline = (
            f"Flagged alerts carry {primary[3]:.1f}× higher median high-frequency spectral energy "
            f"(`fft_high_frequency_ratio`) and {noise_pair[3]:.1f}× higher noise-floor residual "
            f"(`highpass_residual_std`) than nominal segments."
        )
    else:
        headline = (
            f"Flagged alerts carry {primary[3]:.1f}× higher median `{primary[0]}` "
            f"({format_sci(primary[1])} vs {format_sci(primary[2])}) than nominal segments."
        )

    so_what = (
        "High-frequency energy strongly separates alerts from nominal telemetry — operators can inspect "
        "the raw trace for sharp spikes, jitter, or rapid oscillations first before suspecting slow drift."
    )

    fig = make_subplots(
        rows=1,
        cols=min(2, len(stats)),
        subplot_titles=[s[0] for s in stats[:2]],
        horizontal_spacing=0.14,
    )
    for idx, (col, a_med, n_med, ratio) in enumerate(stats[:2], start=1):
        for flag_val, lbl, clr in [(0, "Nominal", PALETTE["nominal"]), (1, "Alert", PALETTE["alert"])]:
            vals = joined.loc[joined["alert_flag"] == flag_val, col].dropna()
            fig.add_trace(
                go.Box(
                    y=vals,
                    name=lbl,
                    marker={"color": clr, "size": 3},
                    line={"color": clr},
                    showlegend=(idx == 1),
                    legendgroup=lbl,
                    boxpoints=False,
                ),
                row=1,
                col=idx,
            )
        fig.update_yaxes(exponentformat="e", type="log" if (a_med > 0 and n_med > 0 and max(a_med / n_med, n_med / a_med) >= 5) else "linear", row=1, col=idx)

    for ann in fig.layout.annotations:
        ann.font = {"color": PALETTE["muted"], "size": 11}
    _apply_template(
        fig,
        "Spectral Energy & Noise Floor: Nominal vs Flagged",
        height=300,
        legend={"orientation": "h", "yanchor": "bottom", "y": 1.08, "x": 0.0},
        margin={"l": 58, "r": 24, "t": 68, "b": 38},
    )

    return {
        "id": "b",
        "title": "High-Frequency Spectral Separation",
        "headline": headline,
        "so_what": so_what,
        "fig": fig,
        "analyst_only": False,
    }


def _insight_c_sampling_gaps(joined: pd.DataFrame, ablation_table: pd.DataFrame | None) -> dict[str, Any] | None:
    """c) Sampling gaps (gap_count / dt_std_s) for alerts vs nominal (+ ablation dependence if available)."""
    cols = [c for c in ("gap_count", "dt_std_s") if c in joined.columns]
    if not cols:
        return None
    alerts = joined[joined["alert_flag"] == 1]
    noms = joined[joined["alert_flag"] == 0]
    if alerts.empty or noms.empty:
        return None

    parts = []
    metric_names = []
    a_rates = []
    n_rates = []
    a_means = []
    n_means = []
    for c in cols:
        a_nz = float((alerts[c].fillna(0) > 0).mean() * 100.0)
        n_nz = float((noms[c].fillna(0) > 0).mean() * 100.0)
        a_mu = float(alerts[c].fillna(0).mean())
        n_mu = float(noms[c].fillna(0).mean())
        metric_names.append(c)
        a_rates.append(a_nz)
        n_rates.append(n_nz)
        a_means.append(a_mu)
        n_means.append(n_mu)
        parts.append(f"{c} > 0 in {a_nz:.1f}% of alerts vs {n_nz:.1f}% of nominal (mean {a_mu:.2f} vs {n_mu:.2f})")

    if all(r == 0 for r in a_rates + n_rates):
        return None

    headline = "Sampling irregularities differ between flagged and nominal segments: " + "; ".join(parts) + "."

    # Append ablation dependence ONLY if ablation_table.csv exists
    ablation_clause = ""
    if ablation_table is not None and not ablation_table.empty:
        text_cols = ablation_table.select_dtypes(exclude=[np.number]).columns.tolist()
        num_cols = ablation_table.select_dtypes(include=[np.number]).columns.tolist()
        if text_cols and num_cols:
            lbl_c = text_cols[0]
            val_c = next((c for c in ("auc_pr", "AUC-PR", "AUC_PR", "ap") if c in num_cols), num_cols[0])
            gap_rows = ablation_table[ablation_table[lbl_c].astype(str).str.lower().str.contains("gap|sampl|timing|dt")]
            if not gap_rows.empty:
                base_val = float(ablation_table[val_c].max())
                drop_val = float(gap_rows[val_c].iloc[0])
                ablation_clause = (
                    f" Ablation shows `{val_c}` moves from {base_val:.3f} to {drop_val:.3f} "
                    f"(Δ = {drop_val - base_val:+.3f}) under `{gap_rows[lbl_c].iloc[0]}`."
                )

    so_what = (
        "Downlink packet drops or irregular timestamps can trigger false alerts or accompany real bus resets — "
        "always verify whether a flagged segment coincides with a sampling gap before escalating."
        + ablation_clause
    )

    fig = make_subplots(
        rows=1,
        cols=len(metric_names),
        subplot_titles=[f"% Non-Zero {m} (Alert vs Nominal)" for m in metric_names],
        horizontal_spacing=0.14,
    )
    for idx, (m, ar, nr, am, nm) in enumerate(zip(metric_names, a_rates, n_rates, a_means, n_means), start=1):
        fig.add_trace(
            go.Bar(
                x=["Nominal", "Alert"],
                y=[nr, ar],
                marker={"color": [PALETTE["nominal"], PALETTE["alert"]]},
                text=[f"{nr:.1f}%<br>(mean {nm:.2f})", f"{ar:.1f}%<br>(mean {am:.2f})"],
                textposition="outside",
                textfont={"color": PALETTE["text"], "size": 10},
                showlegend=False,
            ),
            row=1,
            col=idx,
        )
        y_hi = max(ar, nr, 1.0) * 1.38
        fig.update_yaxes(title_text="% of segments > 0", range=[0, min(115, y_hi)], row=1, col=idx)

    for ann in fig.layout.annotations:
        ann.font = {"color": PALETTE["muted"], "size": 11}
    _apply_template(fig, "Sampling Irregularity Prevalence: Nominal vs Flagged", height=300, margin={"l": 56, "r": 24, "t": 62, "b": 42})

    return {
        "id": "c",
        "title": "Sampling Gaps & Timing Irregularities",
        "headline": headline,
        "so_what": so_what,
        "fig": fig,
        "analyst_only": False,
    }


def _insight_d_b_magnitude_stability(joined: pd.DataFrame) -> dict[str, Any] | None:
    """d) Whether |B| magnitude (overlap_B_magnitude_cv) stays stable in nominal vs flagged magnetometer segments."""
    if "overlap_B_magnitude_cv" not in joined.columns or "sensor_type" not in joined.columns:
        return None
    mag = joined[joined["sensor_type"] == "Magnetometer"].dropna(subset=["overlap_B_magnitude_cv"])
    if mag.empty:
        return None
    alerts = mag[mag["alert_flag"] == 1]["overlap_B_magnitude_cv"]
    noms = mag[mag["alert_flag"] == 0]["overlap_B_magnitude_cv"]
    if len(alerts) < 1 or len(noms) < 2:
        return None

    a_med = float(alerts.median())
    n_med = float(noms.median())
    if not math.isfinite(n_med) or n_med <= 0:
        return None
    ratio = a_med / n_med

    headline = (
        f"In magnetometer segments, |B| magnitude variability (`overlap_B_magnitude_cv`) has a median of "
        f"{n_med:.3f} when nominal versus {a_med:.3f} when flagged ({ratio:.1f}× higher)."
    )
    so_what = (
        "Healthy spacecraft attitude motion rotates the magnetic vector while keeping total field magnitude |B| "
        "relatively steady; a jump in `overlap_B_magnitude_cv` flags genuine sensor or magnetic environment disturbances."
    )

    fig = go.Figure()
    for flag_val, lbl, clr in [(0, "Nominal Magnetometer", PALETTE["nominal"]), (1, "Flagged Magnetometer", PALETTE["alert"])]:
        vals = mag.loc[mag["alert_flag"] == flag_val, "overlap_B_magnitude_cv"]
        fig.add_trace(
            go.Box(
                x=[lbl] * len(vals),
                y=vals,
                name=lbl,
                marker={"color": clr, "size": 5},
                line={"color": clr},
                boxmean=True,
                showlegend=False,
            )
        )
    fig.update_yaxes(title_text="|B| Magnitude CV (unitless ratio)")
    _apply_template(fig, "Magnetometer |B| Stability: Nominal vs Flagged", height=290, margin={"l": 64, "r": 24, "t": 48, "b": 44})

    return {
        "id": "d",
        "title": "Magnetometer |B| Magnitude Stability",
        "headline": headline,
        "so_what": so_what,
        "fig": fig,
        "analyst_only": False,
    }


def _insight_e_topk_precision(scores: pd.DataFrame) -> dict[str, Any] | None:
    """e) Alert-queue quality: precision in top 10, 20, and 50 alerts (Analyst view only)."""
    if scores.empty or "label" not in scores.columns or "anomaly_score_0_100" not in scores.columns:
        return None
    if len(scores) < 10:
        return None
    ranked = scores.sort_values("anomaly_score_0_100", ascending=False)
    prevalence = float(ranked["label"].mean() * 100.0)

    ks = [k for k in (10, 20, 50) if len(ranked) >= k]
    if not ks:
        return None

    ens_precs = [float(ranked.iloc[:k]["label"].mean() * 100.0) for k in ks]
    pca_precs: list[float] | None = None
    if "pca_score" in scores.columns and scores["pca_score"].notna().all():
        pca_ranked = scores.sort_values("pca_score", ascending=False)
        pca_precs = [float(pca_ranked.iloc[:k]["label"].mean() * 100.0) for k in ks]

    parts = ", ".join(f"Top-{k}: {p:.0f}%" for k, p in zip(ks, ens_precs))
    if pca_precs:
        pca_parts = ", ".join(f"Top-{k}: {p:.0f}%" for k, p in zip(ks, pca_precs))
        headline = (
            f"Ensemble alert-queue precision is {parts} (vs {prevalence:.1f}% base rate); "
            f"for comparison, PCA-only ranking achieves {pca_parts}."
        )
    else:
        headline = f"Ensemble alert-queue precision is {parts}, compared to a {prevalence:.1f}% anomaly base rate."

    so_what = (
        "Higher precision in the top of the queue means operators catch true faults immediately during triage "
        "without wading through false alarms — compare PCA-only vs ensemble ranking before locking production weights."
    )

    fig = go.Figure()
    x_labels = [f"Top {k}" for k in ks]
    fig.add_trace(
        go.Bar(
            x=x_labels,
            y=ens_precs,
            name="Ensemble (0–100)",
            marker={"color": PALETTE["nominal_blue"]},
            text=[f"{p:.0f}%" for p in ens_precs],
            textposition="outside",
            textfont={"color": PALETTE["text"], "size": 11},
        )
    )
    if pca_precs:
        fig.add_trace(
            go.Bar(
                x=x_labels,
                y=pca_precs,
                name="PCA Profile Only",
                marker={"color": PALETTE["nominal"]},
                text=[f"{p:.0f}%" for p in pca_precs],
                textposition="outside",
                textfont={"color": PALETTE["text"], "size": 11},
            )
        )
    fig.add_hline(
        y=prevalence,
        line_dash="dash",
        line_color=PALETTE["context"],
        line_width=1.4,
        annotation_text=f"Base rate ({prevalence:.1f}%)",
        annotation_position="top right",
        annotation_font={"color": PALETTE["muted"], "size": 10},
    )
    fig.update_yaxes(title_text="Precision (%)", range=[0, 118])
    _apply_template(
        fig,
        "Alert-Queue Precision@K (Analyst View)",
        height=300,
        barmode="group",
        legend={"orientation": "h", "yanchor": "bottom", "y": 1.04, "x": 0.0},
        margin={"l": 56, "r": 24, "t": 68, "b": 42},
    )

    return {
        "id": "e",
        "title": "Alert-Queue Precision@K",
        "headline": headline,
        "so_what": so_what,
        "fig": fig,
        "analyst_only": True,
    }


def generate_insights(
    data: DashboardData,
    filtered_scores: pd.DataFrame,
    analyst_view: bool = False,
) -> list[dict[str, Any]]:
    """Compute up to 5 data-driven insights from the currently filtered view."""
    if filtered_scores.empty:
        return []

    joined = filtered_scores.copy()
    if not data.features.empty and "segment_id" in data.features.columns:
        extra_cols = [
            c for c in data.features.columns
            if c not in joined.columns and c not in ("channel", "label", "train")
        ]
        if extra_cols:
            joined = joined.merge(
                data.features[["segment_id"] + extra_cols],
                on="segment_id",
                how="left",
            )

    candidates = [
        _insight_a_channel_rate(filtered_scores),
        _insight_b_spectral_noise(joined),
        _insight_c_sampling_gaps(joined, data.ablation_table),
        _insight_d_b_magnitude_stability(joined),
    ]
    if analyst_view:
        candidates.append(_insight_e_topk_precision(filtered_scores))

    return [c for c in candidates if c is not None][:5]
