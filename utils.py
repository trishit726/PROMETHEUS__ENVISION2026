"""Shared constants, design system, formatting helpers, and pure utilities."""

from __future__ import annotations

import html
import json
import math
from typing import Any

import numpy as np
import pandas as pd
import plotly.io as pio

# ---------------------------------------------------------------------------
# Design system: dark mission-control palette (single source of truth)
# ---------------------------------------------------------------------------
PALETTE = {
    "bg": "#0B1020",
    "surface": "#131A2E",
    "surface_alt": "#1A2340",
    "border": "#24304F",
    "text": "#E8EEF9",
    "muted": "#94A3B8",
    # Semantic status colors (never mix these with channel palette)
    "alert": "#EF4444",          # Red: active alert
    "alert_soft": "rgba(239, 68, 68, 0.16)",
    "amber": "#F59E0B",          # Amber: near-threshold
    "amber_soft": "rgba(245, 158, 11, 0.16)",
    "nominal": "#14B8A6",        # Teal: nominal
    "nominal_blue": "#38BDF8",   # Sky blue: nominal / primary accent
    "nominal_soft": "rgba(20, 184, 166, 0.16)",
    "context": "#64748B",        # Grey: context / reference baselines
    "context_soft": "rgba(100, 116, 139, 0.18)",
    "grid": "rgba(148, 163, 184, 0.12)",
}

# Categorical palette for channels (deliberately avoids pure red #EF4444)
CHANNEL_COLOR_SEQUENCE = [
    "#38BDF8",  # sky
    "#14B8A6",  # teal
    "#A78BFA",  # violet
    "#34D399",  # emerald
    "#60A5FA",  # blue
    "#FBBF24",  # warm amber-gold
    "#E879F9",  # orchid
    "#2DD4BF",  # cyan-teal
    "#818CF8",  # indigo
]

NEAR_THRESHOLD_MARGIN = 10.0  # score points below threshold styled amber
MAX_PLOT_POINTS = 5000

MAGNETOMETER_CHANNELS = {"CADC0872", "CADC0873", "CADC0874"}

MODEL_DISPLAY_NAMES = {
    "pca_score": "PCA Profile",
    "cfc_score": "CfC (no context)",
    "cfc_context_score": "CfC (context)",
    "cfc_context_False": "CfC (no context)",
    "cfc_context_True": "CfC (context)",
    "lstm_score": "LSTM",
    "persistence_score": "Persistence",
    "persistence": "Persistence",
    "iforest_score": "Isolation Forest",
    "anomaly_score_0_100": "Ensemble Score (0–100)",
    "final_score_0_100": "Ensemble Score (0–100)",
}

# Friendly mapping between scores.csv model score column and per_timestep_errors model key
ERROR_MODEL_TO_SCORE_COL = {
    "cfc_context_False": "cfc_score",
    "cfc_context_True": "cfc_context_score",
    "lstm": "lstm_score",
    "persistence": "persistence_score",
}

SCORE_COL_TO_ERROR_MODEL = {v: k for k, v in ERROR_MODEL_TO_SCORE_COL.items()}

OUTCOME_COLORS = {
    "TP": PALETTE["nominal"],
    "FP": PALETTE["amber"],
    "FN": PALETTE["alert"],
    "TN": PALETTE["context"],
}

TRIAGE_OPTIONS = ["Unreviewed", "Acknowledged", "False alarm", "Escalated"]

TEMPLATE_NAME = "mission_control_dark"


def register_plotly_template() -> str:
    """Register and return the shared mission-control dark Plotly template."""
    layout = {
        "paper_bgcolor": "rgba(0,0,0,0)",
        "plot_bgcolor": PALETTE["surface"],
        "font": {
            "family": "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
            "color": PALETTE["text"],
            "size": 12,
        },
        "title": {
            "font": {"size": 15, "color": PALETTE["text"]},
            "x": 0.0,
            "xanchor": "left",
        },
        "colorway": CHANNEL_COLOR_SEQUENCE,
        "xaxis": {
            "gridcolor": PALETTE["grid"],
            "zerolinecolor": PALETTE["border"],
            "linecolor": PALETTE["border"],
            "tickfont": {"color": PALETTE["muted"], "size": 11},
            "title": {"font": {"color": PALETTE["muted"], "size": 12}},
        },
        "yaxis": {
            "gridcolor": PALETTE["grid"],
            "zerolinecolor": PALETTE["border"],
            "linecolor": PALETTE["border"],
            "tickfont": {"color": PALETTE["muted"], "size": 11},
            "title": {"font": {"color": PALETTE["muted"], "size": 12}},
        },
        "legend": {
            "bgcolor": "rgba(19, 26, 46, 0.72)",
            "bordercolor": PALETTE["border"],
            "borderwidth": 1,
            "font": {"color": PALETTE["text"], "size": 11},
        },
        "hoverlabel": {
            "bgcolor": "#0F172A",
            "bordercolor": PALETTE["border"],
            "font": {"color": PALETTE["text"], "size": 12},
        },
        "margin": {"l": 56, "r": 24, "t": 44, "b": 48},
    }
    pio.templates[TEMPLATE_NAME] = {"layout": layout}
    return TEMPLATE_NAME


