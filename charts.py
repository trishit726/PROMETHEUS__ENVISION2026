"""Plotly figure builders for the Spacecraft Anomaly Intelligence console.

All figures share a single dark mission-control template (`mission_control_dark`)
and consistent semantic palette from `utils.py`.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots

from utils import (
    MAX_PLOT_POINTS,
    PALETTE,
    channel_color_map,
    channel_label,
    compute_alert_runs,
    downsample_df,
    format_sci,
    format_utc,
    model_display_name,
    register_plotly_template,
)

TEMPLATE = register_plotly_template()


def _base_layout(fig: go.Figure, title: str | None = None, height: int = 360, **extra: Any) -> go.Figure:
    kwargs: dict[str, Any] = dict(
        template=TEMPLATE,
        height=height,
    )
    if title is not None:
        kwargs["title"] = {"text": title, "x": 0.0, "xanchor": "left"}
    kwargs.update(extra)
    fig.update_layout(**kwargs)
    return fig


def _empty_fig(message: str, height: int = 300) -> go.Figure:
    fig = go.Figure()
    fig.add_annotation(
        text=message,
        xref="paper",
        yref="paper",
        x=0.5,
        y=0.5,
        showarrow=False,
        font={"color": PALETTE["muted"], "size": 13},
    )
    fig.update_xaxes(visible=False)
    fig.update_yaxes(visible=False)
    return _base_layout(fig, height=height)


# ---------------------------------------------------------------------------
# PAGE 1: OVERVIEW
# ---------------------------------------------------------------------------
def build_alert_timeline(
    df: pd.DataFrame,
    threshold: float,
    analyst_view: bool = False,
    height: int = 370,
) -> go.Figure:
    """Scatter of segments by start time (x) vs anomaly score 0-100 (y), colored by channel."""
    if df.empty or "start_time" not in df.columns or df["start_time"].isna().all():
        return _empty_fig("No segments with timestamps match the current filters.", height=height)

    plot_df = downsample_df(df.sort_values("start_time"), max_points=MAX_PLOT_POINTS)
    cmap = channel_color_map(plot_df["channel"].unique().tolist())

    fig = go.Figure()
    for ch in sorted(plot_df["channel"].unique()):
        sub = plot_df[plot_df["channel"] == ch]
        flagged = sub["alert_flag"] == 1
        custom = np.stack(
            [
                sub["segment_id"].astype(str).to_numpy(),
                sub["channel_label"].to_numpy(),
                sub["start_time"].apply(format_utc).to_numpy(),
                sub["anomaly_score_0_100"].apply(lambda v: f"{v:.1f}").to_numpy(),
                sub["outcome_tag"].astype(str).to_numpy() if analyst_view and "outcome_tag" in sub.columns else np.full(len(sub), ""),
            ],
            axis=1,
        )
        hover = (
            "<b>Segment %{customdata[0]}</b><br>"
            "%{customdata[1]}<br>"
            "Start: %{customdata[2]}<br>"
            "Score: %{customdata[3]}/100"
            + ("<br>Outcome: %{customdata[4]}" if analyst_view else "")
            + "<extra></extra>"
        )
        sizes = np.where(flagged, 11, 7)
        symbols = np.where(flagged, "diamond", "circle")
        line_colors = np.where(flagged, PALETTE["alert"], "rgba(255,255,255,0.2)")
        line_widths = np.where(flagged, 1.8, 0.6)

        fig.add_trace(
            go.Scatter(
                x=sub["start_time"],
                y=sub["anomaly_score_0_100"],
                mode="markers",
                name=channel_label(ch),
                customdata=custom,
                hovertemplate=hover,
                marker={
                    "color": cmap.get(ch, PALETTE["nominal_blue"]),
                    "size": sizes,
                    "symbol": symbols,
                    "opacity": np.where(flagged, 0.98, 0.72),
                    "line": {"color": line_colors, "width": line_widths},
                },
            )
        )

    # Threshold line
    fig.add_hline(
        y=threshold,
        line_dash="dash",
        line_color=PALETTE["alert"],
        line_width=1.8,
        annotation_text=f"Alert threshold ({threshold:.1f})",
        annotation_position="top left",
        annotation_font={"color": PALETTE["alert"], "size": 11},
    )
    # Near-threshold subtle band
    band_lo = max(0.0, threshold - 10.0)
    fig.add_hrect(
        y0=band_lo,
        y1=threshold,
        fillcolor=PALETTE["amber_soft"],
        line_width=0,
        layer="below",
    )

    return _base_layout(
        fig,
        title="Segment Anomaly Timeline (UTC) — click any point to investigate",
        height=height,
        xaxis_title="Segment Start Time (UTC)",
        yaxis_title="Anomaly Score (0–100)",
        yaxis_range=[0, 105],
        legend={"orientation": "h", "yanchor": "bottom", "y": 1.02, "x": 0.0, "xanchor": "left"},
        margin={"l": 56, "r": 24, "t": 76, "b": 48},
        clickmode="event+select",
    )


def build_channel_alert_bar(df: pd.DataFrame, height: int = 330) -> go.Figure:
    """Bar chart of active alert counts per channel."""
    if df.empty:
        return _empty_fig("No data to display.", height=height)

    agg = (
        df.groupby(["channel", "channel_label"], as_index=False)
        .agg(alerts=("alert_flag", "sum"), total=("segment_id", "count"))
        .sort_values(["alerts", "total"], ascending=[True, True])
    )
    agg["rate_pct"] = np.where(agg["total"] > 0, 100.0 * agg["alerts"] / agg["total"], 0.0)
    bar_colors = [
        PALETTE["alert"] if a > 0 else PALETTE["nominal"]
        for a in agg["alerts"]
    ]

    fig = go.Figure(
        go.Bar(
            x=agg["alerts"],
            y=agg["channel_label"],
            orientation="h",
            marker={"color": bar_colors, "line": {"color": "rgba(255,255,255,0.08)", "width": 0.5}},
            text=[f"{int(a)} / {int(n)} ({r:.1f}%)" for a, n, r in zip(agg["alerts"], agg["total"], agg["rate_pct"])],
            textposition="outside",
            textfont={"color": PALETTE["text"], "size": 11},
            hovertemplate="<b>%{y}</b><br>Alerts: %{x}<br>%{text}<extra></extra>",
        )
    )
    max_x = max(float(agg["alerts"].max()), 1.0)
    return _base_layout(
        fig,
        title="Active Alerts per Channel",
        height=height,
        xaxis_title="Active Alert Count",
        yaxis_title="",
        xaxis_range=[0, max_x * 1.32],
        margin={"l": 168, "r": 32, "t": 44, "b": 44},
    )


def build_channel_hour_heatmap(df: pd.DataFrame, height: int = 330) -> go.Figure:
    """Heatmap of active alert counts across channel x hour-of-day (UTC)."""
    if df.empty or "start_hour_utc" not in df.columns or df["start_hour_utc"].isna().all():
        return _empty_fig("Timestamps unavailable for hour-of-day heatmap.", height=height)

    hours = list(range(24))
    ch_labels = sorted(df["channel_label"].unique().tolist())
    pivot = (
        df.pivot_table(
            index="channel_label",
            columns="start_hour_utc",
            values="alert_flag",
            aggfunc="sum",
            fill_value=0,
        )
        .reindex(index=ch_labels, columns=hours, fill_value=0)
    )

    colorscale = [
        [0.0, PALETTE["surface_alt"]],
        [0.01, "#1E3A5F"],
        [0.45, PALETTE["amber"]],
        [1.0, PALETTE["alert"]],
    ]

    fig = go.Figure(
        go.Heatmap(
            z=pivot.to_numpy(),
            x=[f"{h:02d}" for h in hours],
            y=pivot.index.tolist(),
            colorscale=colorscale,
            hovertemplate="<b>%{y}</b><br>Hour: %{x}:00 UTC<br>Alerts: %{z}<extra></extra>",
            colorbar={"title": "Alerts", "tickfont": {"color": PALETTE["muted"]}},
        )
    )
    return _base_layout(
        fig,
        title="Alert Counts: Channel × Hour of Day (UTC)",
        height=height,
        xaxis_title="Hour of Day (UTC)",
        yaxis_title="",
        xaxis={"dtick": 2},
        margin={"l": 168, "r": 24, "t": 44, "b": 44},
    )


# ---------------------------------------------------------------------------
# PAGE 2: SEGMENT INVESTIGATOR
# ---------------------------------------------------------------------------
def build_score_gauge(score: float, threshold: float, height: int = 190) -> go.Figure:
    """Compact 0-100 anomaly score gauge with threshold marker."""
    if score >= threshold:
        bar_color = PALETTE["alert"]
    elif score >= threshold - 10.0:
        bar_color = PALETTE["amber"]
    else:
        bar_color = PALETTE["nominal"]

    fig = go.Figure(
        go.Indicator(
            mode="gauge+number",
            value=score,
            number={"suffix": " / 100", "font": {"color": PALETTE["text"], "size": 24}},
            gauge={
                "axis": {"range": [0, 100], "tickcolor": PALETTE["muted"], "tickfont": {"color": PALETTE["muted"], "size": 10}},
                "bar": {"color": bar_color, "thickness": 0.72},
                "bgcolor": PALETTE["surface_alt"],
                "borderwidth": 1,
                "bordercolor": PALETTE["border"],
                "steps": [
                    {"range": [0, max(0.0, threshold - 10.0)], "color": "rgba(20, 184, 166, 0.14)"},
                    {"range": [max(0.0, threshold - 10.0), threshold], "color": "rgba(245, 158, 11, 0.18)"},
                    {"range": [threshold, 100], "color": "rgba(239, 68, 68, 0.18)"},
                ],
                "threshold": {
                    "line": {"color": PALETTE["alert"], "width": 3},
                    "thickness": 0.9,
                    "value": threshold,
                },
            },
        )
    )
    return _base_layout(fig, height=height, margin={"l": 18, "r": 18, "t": 18, "b": 8})


def build_synced_telemetry_error_plot(
    ts_df: pd.DataFrame,
    channel: str,
    error_threshold: float,
    error_model_label: str = "Localizer",
    clip_error_p99: bool = True,
    is_ramp_flagged: bool = False,
    height: int = 470,
) -> go.Figure:
    """Stacked shared-x subplot: raw value on top, normalized error below with exact alert run shading."""
    if ts_df.empty or "timestamp" not in ts_df.columns:
        return _empty_fig("No time-series samples found for this segment.", height=height)

    df = ts_df.sort_values("timestamp").copy()
    has_err = "normalized_error" in df.columns and df["normalized_error"].notna().any()
    if has_err:
        runs = compute_alert_runs(df["timestamp"], df["in_alert_band"]) if "in_alert_band" in df.columns else []
    else:
        runs = []

    plot_df = downsample_df(df, max_points=MAX_PLOT_POINTS)

    fig = make_subplots(
        rows=2,
        cols=1,
        shared_xaxes=True,
        vertical_spacing=0.08,
        row_heights=[0.54, 0.46],
        subplot_titles=(
            f"Raw Telemetry — {channel_label(channel)}",
            f"Normalized Prediction Error — {error_model_label}" if has_err else "Normalized Prediction Error (unavailable)",
        ),
    )

    # Top panel: raw telemetry
    raw_err_str = (
        plot_df["normalized_error"].apply(lambda v: format_sci(v) if pd.notna(v) else "N/A").to_numpy()
        if has_err
        else np.full(len(plot_df), "N/A")
    )
    raw_val_str = plot_df["value"].apply(format_sci).to_numpy() if "value" in plot_df.columns else np.full(len(plot_df), "N/A")
    raw_ts_str = plot_df["timestamp"].apply(format_utc).to_numpy()
    custom = np.stack([raw_ts_str, raw_val_str, raw_err_str], axis=1)

    if "value" in plot_df.columns:
        fig.add_trace(
            go.Scatter(
                x=plot_df["timestamp"],
                y=plot_df["value"],
                mode="lines",
                name="value (raw units)",
                line={"color": PALETTE["nominal_blue"], "width": 1.6},
                customdata=custom,
                hovertemplate="<b>%{customdata[0]}</b><br>Value: %{customdata[1]} raw units<br>Norm. Error: %{customdata[2]}<extra></extra>",
            ),
            row=1,
            col=1,
        )

    # Bottom panel: normalized error
    if has_err:
        err_vals = plot_df["normalized_error"].to_numpy(dtype=float)
        y_err_plot = err_vals.copy()
        y_upper_note = ""
        if clip_error_p99:
            finite = err_vals[np.isfinite(err_vals)]
            if len(finite) > 5:
                cap = max(float(np.percentile(finite, 99.0)), error_threshold * 1.6)
                if np.nanmax(finite) > cap * 1.05:
                    y_err_plot = np.minimum(err_vals, cap)
                    y_upper_note = f" (axis capped at {format_sci(cap)}; hover shows exact)"
        fig.add_trace(
            go.Scatter(
                x=plot_df["timestamp"],
                y=y_err_plot,
                mode="lines",
                name="normalized error",
                line={"color": PALETTE["amber"], "width": 1.5},
                fill="tozeroy",
                fillcolor="rgba(245, 158, 11, 0.12)",
                customdata=custom,
                hovertemplate="<b>%{customdata[0]}</b><br>Value: %{customdata[1]} raw units<br>Norm. Error: %{customdata[2]}<extra></extra>",
            ),
            row=2,
            col=1,
        )
        fig.add_hline(
            y=error_threshold,
            line_dash="dash",
            line_color=PALETTE["alert"],
            line_width=1.4,
            annotation_text=f"Error band threshold ({error_threshold:.2f})",
            annotation_position="top left",
            annotation_font={"color": PALETTE["alert"], "size": 10},
            row=2,
            col=1,
        )
        if y_upper_note:
            fig.update_yaxes(title_text=f"norm. error{y_upper_note}", row=2, col=1)
        else:
            fig.update_yaxes(title_text="normalized error", row=2, col=1)

    # Shade contiguous alert runs on BOTH panels identically
    for t_start, t_end in runs:
        # Handle single-point runs visually with tiny padding
        x0 = t_start
        x1 = t_end if t_end > t_start else t_start + pd.Timedelta(seconds=1)
        for row_idx in (1, 2):
            fig.add_vrect(
                x0=x0,
                x1=x1,
                fillcolor="rgba(239, 68, 68, 0.22)",
                line_width=0,
                layer="below",
                row=row_idx,
                col=1,
            )

    if is_ramp_flagged and not runs:
        fig.add_annotation(
            text="Flagged by PCA profile (whole-segment shape) — no localized error band",
            xref="paper",
            yref="paper",
            x=0.5,
            y=0.98,
            showarrow=False,
            bgcolor="rgba(245, 158, 11, 0.18)",
            bordercolor=PALETTE["amber"],
            borderwidth=1,
            borderpad=5,
            font={"color": PALETTE["amber"], "size": 11},
        )

    fig.update_yaxes(title_text="value (raw units)", exponentformat="e", row=1, col=1)
    fig.update_yaxes(exponentformat="e", row=2, col=1)
    fig.update_xaxes(title_text="Timestamp (UTC)", row=2, col=1)

    # Style subplot titles
    for ann in fig.layout.annotations:
        if ann.text and ("Raw Telemetry" in ann.text or "Normalized Prediction Error" in ann.text):
            ann.font = {"color": PALETTE["text"], "size": 12}

    return _base_layout(
        fig,
        height=height,
        hovermode="x unified",
        showlegend=False,
        margin={"l": 68, "r": 24, "t": 44, "b": 48},
    )


def build_contributor_bar(contributors: list[dict[str, Any]], method_label: str, height: int = 290) -> go.Figure:
    """Horizontal bars of top-5 contributing features as % of total residual with Nx median arrows."""
    if not contributors:
        return _empty_fig("Feature attribution unavailable for this segment.", height=height)

    ordered = list(reversed(contributors))
    names = [c["feature"] for c in ordered]
    pcts = [c["pct_residual"] for c in ordered]
    labels = []
    colors = []
    for c in ordered:
        ratio = c.get("ratio_vs_median")
        if ratio is not None and math.isfinite(ratio) and ratio > 0:
            arrow = "↑" if ratio >= 1 else "↓"
            lbl = f"{c['pct_residual']:.1f}%  ({ratio:.1f}× nominal median {arrow})" if abs(ratio) >= 1 else f"{c['pct_residual']:.1f}%  ({ratio:.2f}× nominal median {arrow})"
            colors.append(PALETTE["alert"] if (ratio >= 2.0 or ratio <= 0.5) else PALETTE["amber"])
        else:
            lbl = f"{c['pct_residual']:.1f}%  (median = 0)"
            colors.append(PALETTE["nominal_blue"])
        labels.append(lbl)

    fig = go.Figure(
        go.Bar(
            x=pcts,
            y=names,
            orientation="h",
            marker={"color": colors, "line": {"color": "rgba(255,255,255,0.08)", "width": 0.5}},
            text=labels,
            textposition="outside",
            textfont={"color": PALETTE["text"], "size": 11},
            hovertemplate="<b>%{y}</b><br>Share of residual: %{x:.1f}%<extra></extra>",
        )
    )
    max_x = max(max(pcts), 1.0)
    return _base_layout(
        fig,
        title=f"Top Contributing Features ({method_label})",
        height=height,
        xaxis_title="% of Total Residual",
        yaxis_title="",
        xaxis_range=[0, max_x * 1.65],
        margin={"l": 200, "r": 24, "t": 44, "b": 44},
    )


def build_normal_vs_abnormal_overlay(
    grid: np.ndarray,
    seg_vals: np.ndarray,
    env_med: np.ndarray,
    env_p10: np.ndarray,
    env_p90: np.ndarray,
    channel: str,
    segment_id: int,
    n_nominal: int,
    is_flagged: bool,
    height: int = 330,
) -> go.Figure:
    """Overlay segment curve on nominal-train median & 10-90% envelope (normalized time 0-1)."""
    if len(seg_vals) < 2 or np.all(np.isnan(env_med)):
        return _empty_fig("Insufficient nominal-train reference data for this channel.", height=height)

    seg_t = np.linspace(0.0, 1.0, len(seg_vals))
    seg_color = PALETTE["alert"] if is_flagged else PALETTE["nominal_blue"]

    fig = go.Figure()
    # 10-90% band
    fig.add_trace(
        go.Scatter(
            x=np.concatenate([grid, grid[::-1]]),
            y=np.concatenate([env_p90, env_p10[::-1]]),
            fill="toself",
            fillcolor="rgba(100, 116, 139, 0.24)",
            line={"color": "rgba(0,0,0,0)"},
            hoverinfo="skip",
            name=f"Nominal 10–90% envelope (n={n_nominal})",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=grid,
            y=env_med,
            mode="lines",
            line={"color": PALETTE["context"], "width": 2.0, "dash": "dash"},
            name="Nominal median",
            hovertemplate="Norm. time: %{x:.2f}<br>Nominal median: %{y:.3e}<extra></extra>",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=seg_t,
            y=seg_vals,
            mode="lines",
            line={"color": seg_color, "width": 2.2},
            name=f"Segment {segment_id}",
            hovertemplate="Norm. time: %{x:.2f}<br>Segment value: %{y:.3e}<extra></extra>",
        )
    )
    return _base_layout(
        fig,
        title=f"Segment {segment_id} vs Nominal Envelope — {channel_label(channel)} (display only)",
        height=height,
        xaxis_title="Normalized Segment Time (0 → 1)",
        yaxis_title="value (raw units)",
        yaxis_exponentformat="e",
        legend={"orientation": "h", "yanchor": "bottom", "y": 1.02, "x": 0.0},
        margin={"l": 68, "r": 24, "t": 72, "b": 48},
    )


def build_side_by_side_nearest(
    grid: np.ndarray,
    target_curve: np.ndarray,
    nearest_curve: np.ndarray,
    segment_id: int,
    nearest_id: int | None,
    is_flagged: bool,
    height: int = 310,
) -> go.Figure:
    """Side-by-side comparison of target segment vs nearest nominal segment of the same channel."""
    if nearest_id is None or np.all(np.isnan(nearest_curve)):
        return _empty_fig("No nominal comparison segment found in this channel.", height=height)

    fig = make_subplots(
        rows=1,
        cols=2,
        shared_yaxes=True,
        subplot_titles=(f"Selected Segment {segment_id}", f"Nearest Nominal Segment {nearest_id}"),
        horizontal_spacing=0.06,
    )
    fig.add_trace(
        go.Scatter(
            x=grid,
            y=target_curve,
            mode="lines",
            line={"color": PALETTE["alert"] if is_flagged else PALETTE["nominal_blue"], "width": 2.0},
            name=f"Seg {segment_id}",
            hovertemplate="Norm. time: %{x:.2f}<br>Value: %{y:.3e}<extra></extra>",
        ),
        row=1,
        col=1,
    )
    fig.add_trace(
        go.Scatter(
            x=grid,
            y=nearest_curve,
            mode="lines",
            line={"color": PALETTE["nominal"], "width": 2.0},
            name=f"Nearest nominal {nearest_id}",
            hovertemplate="Norm. time: %{x:.2f}<br>Value: %{y:.3e}<extra></extra>",
        ),
        row=1,
        col=2,
    )
    fig.update_yaxes(title_text="value (raw units)", exponentformat="e", row=1, col=1)
    fig.update_xaxes(title_text="Normalized Time (0 → 1)", row=1, col=1)
    fig.update_xaxes(title_text="Normalized Time (0 → 1)", row=1, col=2)
    for ann in fig.layout.annotations:
        ann.font = {"color": PALETTE["text"], "size": 12}
    return _base_layout(fig, height=height, showlegend=False, margin={"l": 68, "r": 24, "t": 44, "b": 48})


# ---------------------------------------------------------------------------
# PAGE 3: CHANNEL HEALTH
# ---------------------------------------------------------------------------
def build_channel_score_distribution(df: pd.DataFrame, threshold: float, height: int = 380) -> go.Figure:
    """Box/violin distribution of anomaly scores per channel, nominal vs flagged."""
    if df.empty:
        return _empty_fig("No segments match the current filters.", height=height)

    fig = go.Figure()
    for flagged_val, name, color in [
        (0, "Nominal", PALETTE["nominal"]),
        (1, "Flagged Alert", PALETTE["alert"]),
    ]:
        sub = df[df["alert_flag"] == flagged_val]
        if sub.empty:
            continue
        fig.add_trace(
            go.Box(
                x=sub["channel_label"],
                y=sub["anomaly_score_0_100"],
                name=name,
                marker={"color": color, "size": 4},
                line={"color": color},
                boxmean=True,
                hovertemplate="<b>%{x}</b><br>Status: " + name + "<br>Score: %{y:.1f}<extra></extra>",
            )
        )

    fig.add_hline(
        y=threshold,
        line_dash="dash",
        line_color=PALETTE["alert"],
        line_width=1.4,
        annotation_text=f"Threshold ({threshold:.1f})",
        annotation_position="top right",
        annotation_font={"color": PALETTE["alert"], "size": 11},
    )
    return _base_layout(
        fig,
        title="Anomaly Score Distribution by Channel (Nominal vs Flagged)",
        height=height,
        boxmode="group",
        xaxis_title="",
        yaxis_title="Anomaly Score (0–100)",
        yaxis_range=[0, 105],
        legend={"orientation": "h", "yanchor": "bottom", "y": 1.02, "x": 0.0},
        margin={"l": 56, "r": 24, "t": 72, "b": 80},
    )


def build_feature_scatter(
    df: pd.DataFrame,
    feat_x: str,
    feat_y: str,
    height: int = 360,
) -> go.Figure:
    """2-feature explorer scatter colored by alert status."""
    if df.empty or feat_x not in df.columns or feat_y not in df.columns:
        return _empty_fig("Selected features unavailable.", height=height)

    plot_df = downsample_df(df.dropna(subset=[feat_x, feat_y]), max_points=MAX_PLOT_POINTS)
    if plot_df.empty:
        return _empty_fig("No non-null rows for this feature pair.", height=height)

    fig = go.Figure()
    for flag, label, color, sym in [
        (0, "Nominal", PALETTE["nominal"], "circle"),
        (1, "Alert", PALETTE["alert"], "diamond"),
    ]:
        sub = plot_df[plot_df["alert_flag"] == flag]
        if sub.empty:
            continue
        fig.add_trace(
            go.Scatter(
                x=sub[feat_x],
                y=sub[feat_y],
                mode="markers",
                name=label,
                marker={"color": color, "symbol": sym, "size": 9 if flag else 6, "opacity": 0.9 if flag else 0.65},
                text=sub["segment_id"].astype(str),
                hovertemplate=(
                    "<b>Segment %{text}</b><br>"
                    f"{feat_x}: %{{x:.3e}}<br>"
                    f"{feat_y}: %{{y:.3e}}<extra>{label}</extra>"
                ),
            )
        )
    return _base_layout(
        fig,
        title=f"Feature Space: {feat_x} vs {feat_y}",
        height=height,
        xaxis_title=feat_x,
        yaxis_title=feat_y,
        xaxis_exponentformat="e",
        yaxis_exponentformat="e",
        legend={"orientation": "h", "yanchor": "bottom", "y": 1.02, "x": 0.0},
        margin={"l": 68, "r": 24, "t": 72, "b": 48},
    )


def build_correlation_heatmap(features_df: pd.DataFrame, cols: list[str], title: str, height: int = 420) -> go.Figure:
    """Correlation heatmap for selected numeric features."""
    valid = [c for c in cols if c in features_df.columns and features_df[c].nunique(dropna=True) > 1]
    if len(valid) < 2 or len(features_df) < 3:
        return _empty_fig("Insufficient feature variance for correlation matrix.", height=height)

    corr = features_df[valid].corr(method="spearman").fillna(0.0)
    fig = go.Figure(
        go.Heatmap(
            z=corr.to_numpy(),
            x=valid,
            y=valid,
            zmin=-1,
            zmax=1,
            colorscale=[
                [0.0, PALETTE["nominal_blue"]],
                [0.5, PALETTE["surface_alt"]],
                [1.0, PALETTE["alert"]],
            ],
            hovertemplate="%{x} × %{y}<br>Spearman ρ = %{z:.2f}<extra></extra>",
            colorbar={"title": "ρ", "tickfont": {"color": PALETTE["muted"]}},
        )
    )
    return _base_layout(
        fig,
        title=title,
        height=height,
        xaxis={"tickangle": -35, "tickfont": {"size": 10}},
        yaxis={"tickfont": {"size": 10}, "autorange": "reversed"},
        margin={"l": 165, "r": 24, "t": 48, "b": 120},
    )


# ---------------------------------------------------------------------------
# PAGE 5: MODEL EVALUATION & TRANSPARENCY
# ---------------------------------------------------------------------------
def build_pr_curves(
    curves: dict[str, dict[str, Any]],
    prevalence: float,
    height: int = 380,
) -> go.Figure:
    """Precision-recall curves on the test split with chance line."""
    if not curves:
        return _empty_fig("Labels or model score columns unavailable for PR curves.", height=height)

    palette = [
        PALETTE["nominal_blue"],
        PALETTE["nominal"],
        PALETTE["amber"],
        "#A78BFA",
        "#34D399",
        "#E879F9",
    ]
    fig = go.Figure()
    ordered = sorted(curves.items(), key=lambda kv: kv[1]["ap"], reverse=True)
    for idx, (col, c) in enumerate(ordered):
        width = 2.8 if idx == 0 else 1.8
        fig.add_trace(
            go.Scatter(
                x=c["recall"],
                y=c["precision"],
                mode="lines",
                name=f"{c['label']} (AUC-PR = {c['ap']:.3f})",
                line={"color": palette[idx % len(palette)], "width": width},
                hovertemplate=f"<b>{c['label']}</b><br>Recall: %{{x:.3f}}<br>Precision: %{{y:.3f}}<extra></extra>",
            )
        )

    fig.add_hline(
        y=prevalence,
        line_dash="dash",
        line_color=PALETTE["context"],
        line_width=1.5,
        annotation_text=f"Chance baseline ({prevalence:.3f})",
        annotation_position="bottom left",
        annotation_font={"color": PALETTE["muted"], "size": 11},
    )
    return _base_layout(
        fig,
        title="Precision–Recall Curves (Test Split)",
        height=height,
        xaxis_title="Recall",
        yaxis_title="Precision",
        xaxis_range=[0, 1.02],
        yaxis_range=[0, 1.04],
        legend={"x": 0.99, "y": 0.99, "xanchor": "right", "yanchor": "top"},
    )


def build_confusion_matrix_heatmap(cm: np.ndarray, height: int = 300) -> go.Figure:
    """Live confusion matrix heatmap."""
    z = np.asarray(cm)
    labels_x = ["Predicted Nominal", "Predicted Alert"]
    labels_y = ["Actual Nominal", "Actual Alert"]
    text = [
        [f"TN<br>{int(z[0, 0])}", f"FP<br>{int(z[0, 1])}"],
        [f"FN<br>{int(z[1, 0])}", f"TP<br>{int(z[1, 1])}"],
    ]
    fig = go.Figure(
        go.Heatmap(
            z=z,
            x=labels_x,
            y=labels_y,
            text=text,
            texttemplate="%{text}",
            textfont={"color": PALETTE["text"], "size": 14},
            colorscale=[
                [0.0, PALETTE["surface_alt"]],
                [0.5, "#1E4D6B"],
                [1.0, PALETTE["nominal_blue"]],
            ],
            showscale=False,
            hovertemplate="%{y} / %{x}: %{z}<extra></extra>",
        )
    )
    return _base_layout(
        fig,
        title="Live Confusion Matrix",
        height=height,
        yaxis={"autorange": "reversed"},
        margin={"l": 120, "r": 24, "t": 44, "b": 44},
    )


def build_ablation_chart(ablation_df: pd.DataFrame, height: int = 320) -> go.Figure:
    """Horizontal bar chart from ablation_table.csv (adapts to available column names)."""
    if ablation_df is None or ablation_df.empty:
        return _empty_fig("Ablation data not available.", height=height)

    cols = list(ablation_df.columns)
    label_col = cols[0]
    for cand in ("variant", "ablation", "configuration", "experiment", "name", "feature_set"):
        if cand in ablation_df.columns:
            label_col = cand
            break
    num_cols = ablation_df.select_dtypes(include=[np.number]).columns.tolist()
    val_col = num_cols[0] if num_cols else None
    for cand in ("auc_pr", "AUC-PR", "AUC_PR", "ap", "f1", "F1"):
        if cand in ablation_df.columns:
            val_col = cand
            break
    if val_col is None:
        return _empty_fig("No numeric metric column found in ablation_table.csv.", height=height)

    df = ablation_df.sort_values(val_col, ascending=True)
    fig = go.Figure(
        go.Bar(
            x=df[val_col],
            y=df[label_col].astype(str),
            orientation="h",
            marker={"color": PALETTE["nominal_blue"]},
            text=[f"{v:.3f}" for v in df[val_col]],
            textposition="outside",
            textfont={"color": PALETTE["text"], "size": 11},
        )
    )
    return _base_layout(
        fig,
        title=f"Ablation Study ({val_col})",
        height=height,
        xaxis_title=val_col,
        yaxis_title="",
        margin={"l": 190, "r": 48, "t": 44, "b": 44},
    )