# ---------------------------------------------------------------------------
# Channel naming & type helpers (never invent axes, faces, or physical units)
# ---------------------------------------------------------------------------
def channel_type(channel_id: str) -> str:
    """Return 'Magnetometer' for CADC0872-0874, else 'Photodiode'."""
    cid = str(channel_id).strip().upper()
    if cid in MAGNETOMETER_CHANNELS:
        return "Magnetometer"
    return "Photodiode"


def channel_label(channel_id: str) -> str:
    """Format channel id strictly as 'Magnetometer (CADC0872)' or 'Photodiode (CADC0884)'."""
    cid = str(channel_id).strip().upper()
    return f"{channel_type(cid)} ({cid})"


def channel_color_map(channels: list[str]) -> dict[str, str]:
    """Deterministic color assignment for sorted channel ids."""
    ordered = sorted({str(c).strip().upper() for c in channels})
    return {
        ch: CHANNEL_COLOR_SEQUENCE[i % len(CHANNEL_COLOR_SEQUENCE)]
        for i, ch in enumerate(ordered)
    }


def model_display_name(col_or_key: str) -> str:
    return MODEL_DISPLAY_NAMES.get(col_or_key, col_or_key.replace("_score", "").replace("_", " ").title())


# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------
def format_utc(ts: Any, include_date: bool = True) -> str:
    """Format timestamp-like value strictly as UTC."""
    if ts is None or (isinstance(ts, float) and math.isnan(ts)):
        return "N/A"
    try:
        parsed = pd.Timestamp(ts)
        if parsed.tzinfo is None:
            parsed = parsed.tz_localize("UTC")
        else:
            parsed = parsed.tz_convert("UTC")
        if include_date:
            return parsed.strftime("%Y-%m-%d %H:%M:%S UTC")
        return parsed.strftime("%H:%M:%S UTC")
    except Exception:
        return str(ts)


def format_sci(val: Any, sig: int = 3) -> str:
    """Format numbers with scientific notation when very small or very large."""
    if val is None:
        return "N/A"
    try:
        num = float(val)
    except (TypeError, ValueError):
        return str(val)
    if not math.isfinite(num):
        return "N/A"
    if num == 0:
        return "0"
    abs_val = abs(num)
    if abs_val < 1e-2 or abs_val >= 1e5:
        return f"{num:.{sig - 1}e}"
    if abs_val >= 100:
        return f"{num:,.1f}"
    if abs_val >= 1:
        return f"{num:.2f}"
    return f"{num:.4f}"


def humanize_feature_name(name: str) -> str:
    """Keep feature identifiers clear and readable without inventing physics."""
    return str(name).replace("_", " ")


def status_from_score(score: float, threshold: float) -> tuple[str, str]:
    """Return (status_label, color_hex) using consistent alert/amber/nominal palette."""
    if score >= threshold:
        return "ALERT", PALETTE["alert"]
    if score >= threshold - NEAR_THRESHOLD_MARGIN:
        return "NEAR THRESHOLD", PALETTE["amber"]
    return "NOMINAL", PALETTE["nominal"]


def parse_top_features(raw: Any, limit: int = 5) -> list[str]:
    """Parse top_features from JSON list/dict or comma-separated string."""
    if raw is None or (isinstance(raw, float) and math.isnan(raw)):
        return []
    if isinstance(raw, list):
        items = [str(x).strip() for x in raw if str(x).strip()]
        return items[:limit]
    if isinstance(raw, dict):
        items = [str(k).strip() for k in raw.keys() if str(k).strip()]
        return items[:limit]
    text = str(raw).strip()
    if not text:
        return []
    if text.startswith("[") or text.startswith("{"):
        try:
            parsed = json.loads(text)
            return parse_top_features(parsed, limit=limit)
        except (json.JSONDecodeError, TypeError):
            pass
    return [part.strip() for part in text.split(",") if part.strip()][:limit]


def synthesize_alert_text(
    channel: str,
    score: float,
    threshold: float,
    driver_model: str,
    top_features: list[str],
    feature_ratios: list[dict[str, Any]] | None = None,
) -> str:
    """Build a concise, factual plain-English alert summary from real numbers."""
    ch_lbl = channel_label(channel)
    top3 = top_features[:3]
    driver = model_display_name(driver_model) if driver_model else "scoring ensemble"

    if feature_ratios:
        bits = []
        for item in feature_ratios[:3]:
            ratio = item.get("ratio_vs_median")
            fname = item["feature"]
            if ratio is not None and math.isfinite(ratio) and ratio > 0:
                direction = "above" if ratio >= 1 else "below"
                bits.append(f"{fname} ({ratio:.1f}x {direction} median)" if ratio >= 1 else f"{fname} ({ratio:.2f}x median)")
            else:
                bits.append(fname)
        feat_phrase = ", ".join(bits)
    elif top3:
        feat_phrase = ", ".join(top3)
    else:
        feat_phrase = "multi-feature telemetry profile"

    if score >= threshold:
        return (
            f"Alert on {ch_lbl} (score {score:.1f}/100 >= {threshold:.1f}), "
            f"driven by {driver}; top deviations: {feat_phrase}."
        )
    if score >= threshold - NEAR_THRESHOLD_MARGIN:
        return (
            f"Near-threshold activity on {ch_lbl} (score {score:.1f}/100, threshold {threshold:.1f}); "
            f"watch {feat_phrase}."
        )
    return (
        f"Nominal profile on {ch_lbl} (score {score:.1f}/100 vs threshold {threshold:.1f}); "
        f"largest relative terms: {feat_phrase}."
    )


def compute_alert_runs(timestamps: pd.Series, in_band: pd.Series) -> list[tuple[pd.Timestamp, pd.Timestamp]]:
    """Return contiguous (start, end) timestamp intervals where in_band is True."""
    if timestamps.empty or in_band.empty:
        return []
    flags = in_band.fillna(False).astype(bool).to_numpy()
    if not flags.any():
        return []
    ts_vals = pd.to_datetime(timestamps, utc=True).to_numpy()
    runs: list[tuple[pd.Timestamp, pd.Timestamp]] = []
    start_idx: int | None = None
    for i, flag in enumerate(flags):
        if flag and start_idx is None:
            start_idx = i
        elif not flag and start_idx is not None:
            runs.append((pd.Timestamp(ts_vals[start_idx]), pd.Timestamp(ts_vals[i - 1])))
            start_idx = None
    if start_idx is not None:
        runs.append((pd.Timestamp(ts_vals[start_idx]), pd.Timestamp(ts_vals[-1])))
    return runs


def downsample_df(df: pd.DataFrame, max_points: int = MAX_PLOT_POINTS) -> pd.DataFrame:
    """Uniformly stride-downsample a DataFrame above max_points, preserving endpoints."""
    if df is None or len(df) <= max_points:
        return df
    idx = np.linspace(0, len(df) - 1, num=max_points, dtype=int)
    return df.iloc[np.unique(idx)]


def esc(text: Any) -> str:
    """HTML-escape untrusted or data-derived strings."""
    return html.escape(str(text), quote=True)


def build_incident_report_html(
    segment_id: int | str,
    channel: str,
    score: float,
    threshold: float,
    status: str,
    start_utc: str,
    end_utc: str,
    alert_text: str,
    driver_model: str,
    contributors: list[dict[str, Any]],
    model_scores: list[dict[str, Any]],
    fig_html: str,
    triage_status: str = "Unreviewed",
    outcome_tag: str | None = None,
) -> str:
    """Generate a self-contained HTML incident report with inline Plotly chart."""
    badge_color = PALETTE["alert"] if status == "ALERT" else (
        PALETTE["amber"] if status == "NEAR THRESHOLD" else PALETTE["nominal"]
    )
    contrib_rows = ""
    for row in contributors:
        ratio = row.get("ratio_vs_median")
        if ratio is not None and math.isfinite(ratio):
            arrow = "↑" if ratio >= 1 else "↓"
            ratio_txt = f"{ratio:.2f}× nominal median {arrow}"
        else:
            ratio_txt = "N/A"
        contrib_rows += (
            f"<tr><td>{esc(row['feature'])}</td>"
            f"<td>{row['pct_residual']:.1f}%</td>"
            f"<td>{esc(format_sci(row.get('value')))}</td>"
            f"<td>{esc(format_sci(row.get('nominal_median')))}</td>"
            f"<td>{esc(ratio_txt)}</td></tr>"
        )
    if not contrib_rows:
        contrib_rows = "<tr><td colspan='5'>No feature attribution available.</td></tr>"

    model_rows = ""
    for m in model_scores:
        model_rows += (
            f"<tr><td>{esc(m['model'])}</td>"
            f"<td>{esc(format_sci(m['raw_score']))}</td>"
            f"<td>{m['percentile']:.1f}th</td>"
            f"<td>{esc(m['role'])}</td></tr>"
        )

    outcome_html = (
        f"<div><span class='meta-lbl'>Outcome Tag</span><span class='meta-val'>{esc(outcome_tag)}</span></div>"
        if outcome_tag
        else ""
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Incident Report — Segment {esc(segment_id)} ({esc(channel)})</title>
<style>
  body {{
    background: {PALETTE['bg']};
    color: {PALETTE['text']};
    font-family: Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    margin: 0;
    padding: 28px;
    line-height: 1.5;
  }}
  .wrap {{ max-width: 1080px; margin: 0 auto; }}
  .header {{
    display: flex; justify-content: space-between; align-items: flex-start;
    border-bottom: 1px solid {PALETTE['border']}; padding-bottom: 16px; margin-bottom: 20px;
    gap: 16px; flex-wrap: wrap;
  }}
  h1 {{ margin: 0 0 6px 0; font-size: 22px; }}
  h2 {{ font-size: 15px; margin: 0 0 10px 0; color: {PALETTE['nominal_blue']}; text-transform: uppercase; letter-spacing: 0.04em; }}
  .sub {{ color: {PALETTE['muted']}; font-size: 13px; }}
  .badge {{
    display: inline-block; padding: 6px 14px; border-radius: 999px;
    background: {badge_color}29; border: 1px solid {badge_color}; color: {badge_color};
    font-weight: 700; font-size: 13px;
  }}
  .card {{
    background: {PALETTE['surface']}; border: 1px solid {PALETTE['border']};
    border-radius: 10px; padding: 18px; margin-bottom: 18px;
  }}
  .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }}
  .meta-lbl {{ display: block; color: {PALETTE['muted']}; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }}
  .meta-val {{ display: block; font-size: 15px; font-weight: 600; margin-top: 2px; font-variant-numeric: tabular-nums; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
  th, td {{ text-align: left; padding: 8px 10px; border-bottom: 1px solid {PALETTE['border']}; }}
  th {{ color: {PALETTE['muted']}; font-weight: 600; font-size: 11px; text-transform: uppercase; }}
  .alert-box {{
    background: {PALETTE['surface_alt']}; border-left: 3px solid {badge_color};
    padding: 12px 14px; border-radius: 6px; font-size: 14px;
  }}
  .foot {{ color: {PALETTE['muted']}; font-size: 11px; margin-top: 24px; text-align: center; }}
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <div>
      <h1>Spacecraft Anomaly Intelligence — Incident Report</h1>
      <div class="sub">Segment {esc(segment_id)} &middot; {esc(channel_label(channel))} &middot; {esc(start_utc)} to {esc(end_utc)}</div>
    </div>
    <span class="badge">{esc(status)} &middot; {score:.1f}/100</span>
  </div>

  <div class="card">
    <div class="grid">
      <div><span class="meta-lbl">Anomaly Score</span><span class="meta-val">{score:.2f} / 100</span></div>
      <div><span class="meta-lbl">Alert Threshold</span><span class="meta-val">{threshold:.1f} / 100</span></div>
      <div><span class="meta-lbl">Primary Driver</span><span class="meta-val">{esc(model_display_name(driver_model))}</span></div>
      <div><span class="meta-lbl">Triage Status</span><span class="meta-val">{esc(triage_status)}</span></div>
      {outcome_html}
    </div>
  </div>

  <div class="card">
    <h2>Operator Alert Summary</h2>
    <div class="alert-box">{esc(alert_text)}</div>
  </div>

  <div class="card">
    <h2>Telemetry &amp; Reconstruction Error</h2>
    {fig_html}
  </div>

  <div class="card">
    <h2>Top Contributing Features</h2>
    <table>
      <thead><tr><th>Feature</th><th>% Residual</th><th>Segment Value</th><th>Nominal Median</th><th>Relative Shift</th></tr></thead>
      <tbody>{contrib_rows}</tbody>
    </table>
  </div>

  <div class="card">
    <h2>Per-Model Scores</h2>
    <table>
      <thead><tr><th>Model</th><th>Raw Score</th><th>Test Percentile</th><th>Role</th></tr></thead>
      <tbody>{model_rows}</tbody>
    </table>
  </div>

  <div class="foot">
    Generated from exported ESA OPS-SAT-AD telemetry analysis artifacts. Evaluated on one dataset; not validated on other missions.
  </div>
</div>
</body>
</html>"""
