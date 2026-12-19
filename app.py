"""Spacecraft Anomaly Intelligence: Satellite Telemetry Monitoring Console.

Polished, demo-ready Streamlit dashboard for exported ESA OPS-SAT-AD artifacts.
Reads precomputed files from ./outputs only; never trains or fits any model.
"""

from __future__ import annotations

import datetime as dt
import math
from typing import Any

import numpy as np
import pandas as pd
import streamlit as st
from sklearn.metrics import average_precision_score, recall_score

import charts
import data as ds
import insights as ins
from utils import (
    PALETTE,
    build_incident_report_html,
    channel_label,
    esc,
    format_sci,
    format_utc,
    model_display_name,
    status_from_score,
)

# ---------------------------------------------------------------------------
# Page config & mission-control CSS
# ---------------------------------------------------------------------------
st.set_page_config(
    page_title="Spacecraft Anomaly Intelligence",
    page_icon="🛰️",
    layout="wide",
    initial_sidebar_state="expanded",
)

PAGES = [
    "Overview",
    "Segment Investigator",
    "Channel Health",
    "Insights",
    "Model Evaluation",
]

CUSTOM_CSS = f"""
<style>
  .stApp {{
    background-color: {PALETTE['bg']};
    color: {PALETTE['text']};
  }}
  .block-container {{
    padding-top: 1.4rem;
    padding-bottom: 2.5rem;
    max-width: 1520px;
  }}
  /* Header bar */
  .mc-header {{
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    background: linear-gradient(135deg, #131A2E 0%, #0F172A 100%);
    border: 1px solid {PALETTE['border']};
    border-radius: 14px;
    padding: 18px 24px;
    margin-bottom: 14px;
  }}
  .mc-title {{
    margin: 0;
    font-size: 1.55rem;
    font-weight: 700;
    letter-spacing: -0.015em;
    color: {PALETTE['text']};
  }}
  .mc-subtitle {{
    margin: 4px 0 0 0;
    font-size: 0.9rem;
    color: {PALETTE['muted']};
  }}
  .mc-pill {{
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    border-radius: 999px;
    font-weight: 700;
    font-size: 0.88rem;
    white-space: nowrap;
    letter-spacing: 0.02em;
  }}
  .mc-pill-alert {{
    background: {PALETTE['alert_soft']};
    border: 1px solid {PALETTE['alert']};
    color: #FCA5A5;
  }}
  .mc-pill-ok {{
    background: {PALETTE['nominal_soft']};
    border: 1px solid {PALETTE['nominal']};
    color: #5EEAD4;
  }}
  .mc-pill-dot {{
    width: 9px; height: 9px; border-radius: 50%; display: inline-block;
  }}
  /* KPI cards */
  .kpi-card {{
    background: {PALETTE['surface']};
    border: 1px solid {PALETTE['border']};
    border-radius: 12px;
    padding: 14px 16px;
    height: 100%;
  }}
  .kpi-label {{
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: {PALETTE['muted']};
    margin-bottom: 4px;
  }}
  .kpi-val {{
    font-size: 1.48rem;
    font-weight: 700;
    color: {PALETTE['text']};
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }}
  .kpi-sub {{
    font-size: 0.76rem;
    color: {PALETTE['muted']};
    margin-top: 4px;
    word-wrap: break-word;
  }}
  /* General cards */
  .mc-card {{
    background: {PALETTE['surface']};
    border: 1px solid {PALETTE['border']};
    border-radius: 12px;
    padding: 16px 18px;
    margin-bottom: 12px;
  }}
  .mc-alert-box {{
    background: {PALETTE['surface_alt']};
    border-left: 4px solid {PALETTE['alert']};
    border-radius: 8px;
    padding: 14px 16px;
    font-size: 0.94rem;
    line-height: 1.5;
    white-space: normal;
    word-wrap: break-word;
  }}
  .mc-badge {{
    display: inline-block;
    padding: 4px 11px;
    border-radius: 999px;
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    vertical-align: middle;
  }}
  .demo-banner {{
    background: linear-gradient(90deg, rgba(56,189,248,0.14), rgba(20,184,166,0.08));
    border: 1px solid rgba(56,189,248,0.45);
    border-radius: 12px;
    padding: 12px 16px;
    margin-bottom: 14px;
  }}
  .sowhat {{
    background: rgba(20, 184, 166, 0.09);
    border-left: 3px solid {PALETTE['nominal']};
    border-radius: 6px;
    padding: 10px 14px;
    font-size: 0.88rem;
    color: {PALETTE['text']};
    margin-top: 8px;
  }}
  .disclaimer {{
    font-size: 0.82rem;
    color: {PALETTE['muted']};
    border-top: 1px solid {PALETTE['border']};
    padding-top: 12px;
    margin-top: 16px;
    text-align: center;
  }}
  /* Sidebar refinements */
  section[data-testid="stSidebar"] {{
    background-color: #0E1528;
    border-right: 1px solid {PALETTE['border']};
  }}
  .match-counter {{
    background: {PALETTE['surface_alt']};
    border: 1px solid {PALETTE['border']};
    border-radius: 8px;
    padding: 8px 12px;
    text-align: center;
    font-weight: 600;
    font-size: 0.88rem;
    color: {PALETTE['nominal_blue']};
    margin: 6px 0 10px 0;
  }}
</style>
"""
st.markdown(CUSTOM_CSS, unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# Helpers for state & UI components
# ---------------------------------------------------------------------------
def init_session_state(data: ds.DashboardData) -> None:
    """Initialize all shared filter, navigation, triage, and demo state keys."""
    if "active_page" not in st.session_state:
        st.session_state["active_page"] = "Overview"
    if "selected_segment_id" not in st.session_state:
        if not data.scores.empty:
            top_row = data.scores.sort_values("anomaly_score_0_100", ascending=False).iloc[0]
            st.session_state["selected_segment_id"] = int(top_row["segment_id"])
        else:
            st.session_state["selected_segment_id"] = None
    if "triage" not in st.session_state:
        st.session_state["triage"] = {}  # {int(segment_id): str status}
    if "filter_sensor_type" not in st.session_state:
        st.session_state["filter_sensor_type"] = "All"
    if "filter_channels" not in st.session_state:
        st.session_state["filter_channels"] = sorted(data.scores["channel"].unique().tolist()) if not data.scores.empty else []
    if "filter_search" not in st.session_state:
        st.session_state["filter_search"] = ""
    if "filter_split" not in st.session_state:
        st.session_state["filter_split"] = "Test"
    if "filter_threshold" not in st.session_state:
        st.session_state["filter_threshold"] = float(data.default_threshold)
    if "filter_view_mode" not in st.session_state:
        st.session_state["filter_view_mode"] = "Operator view"
    if "filter_outcome_tags" not in st.session_state:
        st.session_state["filter_outcome_tags"] = ["TP", "FP", "FN", "TN"]
    if "filter_date_range" not in st.session_state:
        st.session_state["filter_date_range"] = _default_date_range(data)
    if "filter_tod_range" not in st.session_state:
        st.session_state["filter_tod_range"] = (dt.time(0, 0), dt.time(23, 59))
    if "demo_active" not in st.session_state:
        st.session_state["demo_active"] = False
    if "demo_step" not in st.session_state:
        st.session_state["demo_step"] = 0
    # Apply deferred widget-state updates before any widget is instantiated
    if "pending_view_mode" in st.session_state:
        st.session_state["filter_view_mode"] = st.session_state.pop("pending_view_mode")
    if "pending_channels" in st.session_state:
        st.session_state["filter_channels"] = st.session_state.pop("pending_channels")


def _default_date_range(data: ds.DashboardData) -> tuple[dt.date, dt.date]:
    if not data.scores.empty and "start_time" in data.scores.columns and data.scores["start_time"].notna().any():
        d_min = data.scores["start_time"].min().date()
        d_max = data.scores["end_time"].max().date() if "end_time" in data.scores.columns and data.scores["end_time"].notna().any() else d_min
        return (d_min, d_max)
    today = dt.date.today()
    return (today, today)


def reset_all_filters(data: ds.DashboardData) -> None:
    st.session_state["filter_sensor_type"] = "All"
    st.session_state["filter_channels"] = sorted(data.scores["channel"].unique().tolist()) if not data.scores.empty else []
    st.session_state["filter_search"] = ""
    st.session_state["filter_split"] = "Test"
    st.session_state["filter_threshold"] = float(data.default_threshold)
    st.session_state["filter_view_mode"] = "Operator view"
    st.session_state["filter_outcome_tags"] = ["TP", "FP", "FN", "TN"]
    st.session_state["filter_date_range"] = _default_date_range(data)
    st.session_state["filter_tod_range"] = (dt.time(0, 0), dt.time(23, 59))
    st.session_state["demo_active"] = False


def render_kpi(label: str, value: str, sub: str = "", accent_color: str | None = None) -> None:
    val_style = f"color: {accent_color};" if accent_color else ""
    st.markdown(
        f"""
        <div class="kpi-card">
          <div class="kpi-label">{esc(label)}</div>
          <div class="kpi-val" style="{val_style}">{esc(value)}</div>
          <div class="kpi-sub">{esc(sub)}</div>
        </div>
        """,
        unsafe_allow_html=True,
    )


def navigate_to_segment(segment_id: int) -> None:
    st.session_state["selected_segment_id"] = int(segment_id)
    st.session_state["active_page"] = "Segment Investigator"


def apply_filters(data: ds.DashboardData) -> tuple[pd.DataFrame, pd.DataFrame, float, bool]:
    """Apply all sidebar filters and recompute alerts at the live threshold."""
    threshold = float(st.session_state["filter_threshold"])
    analyst_view = st.session_state["filter_view_mode"] == "Analyst view"

    if data.scores.empty:
        return pd.DataFrame(), pd.DataFrame(), threshold, analyst_view

    base_scored = ds.recompute_alerts(data.scores, threshold)
    df = base_scored.copy()

    # Split filter
    split_sel = st.session_state["filter_split"]
    if split_sel != "All":
        df = df[df["split"] == split_sel.lower()]

    # Sensor type filter
    sensor_type = st.session_state["filter_sensor_type"]
    if sensor_type != "All":
        df = df[df["sensor_type"] == sensor_type]

    # Channel multiselect
    sel_channels = st.session_state["filter_channels"]
    if sel_channels:
        df = df[df["channel"].isin(sel_channels)]
    else:
        df = df.iloc[0:0]

    # Segment ID search
    search_txt = str(st.session_state["filter_search"]).strip()
    if search_txt:
        df = df[df["segment_id"].astype(str).str.contains(search_txt, case=False, na=False)]

    # Date range overlap filter (segments overlapping [start_date, end_date] are kept)
    date_range = st.session_state["filter_date_range"]
    if (
        isinstance(date_range, (tuple, list))
        and len(date_range) == 2
        and "start_time" in df.columns
        and df["start_time"].notna().any()
    ):
        d0, d1 = date_range
        win_start = pd.Timestamp(dt.datetime.combine(d0, dt.time(0, 0, 0)), tz="UTC")
        win_end = pd.Timestamp(dt.datetime.combine(d1, dt.time(23, 59, 59)), tz="UTC")
        has_ts = df["start_time"].notna() & df["end_time"].notna()
        overlap = (df["end_time"] >= win_start) & (df["start_time"] <= win_end)
        df = df[(~has_ts) | overlap]

    # Time-of-day overlap filter
    tod_start, tod_end = st.session_state["filter_tod_range"]
    if (tod_start != dt.time(0, 0) or tod_end != dt.time(23, 59)) and not df.empty and "start_time" in df.columns:
        t0_sec = tod_start.hour * 3600 + tod_start.minute * 60
        t1_sec = tod_end.hour * 3600 + tod_end.minute * 60 + 59

        def _tod_overlaps(row: pd.Series) -> bool:
            if pd.isna(row.get("start_time")) or pd.isna(row.get("end_time")):
                return True
            s_ts: pd.Timestamp = row["start_time"]
            e_ts: pd.Timestamp = row["end_time"]
            if (e_ts - s_ts).total_seconds() >= 86400:
                return True
            s_sec = s_ts.hour * 3600 + s_ts.minute * 60 + s_ts.second
            e_sec = e_ts.hour * 3600 + e_ts.minute * 60 + e_ts.second
            if s_sec <= e_sec:
                return (e_sec >= t0_sec) and (s_sec <= t1_sec)
            # Segment wraps midnight UTC
            return (s_sec <= t1_sec) or (e_sec >= t0_sec)

        df = df[df.apply(_tod_overlaps, axis=1)]

    # Outcome tag pre-filter (Analyst view nice-to-have)
    if analyst_view and "outcome_tag" in df.columns:
        allowed_tags = st.session_state.get("filter_outcome_tags", ["TP", "FP", "FN", "TN"])
        if allowed_tags:
            df = df[df["outcome_tag"].isin(allowed_tags)]
        else:
            df = df.iloc[0:0]

    # Attach triage status
    triage_map = st.session_state.get("triage", {})
    df["triage_status"] = df["segment_id"].map(lambda sid: triage_map.get(int(sid), "Unreviewed"))

    return df, base_scored, threshold, analyst_view


# ---------------------------------------------------------------------------
# Sidebar
# ---------------------------------------------------------------------------
def _channels_for_type(all_channels: list[str], sensor_type: str) -> list[str]:
    return [
        ch for ch in all_channels
        if sensor_type == "All"
        or (sensor_type == "Magnetometer" and ch in {"CADC0872", "CADC0873", "CADC0874"})
        or (sensor_type == "Photodiode" and ch not in {"CADC0872", "CADC0873", "CADC0874"})
    ]


def _on_sensor_type_change(all_channels: list[str]) -> None:
    st.session_state["filter_channels"] = _channels_for_type(
        all_channels, st.session_state["filter_sensor_type"]
    )


def render_sidebar(data: ds.DashboardData) -> tuple[pd.DataFrame, pd.DataFrame, float, bool]:
    with st.sidebar:
        st.markdown("### 🛰️ Mission Control")

        # Guided Demo launcher
        if st.button("Guided demo", use_container_width=True, type="primary"):
            st.session_state["demo_active"] = True
            st.session_state["demo_step"] = 0
            cases = ds.pick_guided_demo_cases(data, ds.recompute_alerts(data.scores, float(st.session_state["filter_threshold"])))
            if cases:
                first = cases[0]
                st.session_state["selected_segment_id"] = first["segment_id"]
                if first.get("force_analyst"):
                    st.session_state["pending_view_mode"] = "Analyst view"
                st.session_state["active_page"] = "Segment Investigator"
            st.rerun()

        # Page navigation
        st.markdown("---")
        page = st.radio(
            "Navigation",
            PAGES,
            index=PAGES.index(st.session_state["active_page"]) if st.session_state["active_page"] in PAGES else 0,
            key="nav_radio",
        )
        if page != st.session_state["active_page"]:
            st.session_state["active_page"] = page
            st.rerun()

        st.markdown("---")
        st.markdown("#### Global Filters")

        # View mode
        st.radio(
            "View mode",
            ["Operator view", "Analyst view"],
            key="filter_view_mode",
            help="Operator view hides ground-truth labels and TP/FP/FN tags, matching live operations.",
        )

        # Threshold slider
        st.slider(
            "Alert threshold (0–100)",
            min_value=0.0,
            max_value=100.0,
            step=0.5,
            key="filter_threshold",
            help=f"Default loaded from {data.threshold_source}. Moving this recomputes all alerts live.",
        )

        # Split selector
        st.selectbox(
            "Split",
            ["Test", "Train", "All"],
            key="filter_split",
            help="Note: exported scores.csv covers the Test split; Train/All show available scored rows.",
        )

        # Sensor type → filtered channel multiselect
        all_channels = sorted(data.scores["channel"].unique().tolist()) if not data.scores.empty else []
        sensor_type = st.selectbox(
            "Sensor type",
            ["All", "Magnetometer", "Photodiode"],
            key="filter_sensor_type",
            on_change=_on_sensor_type_change,
            args=(all_channels,),
        )
        type_channels = _channels_for_type(all_channels, sensor_type)
        st.multiselect(
            "Channels",
            options=type_channels,
            format_func=channel_label,
            key="filter_channels",
        )

        # Segment ID search
        st.text_input(
            "Search segment ID",
            placeholder="e.g. 235 or 18",
            key="filter_search",
        )

        # Date range & time-of-day
        d_min, d_max = _default_date_range(data)
        st.date_input(
            "Date range (UTC)",
            min_value=d_min,
            max_value=d_max,
            key="filter_date_range",
        )
        st.slider(
            "Time of day (UTC)",
            min_value=dt.time(0, 0),
            max_value=dt.time(23, 59),
            step=dt.timedelta(minutes=15),
            format="HH:mm",
            key="filter_tod_range",
        )

        # Pre-filter by outcome_tag in Analyst view (nice-to-have)
        if st.session_state["filter_view_mode"] == "Analyst view":
            st.multiselect(
                "Outcome tag filter",
                options=["TP", "FP", "FN", "TN"],
                key="filter_outcome_tags",
            )

        # Compute filtered view so counter is live
        filtered_df, base_scored, threshold, analyst_view = apply_filters(data)
        total_n = len(data.scores)
        st.markdown(
            f'<div class="match-counter">{len(filtered_df):,} of {total_n:,} segments match</div>',
            unsafe_allow_html=True,
        )

        c1, c2 = st.columns(2)
        with c1:
            st.button(
                "Reset filters",
                use_container_width=True,
                on_click=reset_all_filters,
                args=(data,),
            )
        with c2:
            if not filtered_df.empty:
                export_cols = [
                    c for c in [
                        "segment_id", "channel", "channel_label", "split", "start_time", "end_time",
                        "anomaly_score_0_100", "alert_flag", "triage_status", "driver_model_name",
                        "top_features", "alert_text",
                    ] if c in filtered_df.columns
                ]
                if analyst_view:
                    export_cols += [c for c in ("label", "outcome_tag") if c in filtered_df.columns]
                csv_bytes = filtered_df[export_cols].to_csv(index=False).encode("utf-8")
                st.download_button(
                    "Export CSV",
                    data=csv_bytes,
                    file_name="filtered_telemetry_segments.csv",
                    mime="text/csv",
                    use_container_width=True,
                )

    return filtered_df, base_scored, threshold, analyst_view


# ---------------------------------------------------------------------------
# Guided Demo Banner
# ---------------------------------------------------------------------------
def render_demo_banner(data: ds.DashboardData, base_scored: pd.DataFrame) -> None:
    if not st.session_state.get("demo_active", False):
        return
    cases = ds.pick_guided_demo_cases(data, base_scored)
    if not cases:
        st.session_state["demo_active"] = False
        return
    step = int(np.clip(st.session_state.get("demo_step", 0), 0, len(cases) - 1))
    case = cases[step]

    st.markdown(
        f"""
        <div class="demo-banner">
          <div style="font-size:0.74rem; text-transform:uppercase; letter-spacing:0.06em; color:{PALETTE['nominal_blue']}; font-weight:700;">
            Guided Demo &middot; Step {step + 1} of {len(cases)}
          </div>
          <div style="font-size:1.05rem; font-weight:700; margin:2px 0;">{esc(case['title'])} — Segment {case['segment_id']}</div>
          <div style="font-size:0.9rem; color:{PALETTE['text']};">{esc(case['caption'])}</div>
        </div>
        """,
        unsafe_allow_html=True,
    )
    b1, b2, b3, b4 = st.columns([1, 1, 1.4, 3])
    with b1:
        if st.button("← Previous case", disabled=(step == 0), use_container_width=True):
            new_step = step - 1
            st.session_state["demo_step"] = new_step
            nxt = cases[new_step]
            st.session_state["selected_segment_id"] = nxt["segment_id"]
            if nxt.get("force_analyst"):
                st.session_state["pending_view_mode"] = "Analyst view"
            st.session_state["active_page"] = "Segment Investigator"
            st.rerun()
    with b2:
        if st.button("Next case →", disabled=(step >= len(cases) - 1), use_container_width=True):
            new_step = step + 1
            st.session_state["demo_step"] = new_step
            nxt = cases[new_step]
            st.session_state["selected_segment_id"] = nxt["segment_id"]
            if nxt.get("force_analyst"):
                st.session_state["pending_view_mode"] = "Analyst view"
            st.session_state["active_page"] = "Segment Investigator"
            st.rerun()
    with b3:
        if st.button("Open this segment", use_container_width=True):
            st.session_state["selected_segment_id"] = case["segment_id"]
            if case.get("force_analyst"):
                st.session_state["pending_view_mode"] = "Analyst view"
            st.session_state["active_page"] = "Segment Investigator"
            st.rerun()
    with b4:
        if st.button("Exit demo", use_container_width=False):
            st.session_state["demo_active"] = False
            st.rerun()


# ---------------------------------------------------------------------------
# Header & Schema Check
# ---------------------------------------------------------------------------
def render_header(filtered_df: pd.DataFrame, data: ds.DashboardData, threshold: float) -> None:
    n_alerts = int(filtered_df["alert_flag"].sum()) if (not filtered_df.empty and "alert_flag" in filtered_df.columns) else 0
    if n_alerts > 0:
        pill_html = (
            f'<span class="mc-pill mc-pill-alert">'
            f'<span class="mc-pill-dot" style="background:{PALETTE["alert"]};"></span>'
            f'{n_alerts} active alert{"s" if n_alerts != 1 else ""}</span>'
        )
    else:
        pill_html = (
            f'<span class="mc-pill mc-pill-ok">'
            f'<span class="mc-pill-dot" style="background:{PALETTE["nominal"]};"></span>'
            f'All nominal</span>'
        )

    st.markdown(
        f"""
        <div class="mc-header">
          <div>
            <h1 class="mc-title">Spacecraft Anomaly Intelligence: Satellite Telemetry Monitoring Console</h1>
            <p class="mc-subtitle">
              Real-time triage, explainable localization, and model transparency for ESA OPS-SAT-AD telemetry &middot; Threshold {threshold:.1f}/100
            </p>
          </div>
          {pill_html}
        </div>
        """,
        unsafe_allow_html=True,
    )

    if data.schema.warnings or data.schema.notes:
        n_warn = len(data.schema.warnings)
        label = f"Schema check: {n_warn} missing/adapted item(s) — click for details" if n_warn else "Schema check: all checks passed"
        with st.expander(label, expanded=False):
            for w in data.schema.warnings:
                st.warning(w)
            for n in data.schema.notes:
                st.info(n)

    if st.session_state["filter_split"] in ("Train", "All") and not data.scores.empty:
        train_n = int((data.features["train"] == 1).sum()) if ("train" in data.features.columns) else 0
        if (data.scores["split"] == "train").sum() == 0:
            st.info(
                f"`scores.csv` contains scored outputs for the Test split ({len(data.scores)} segments) only. "
                f"Train segments ({train_n:,}) are used as nominal reference baselines in `features.parquet` and `cleaned_segments.parquet`."
            )


# ---------------------------------------------------------------------------
# PAGE 1: OVERVIEW
# ---------------------------------------------------------------------------
def page_overview(filtered_df: pd.DataFrame, data: ds.DashboardData, threshold: float, analyst_view: bool) -> None:
    with st.expander("How to read this dashboard", expanded=False):
        st.markdown(
            "- **KPI Cards** summarize the currently filtered slice. Move the sidebar **Alert threshold** slider to watch counts, alert rates, and metrics update live.\n"
            "- **Alert Timeline** plots every segment by UTC start time and 0–100 anomaly score. Diamonds above the red dashed line are active alerts; **click any point** to open it in the Segment Investigator.\n"
            "- **Alert Queue** lists alerts sorted highest-score first. Select a row to inspect raw telemetry, error localization, and feature attribution.\n"
            "- **Operator view** hides ground-truth labels and TP/FP/FN tags to mirror real flight operations. Switch to **Analyst view** to evaluate precision, recall, F1, and false alarms."
        )

    if filtered_df.empty:
        st.info("No segments match the current filters. Try widening the date range, clearing the search box, or clicking **Reset filters**.")
        return

    # KPI row 1
    n_seg = len(filtered_df)
    n_alerts = int(filtered_df["alert_flag"].sum())
    alert_rate = 100.0 * n_alerts / n_seg if n_seg else 0.0
    max_score = float(filtered_df["anomaly_score_0_100"].max())
    if n_alerts > 0:
        ch_counts = filtered_df[filtered_df["alert_flag"] == 1]["channel_label"].value_counts()
        most_ch = ch_counts.index[0]
        most_ch_sub = f"{int(ch_counts.iloc[0])} active alerts"
    else:
        ch_counts = filtered_df.groupby("channel_label")["anomaly_score_0_100"].mean().sort_values(ascending=False)
        most_ch = ch_counts.index[0]
        most_ch_sub = f"highest mean score ({ch_counts.iloc[0]:.1f})"

    k1, k2, k3, k4, k5 = st.columns(5)
    with k1:
        render_kpi("Segments in View", f"{n_seg:,}", f"Split: {st.session_state['filter_split']}")
    with k2:
        render_kpi(
            "Active Alerts",
            f"{n_alerts:,}",
            f"Threshold ≥ {threshold:.1f}",
            accent_color=PALETTE["alert"] if n_alerts > 0 else PALETTE["nominal"],
        )
    with k3:
        render_kpi("Alert Rate", f"{alert_rate:.1f}%", f"{n_alerts} / {n_seg} segments")
    with k4:
        render_kpi(
            "Highest Score",
            f"{max_score:.1f}",
            "out of 100",
            accent_color=PALETTE["alert"] if max_score >= threshold else PALETTE["nominal_blue"],
        )
    with k5:
        render_kpi("Most-Affected Channel", most_ch.split(" (")[1].rstrip(")") if " (" in most_ch else most_ch, f"{most_ch.split(' (')[0]} · {most_ch_sub}")

    # Analyst-only KPI row 2
    if analyst_view and "label" in filtered_df.columns:
        m = ds.compute_binary_metrics(filtered_df["label"].to_numpy(), filtered_df["alert_flag"].to_numpy())
        st.markdown("<div style='height:8px;'></div>", unsafe_allow_html=True)
        a1, a2, a3, a4 = st.columns(4)
        with a1:
            render_kpi("Precision", f"{m['precision']:.3f}", f"{m['tp']} TP / {m['tp'] + m['fp']} flagged")
        with a2:
            render_kpi("Recall", f"{m['recall']:.3f}", f"{m['tp']} TP / {m['tp'] + m['fn']} labeled anomalies")
        with a3:
            render_kpi("F1 Score", f"{m['f1']:.3f}", f"Accuracy: {m['accuracy']:.3f}")
        with a4:
            render_kpi(
                "False Alarms",
                f"{m['false_alarms']:,}",
                f"{m['fn']} missed (FN)",
                accent_color=PALETTE["amber"] if m["false_alarms"] > 0 else PALETTE["nominal"],
            )

    st.markdown("<div style='height:12px;'></div>", unsafe_allow_html=True)

    # Alert timeline (interactive click-to-investigate with fallback selectbox)
    timeline_fig = charts.build_alert_timeline(filtered_df, threshold, analyst_view=analyst_view)
    try:
        sel_event = st.plotly_chart(
            timeline_fig,
            use_container_width=True,
            key="overview_timeline",
            on_select="rerun",
            selection_mode="points",
        )
        points = getattr(getattr(sel_event, "selection", None), "points", None) or []
        if points:
            cd = points[0].get("customdata")
            if cd and len(cd) >= 1:
                clicked_sid = int(cd[0])
                if st.session_state.get("last_timeline_click") != clicked_sid:
                    st.session_state["last_timeline_click"] = clicked_sid
                    navigate_to_segment(clicked_sid)
                    st.rerun()
    except TypeError:
        st.plotly_chart(timeline_fig, use_container_width=True, key="overview_timeline_fb")

    # Quick selectbox fallback for keyboard/touch users
    ordered_ids = filtered_df.sort_values("anomaly_score_0_100", ascending=False)["segment_id"].astype(int).tolist()
    fb1, fb2 = st.columns([3, 1])
    with fb1:
        quick_pick = st.selectbox(
            "Jump directly to a segment in Investigator",
            options=ordered_ids,
            format_func=lambda sid: f"Segment {sid} — {filtered_df.loc[filtered_df['segment_id'] == sid, 'channel_label'].iloc[0]} (score {filtered_df.loc[filtered_df['segment_id'] == sid, 'anomaly_score_0_100'].iloc[0]:.1f})",
            key="overview_quick_pick",
        )
    with fb2:
        st.markdown("<div style='height:28px;'></div>", unsafe_allow_html=True)
        if st.button("Open in Investigator", use_container_width=True):
            navigate_to_segment(int(quick_pick))
            st.rerun()

    # Alert Queue Table
    st.markdown("### Alert Queue")
    queue_scope = st.radio(
        "Show in queue",
        ["Active alerts only", "All segments in view"],
        horizontal=True,
        key="queue_scope",
    )
    q_df = filtered_df[filtered_df["alert_flag"] == 1] if queue_scope == "Active alerts only" else filtered_df
    q_df = q_df.sort_values("anomaly_score_0_100", ascending=False).copy()

    if q_df.empty:
        st.success(f"All nominal — zero active alerts at threshold {threshold:.1f}/100.")
    else:
        q_df["time_utc"] = q_df["start_time"].apply(format_utc)
        q_df["top3"] = q_df["top_features_list"].apply(lambda lst: ", ".join(lst[:3]) if lst else "—")
        display_cols = ["segment_id", "channel_label", "time_utc", "anomaly_score_0_100", "triage_status", "top3", "alert_text"]
        if analyst_view and "outcome_tag" in q_df.columns:
            display_cols.insert(5, "outcome_tag")

        col_cfg = {
            "segment_id": st.column_config.NumberColumn("Segment", format="%d", width="small"),
            "channel_label": st.column_config.TextColumn("Channel", width="medium"),
            "time_utc": st.column_config.TextColumn("Start Time (UTC)", width="medium"),
            "anomaly_score_0_100": st.column_config.ProgressColumn(
                "Score", min_value=0, max_value=100, format="%.1f", width="small"
            ),
            "outcome_tag": st.column_config.TextColumn("Outcome", width="small"),
            "triage_status": st.column_config.TextColumn("Triage", width="small"),
            "top3": st.column_config.TextColumn("Top-3 Features", width="medium"),
            "alert_text": st.column_config.TextColumn("Alert Summary", width="large"),
        }

        try:
            tbl_event = st.dataframe(
                q_df[display_cols],
                column_config=col_cfg,
                use_container_width=True,
                hide_index=True,
                height=340,
                on_select="rerun",
                selection_mode="single-row",
                key="alert_queue_table",
            )
            sel_rows = getattr(getattr(tbl_event, "selection", None), "rows", None) or []
            if sel_rows:
                row_idx = sel_rows[0]
                picked_sid = int(q_df.iloc[row_idx]["segment_id"])
                if st.button(f"Investigate selected segment {picked_sid} →", type="primary"):
                    navigate_to_segment(picked_sid)
                    st.rerun()
        except TypeError:
            st.dataframe(
                q_df[display_cols],
                column_config=col_cfg,
                use_container_width=True,
                hide_index=True,
                height=340,
            )

        # CSV download for filtered alerts
        dl_cols = [c for c in display_cols if c in q_df.columns]
        st.download_button(
            f"Download alert queue CSV ({len(q_df)} rows)",
            data=q_df[dl_cols].to_csv(index=False).encode("utf-8"),
            file_name="ops_sat_alert_queue.csv",
            mime="text/csv",
        )

    # Bottom row: channel bar + hour-of-day heatmap
    st.markdown("<div style='height:8px;'></div>", unsafe_allow_html=True)
    c1, c2 = st.columns(2)
    with c1:
        st.plotly_chart(charts.build_channel_alert_bar(filtered_df), use_container_width=True)
    with c2:
        st.plotly_chart(charts.build_channel_hour_heatmap(filtered_df), use_container_width=True)


# ---------------------------------------------------------------------------
# PAGE 2: SEGMENT INVESTIGATOR
# ---------------------------------------------------------------------------
def page_investigator(filtered_df: pd.DataFrame, base_scored: pd.DataFrame, data: ds.DashboardData, threshold: float, analyst_view: bool) -> None:
    with st.expander("How to read this dashboard", expanded=False):
        st.markdown(
            "- **Top telemetry plot** shows raw sensor values (`value (raw units)`), and the **bottom plot** shows the synced normalized prediction error with the error-band threshold.\n"
            "- Red vertical bands mark contiguous **in_alert_band** runs where localized prediction error exceeds threshold. If a segment is flagged with no error runs, it is highlighted as a **PCA whole-segment profile** anomaly.\n"
            "- **Top Contributing Features** break down the exact share of reconstruction residual per feature alongside its multiplier relative to the nominal-train median (`↑` higher, `↓` lower).\n"
            "- **Normal vs Abnormal Comparison** overlays the segment against the nominal-train 10–90% envelope on a normalized 0–1 time axis (display only), with a toggle to compare side-by-side against the nearest nominal segment."
        )

    if base_scored.empty:
        st.warning("No scored segments available to inspect.")
        return

    # Queue for Previous / Next Alert stepping (prefers filtered alerts, falls back to filtered segments)
    queue_df = filtered_df[filtered_df["alert_flag"] == 1].sort_values("anomaly_score_0_100", ascending=False)
    if queue_df.empty:
        queue_df = filtered_df.sort_values("anomaly_score_0_100", ascending=False)
    if queue_df.empty:
        queue_df = base_scored.sort_values("anomaly_score_0_100", ascending=False)
    queue_ids = queue_df["segment_id"].astype(int).tolist()

    # Keep selected segment valid
    sel_id = st.session_state.get("selected_segment_id")
    if sel_id is None or int(sel_id) not in set(base_scored["segment_id"].astype(int).tolist()):
        sel_id = queue_ids[0]
        st.session_state["selected_segment_id"] = sel_id
    sel_id = int(sel_id)

    # Top controls: Previous / Segment dropdown / Next
    all_sorted_ids = base_scored.sort_values("anomaly_score_0_100", ascending=False)["segment_id"].astype(int).tolist()
    q_pos = queue_ids.index(sel_id) if sel_id in queue_ids else -1

    nav1, nav2, nav3 = st.columns([1.1, 3.2, 1.1])
    with nav1:
        if st.button("← Previous alert", use_container_width=True, disabled=(q_pos <= 0 and q_pos != -1)):
            target = queue_ids[q_pos - 1] if q_pos > 0 else queue_ids[0]
            st.session_state["selected_segment_id"] = target
            st.rerun()
    with nav2:
        picked = st.selectbox(
            "Inspect segment",
            options=all_sorted_ids,
            index=all_sorted_ids.index(sel_id),
            format_func=lambda sid: (
                f"Segment {sid} — {base_scored.loc[base_scored['segment_id'] == sid, 'channel_label'].iloc[0]} "
                f"· Score {base_scored.loc[base_scored['segment_id'] == sid, 'anomaly_score_0_100'].iloc[0]:.1f}"
            ),
            label_visibility="collapsed",
        )
        if int(picked) != sel_id:
            st.session_state["selected_segment_id"] = int(picked)
            st.rerun()
    with nav3:
        if st.button("Next alert →", use_container_width=True, disabled=(q_pos >= len(queue_ids) - 1)):
            target = queue_ids[q_pos + 1] if q_pos >= 0 else queue_ids[0]
            st.session_state["selected_segment_id"] = target
            st.rerun()

    seg_row = base_scored[base_scored["segment_id"] == sel_id].iloc[0]
    channel = str(seg_row["channel"])
    score = float(seg_row["anomaly_score_0_100"])
    is_flagged = int(seg_row["alert_flag"]) == 1
    status_lbl, status_color = status_from_score(score, threshold)
    start_utc = format_utc(seg_row.get("start_time"))
    end_utc = format_utc(seg_row.get("end_time"))
    duration_s = float(seg_row["duration_s"]) if pd.notna(seg_row.get("duration_s")) else None
    n_samples = int(seg_row["n_samples"]) if pd.notna(seg_row.get("n_samples")) else None
    triage_cur = st.session_state["triage"].get(sel_id, "Unreviewed")

    # Header card with score gauge
    h_left, h_right = st.columns([2.3, 1.0])
    with h_left:
        outcome_badge = ""
        if analyst_view and "outcome_tag" in seg_row.index:
            ot = str(seg_row["outcome_tag"])
            ot_clr = PALETTE["nominal"] if ot == "TP" else (PALETTE["amber"] if ot == "FP" else (PALETTE["alert"] if ot == "FN" else PALETTE["context"]))
            outcome_badge = f' <span class="mc-badge" style="background:{ot_clr}26; border:1px solid {ot_clr}; color:{ot_clr};">{esc(ot)}</span>'
        dur_txt = f"{duration_s:.0f} s" if duration_s is not None else "N/A"
        samp_txt = f"{n_samples:,}" if n_samples is not None else "N/A"
        st.markdown(
            f"""
            <div class="mc-card">
              <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
                <span style="font-size:1.35rem; font-weight:700;">Segment {sel_id}</span>
                <span class="mc-badge" style="background:{status_color}26; border:1px solid {status_color}; color:{status_color};">{status_lbl}</span>
                {outcome_badge}
                <span class="mc-badge" style="background:{PALETTE['surface_alt']}; border:1px solid {PALETTE['border']}; color:{PALETTE['text']};">Triage: {esc(triage_cur)}</span>
              </div>
              <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap:10px; font-size:0.86rem;">
                <div><span style="color:{PALETTE['muted']}; display:block; font-size:0.72rem; text-transform:uppercase;">Channel &amp; Sensor</span><strong>{esc(channel_label(channel))}</strong></div>
                <div><span style="color:{PALETTE['muted']}; display:block; font-size:0.72rem; text-transform:uppercase;">Time Window (UTC)</span><strong>{esc(start_utc)}</strong><br><span style="color:{PALETTE['muted']}; font-size:0.78rem;">to {esc(end_utc)}</span></div>
                <div><span style="color:{PALETTE['muted']}; display:block; font-size:0.72rem; text-transform:uppercase;">Duration / Samples</span><strong>{esc(dur_txt)} / {esc(samp_txt)}</strong></div>
                <div><span style="color:{PALETTE['muted']}; display:block; font-size:0.72rem; text-transform:uppercase;">Primary Driver</span><strong>{esc(seg_row.get('driver_model_name', 'N/A'))}</strong></div>
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )

        # Triage buttons + HTML incident report button
        t1, t2, t3, t4 = st.columns([1, 1.15, 1, 1.45])
        with t1:
            if st.button("Acknowledge", use_container_width=True, key=f"ack_{sel_id}"):
                st.session_state["triage"][sel_id] = "Acknowledged"
                st.rerun()
        with t2:
            if st.button("Mark false alarm", use_container_width=True, key=f"fp_{sel_id}"):
                st.session_state["triage"][sel_id] = "False alarm"
                st.rerun()
        with t3:
            if st.button("Escalate", use_container_width=True, key=f"esc_{sel_id}"):
                st.session_state["triage"][sel_id] = "Escalated"
                st.rerun()
        with t4:
            report_placeholder = st.empty()

    with h_right:
        st.plotly_chart(charts.build_score_gauge(score, threshold), use_container_width=True)

    # Localizer selector & error axis toggle
    ctrl1, ctrl2 = st.columns([2, 2])
    with ctrl1:
        if data.available_error_models:
            default_idx = (
                data.available_error_models.index(data.default_error_model)
                if data.default_error_model in data.available_error_models
                else 0
            )
            err_model = st.selectbox(
                "Error localizer model",
                options=data.available_error_models,
                index=default_idx,
                format_func=model_display_name,
                key="investigator_err_model",
            )
        else:
            err_model = None
    with ctrl2:
        clip_err = st.checkbox(
            "Cap error y-axis at 99th pct (hover always shows exact value)",
            value=True,
            key="investigator_clip_err",
        )

    # Synced stacked telemetry + normalized error plot
    ts_df = ds.get_segment_timeseries(data, sel_id, error_model=err_model)
    has_band_runs = bool("in_alert_band" in ts_df.columns and ts_df["in_alert_band"].fillna(False).any())
    is_ramp_flagged = is_flagged and (not has_band_runs)

    stacked_fig = charts.build_synced_telemetry_error_plot(
        ts_df=ts_df,
        channel=channel,
        error_threshold=data.error_band_threshold,
        error_model_label=model_display_name(err_model) if err_model else "Unavailable",
        clip_error_p99=clip_err,
        is_ramp_flagged=is_ramp_flagged,
    )
    if is_ramp_flagged:
        st.warning("Flagged by PCA profile (whole-segment shape) — no localized error band runs exceeded threshold.")
    st.plotly_chart(stacked_fig, use_container_width=True)

    # Explainability panel + Plain-English alert text
    contributors, contrib_method = ds.get_top_feature_contributors(data, sel_id, top_k=5)
    exp_left, exp_right = st.columns([1.45, 1.0])
    with exp_left:
        st.plotly_chart(charts.build_contributor_bar(contributors, contrib_method), use_container_width=True)
    with exp_right:
        st.markdown("#### Plain-English Alert Summary")
        border_clr = status_color
        st.markdown(
            f'<div class="mc-alert-box" style="border-left-color:{border_clr};">{esc(seg_row.get("alert_text", "No alert text available."))}</div>',
            unsafe_allow_html=True,
        )
        if contributors:
            st.markdown("<div style='height:8px;'></div>", unsafe_allow_html=True)
            mini_rows = []
            for c in contributors:
                ratio = c["ratio_vs_median"]
                ratio_txt = f"{ratio:.2f}× {'↑' if ratio >= 1 else '↓'}" if (ratio is not None and math.isfinite(ratio)) else "N/A"
                mini_rows.append(
                    {
                        "Feature": c["feature"],
                        "Share": f"{c['pct_residual']:.1f}%",
                        "Segment": format_sci(c["value"]),
                        "Nom. Median": format_sci(c["nominal_median"]),
                        "vs Median": ratio_txt,
                    }
                )
            st.dataframe(pd.DataFrame(mini_rows), use_container_width=True, hide_index=True)

    # Normal vs Abnormal comparison
    st.markdown("#### Normal vs Abnormal Comparison")
    show_sbs = st.toggle("Show side-by-side with nearest nominal segment (same channel)", value=False, key="toggle_nearest_sbs")
    if data.cleaned_segments.empty:
        st.info("`cleaned_segments.parquet` is required for nominal envelope comparison.")
    else:
        grid, med, p10, p90, n_nom = ds.get_channel_nominal_envelope(data.cleaned_segments, channel)
        seg_vals = ts_df["value"].dropna().to_numpy(dtype=float) if "value" in ts_df.columns else np.array([])
        st.plotly_chart(
            charts.build_normal_vs_abnormal_overlay(
                grid=grid,
                seg_vals=seg_vals,
                env_med=med,
                env_p10=p10,
                env_p90=p90,
                channel=channel,
                segment_id=sel_id,
                n_nominal=n_nom,
                is_flagged=is_flagged,
            ),
            use_container_width=True,
        )
        if show_sbs:
            near_id, g_sbs, target_c, near_c = ds.find_nearest_nominal_segment(data.cleaned_segments, channel, sel_id)
            st.plotly_chart(
                charts.build_side_by_side_nearest(g_sbs, target_c, near_c, sel_id, near_id, is_flagged),
                use_container_width=True,
            )

    # Per-model scores table
    st.markdown("#### Per-Model Scores")
    model_rows: list[dict[str, Any]] = []
    driver_col = str(seg_row.get("driver_model", ""))
    for col in data.available_model_cols:
        raw_v = float(seg_row[col])
        pct = float((base_scored[col] <= raw_v).mean() * 100.0)
        role = "Primary driver (highest percentile)" if col == driver_col else (
            "Whole-segment profile" if col == "pca_score" else (
                "Sequence localizer" if col in ("cfc_score", "cfc_context_score", "lstm_score", "persistence_score") else "Ensemble member"
            )
        )
        model_rows.append(
            {
                "model": model_display_name(col),
                "raw_score": raw_v,
                "raw_formatted": format_sci(raw_v),
                "percentile": pct,
                "role": role,
            }
        )
    if "iforest_score" not in data.available_model_cols:
        st.caption("Note: `iforest_score` is not present in the exported `scores.csv`; showing all exported model columns.")
    if model_rows:
        st.dataframe(
            pd.DataFrame(model_rows)[["model", "raw_formatted", "percentile", "role"]].rename(
                columns={
                    "model": "Model",
                    "raw_formatted": "Raw Score",
                    "percentile": "Test Percentile",
                    "role": "Role",
                }
            ),
            column_config={"Test Percentile": st.column_config.ProgressColumn(min_value=0, max_value=100, format="%.1f%%")},
            use_container_width=True,
            hide_index=True,
        )

    # Populate self-contained HTML Incident Report download button
    fig_html = stacked_fig.to_html(include_plotlyjs=True, full_html=False)
    html_report = build_incident_report_html(
        segment_id=sel_id,
        channel=channel,
        score=score,
        threshold=threshold,
        status=status_lbl,
        start_utc=start_utc,
        end_utc=end_utc,
        alert_text=str(seg_row.get("alert_text", "")),
        driver_model=driver_col,
        contributors=contributors,
        model_scores=model_rows,
        fig_html=fig_html,
        triage_status=st.session_state["triage"].get(sel_id, "Unreviewed"),
        outcome_tag=str(seg_row["outcome_tag"]) if (analyst_view and "outcome_tag" in seg_row.index) else None,
    )
    report_placeholder.download_button(
        "Download incident report",
        data=html_report.encode("utf-8"),
        file_name=f"incident_report_segment_{sel_id}_{channel}.html",
        mime="text/html",
        use_container_width=True,
    )


# ---------------------------------------------------------------------------
# PAGE 3: CHANNEL HEALTH
# ---------------------------------------------------------------------------
def page_channel_health(filtered_df: pd.DataFrame, data: ds.DashboardData, threshold: float, analyst_view: bool) -> None:
    with st.expander("How to read this dashboard", expanded=False):
        st.markdown(
            "- **Per-channel cards** compare telemetry volume, alert rate, and mean score across magnetometer and photodiode sun-sensor channels. Analyst view adds per-channel AUC-PR and recall.\n"
            "- **Score distributions** contrast nominal versus flagged segments per channel so you can spot noisy sensors immediately.\n"
            "- **Feature Explorer** lets you inspect any pair of extracted features and view a Spearman correlation heatmap for the selected channel type."
        )

    if filtered_df.empty:
        st.info("No segments match the current filters.")
        return

    # Per-channel cards
    st.markdown("### Per-Channel Summary")
    ch_groups = sorted(filtered_df["channel"].unique().tolist())
    n_cols = 3
    for i in range(0, len(ch_groups), n_cols):
        cols = st.columns(n_cols)
        for j, ch in enumerate(ch_groups[i : i + n_cols]):
            sub = filtered_df[filtered_df["channel"] == ch]
            n_seg = len(sub)
            n_al = int(sub["alert_flag"].sum())
            rate = 100.0 * n_al / n_seg if n_seg else 0.0
            mean_sc = float(sub["anomaly_score_0_100"].mean())
            accent = PALETTE["alert"] if rate >= 15 else (PALETTE["amber"] if n_al > 0 else PALETTE["nominal"])
            extra_html = ""
            if analyst_view and "label" in sub.columns:
                y = sub["label"].to_numpy()
                if len(np.unique(y)) > 1:
                    ap = float(average_precision_score(y, sub["anomaly_score_0_100"].to_numpy()))
                    rec = float(recall_score(y, sub["alert_flag"].to_numpy(), zero_division=0))
                    extra_html = f'<div class="kpi-sub">AUC-PR: <strong>{ap:.3f}</strong> &middot; Recall: <strong>{rec:.3f}</strong></div>'
                else:
                    extra_html = f'<div class="kpi-sub">Single class in view (n={int(y.sum())} anomalous)</div>'
            with cols[j]:
                st.markdown(
                    f"""
                    <div class="kpi-card" style="border-top: 3px solid {accent}; margin-bottom:10px;">
                      <div class="kpi-label">{esc(channel_label(ch))}</div>
                      <div class="kpi-val" style="font-size:1.3rem;">{rate:.1f}% alert rate</div>
                      <div class="kpi-sub">{n_seg} segments &middot; {n_al} alerts &middot; Mean score {mean_sc:.1f}</div>
                      {extra_html}
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

    st.plotly_chart(charts.build_channel_score_distribution(filtered_df, threshold), use_container_width=True)

    # Feature Explorer
    st.markdown("### Feature Explorer")
    if data.features.empty:
        st.warning("`features.parquet` is missing — feature explorer hidden.")
        return

    feat_sub = data.features.merge(
        filtered_df[["segment_id", "alert_flag", "anomaly_score_0_100"]],
        on="segment_id",
        how="inner",
    )
    exclude_cols = {"segment_id", "label", "train", "mag_range_check_available", "mag_within_configured_limits", "alert_flag", "anomaly_score_0_100"}
    numeric_feats = [
        c for c in feat_sub.select_dtypes(include=[np.number]).columns
        if c not in exclude_cols and feat_sub[c].notna().sum() > 2
    ]
    if len(numeric_feats) < 2:
        st.info("Not enough numeric features in view for scatter/correlation plots.")
        return

    def_x = numeric_feats.index("fft_high_frequency_ratio") if "fft_high_frequency_ratio" in numeric_feats else 0
    def_y = numeric_feats.index("highpass_residual_std") if "highpass_residual_std" in numeric_feats else 1

    f1, f2 = st.columns(2)
    with f1:
        fx = st.selectbox("X-axis feature", options=numeric_feats, index=def_x, key="ch_feat_x")
    with f2:
        fy = st.selectbox("Y-axis feature", options=numeric_feats, index=def_y, key="ch_feat_y")

    sc_col, hm_col = st.columns([1.05, 1.15])
    with sc_col:
        st.plotly_chart(charts.build_feature_scatter(feat_sub, fx, fy), use_container_width=True)
    with hm_col:
        # Select top 12 informative/key features for readable heatmap
        preferred = [
            "fft_high_frequency_ratio", "highpass_residual_std", "lomb_spectral_entropy",
            "sample_entropy", "gap_count", "dt_std_s", "dxdt_std", "d2xdt2_std",
            "diff2_var", "jerk_std", "longest_flatline_duration_s", "overlap_B_magnitude_cv",
            "signal_std", "peak_count",
        ]
        hm_cols = [c for c in preferred if c in numeric_feats][:12]
        if len(hm_cols) < 4:
            hm_cols = numeric_feats[:12]
        stype = st.session_state["filter_sensor_type"]
        st.plotly_chart(
            charts.build_correlation_heatmap(
                feat_sub, hm_cols, f"Spearman Feature Correlation ({stype} channels)"
            ),
            use_container_width=True,
        )


# ---------------------------------------------------------------------------
# PAGE 4: INSIGHTS
# ---------------------------------------------------------------------------
def page_insights(filtered_df: pd.DataFrame, data: ds.DashboardData, analyst_view: bool) -> None:
    with st.expander("How to read this dashboard", expanded=False):
        st.markdown(
            "Every headline, ratio, and chart on this page is computed live from the filtered dataset — **zero hard-coded numbers**. "
            "Switch to **Analyst view** to unlock Insight (e): alert-queue precision at Top-10, Top-20, and Top-50."
        )

    cards = ins.generate_insights(data, filtered_df, analyst_view=analyst_view)
    if not cards:
        st.info("Not enough matching segments to compute statistical insights. Try broadening your filters.")
        return

    for idx, card in enumerate(cards, start=1):
        badge = " · Analyst View" if card.get("analyst_only") else ""
        st.markdown(
            f"""
            <div class="mc-card">
              <div style="font-size:0.74rem; text-transform:uppercase; letter-spacing:0.06em; color:{PALETTE['nominal_blue']}; font-weight:700;">
                Insight {idx} &middot; {esc(card['title'])}{badge}
              </div>
              <div style="font-size:1.08rem; font-weight:600; margin-top:4px; line-height:1.4;">
                {card['headline']}
              </div>
            </div>
            """,
            unsafe_allow_html=True,
        )
        st.plotly_chart(card["fig"], use_container_width=True, key=f"insight_fig_{card['id']}")
        st.markdown(
            f'<div class="sowhat"><strong>So what for operators:</strong> {card["so_what"]}</div>',
            unsafe_allow_html=True,
        )
        st.markdown("<div style='height:14px;'></div>", unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# PAGE 5: MODEL EVALUATION & TRANSPARENCY
# ---------------------------------------------------------------------------
def page_evaluation(data: ds.DashboardData, threshold: float) -> None:
    with st.expander("How to read this dashboard", expanded=False):
        st.markdown(
            "- **Model Comparison** benchmarks every exported model against the **chance baseline** and the **all-nominal accuracy baseline** on the held-out test split.\n"
            "- **PR Curves** are preferred over ROC curves on imbalanced telemetry because they focus directly on alert precision versus recall.\n"
            "- Move the sidebar **Alert threshold** slider to inspect the live confusion matrix and precision/recall trade-off."
        )

    if data.scores.empty or "label" not in data.scores.columns:
        st.warning("Evaluation requires `scores.csv` with a `label` column.")
        return

    test_df = data.scores[data.scores["split"] == "test"] if "split" in data.scores.columns else data.scores
    n_test = len(test_df)
    y_test = test_df["label"].to_numpy().astype(int)
    prevalence = float(y_test.mean()) if n_test else 0.0

    # Headline AUC-PR with Bootstrap CI
    headline_col = data.headline_model_col
    point_ap = float(average_precision_score(y_test, test_df[headline_col].to_numpy())) if len(np.unique(y_test)) > 1 else 0.0
    ci_source = "bootstrap computed live from scores.csv"
    ci_lo, ci_hi = point_ap, point_ap
    if data.metrics:
        if isinstance(data.metrics.get("headline_auc_pr"), (int, float)):
            point_ap = float(data.metrics["headline_auc_pr"])
        ci = data.metrics.get("bootstrap_ci_95") or data.metrics.get("auc_pr_ci_95")
        if isinstance(ci, (list, tuple)) and len(ci) == 2:
            ci_lo, ci_hi = float(ci[0]), float(ci[1])
            ci_source = "metrics.json"
    elif len(np.unique(y_test)) > 1:
        point_ap, ci_lo, ci_hi = ds.compute_bootstrap_auc_pr_ci(
            tuple(y_test.tolist()),
            tuple(test_df[headline_col].astype(float).tolist()),
            n_boot=400,
            seed=42,
        )

    # Best standalone model callout
    best_col = headline_col
    best_ap = point_ap
    for col in data.available_model_cols:
        if len(np.unique(y_test)) > 1:
            ap = float(average_precision_score(y_test, test_df[col].to_numpy()))
            if ap > best_ap:
                best_ap = ap
                best_col = col

    c1, c2, c3, c4 = st.columns(4)
    with c1:
        render_kpi(
            f"Headline AUC-PR ({model_display_name(headline_col)})",
            f"{point_ap:.3f}",
            f"95% CI: [{ci_lo:.3f}, {ci_hi:.3f}] ({ci_source})",
            accent_color=PALETTE["nominal_blue"],
        )
    with c2:
        render_kpi(
            f"Best Single Model ({model_display_name(best_col)})",
            f"{best_ap:.3f}",
            "AUC-PR on test split",
            accent_color=PALETTE["nominal"],
        )
    with c3:
        render_kpi("Chance Baseline", f"{prevalence:.3f}", f"{int(y_test.sum())} / {n_test} labeled anomalous")
    with c4:
        render_kpi("All-Nominal Accuracy", f"{1.0 - prevalence:.3f}", "Trivial always-nominal classifier")

    # Model comparison table
    st.markdown("### Model Comparison Table")
    comp_df, comp_src = ds.compute_model_comparison_table(data, threshold)
    if not comp_df.empty:
        st.caption(f"Source: {comp_src}")
        fmt_df = comp_df.copy()
        for col in ("AUC-PR", "ROC-AUC", "Accuracy", "Precision", "Recall", "F1"):
            if col in fmt_df.columns:
                fmt_df[col] = fmt_df[col].map(lambda v: f"{float(v):.3f}" if pd.notna(v) else "—")
        st.dataframe(fmt_df, use_container_width=True, hide_index=True)

    # PR Curves + Live Confusion Matrix
    st.markdown("<div style='height:8px;'></div>", unsafe_allow_html=True)
    pr_col, cm_col = st.columns([1.35, 1.0])
    with pr_col:
        model_cols_tuple = tuple(
            list(data.available_model_cols) + (["anomaly_score_0_100"] if "anomaly_score_0_100" in data.scores.columns else [])
        )
        pr_input_cols = [c for c in ("split", "label") if c in data.scores.columns] + list(model_cols_tuple)
        curves = ds.compute_pr_curves_data(data.scores[pr_input_cols], model_cols_tuple)
        st.plotly_chart(charts.build_pr_curves(curves, prevalence), use_container_width=True)
    with cm_col:
        y_pred_live = (test_df["anomaly_score_0_100"].to_numpy() >= threshold).astype(int)
        bm = ds.compute_binary_metrics(y_test, y_pred_live)
        st.plotly_chart(charts.build_confusion_matrix_heatmap(bm["cm"]), use_container_width=True)
        st.markdown(
            f"**At threshold {threshold:.1f}:** Precision `{bm['precision']:.3f}` · "
            f"Recall `{bm['recall']:.3f}` · F1 `{bm['f1']:.3f}` · "
            f"False alarms `{bm['false_alarms']}`"
        )

    # Ablation chart (only if ablation_table.csv exists)
    if data.ablation_table is not None and not data.ablation_table.empty:
        st.markdown("### Ablation Study")
        st.plotly_chart(charts.build_ablation_chart(data.ablation_table), use_container_width=True)
    else:
        st.info("Ablation bar chart hidden because `ablation_table.csv` was not found in `./outputs`.")

    # Model Decisions cards (derived dynamically from real scores!)
    st.markdown("### Model Decisions")
    decision_rows = []
    for col in data.available_model_cols:
        ap = float(average_precision_score(y_test, test_df[col].to_numpy())) if len(np.unique(y_test)) > 1 else 0.0
        if col == "pca_score":
            status, clr, note = "Kept (Primary Detector)", PALETTE["nominal"], "Strongest segment-level ranking and exact feature residual attribution."
        elif col in ("cfc_score", "cfc_context_score", "lstm_score") and ap > prevalence + 0.05:
            status, clr, note = "Localizer-only", PALETTE["nominal_blue"], "Provides per-timestep error bands for spike localization; raw errors can explode on tiny-scale flatlines."
        elif col == "persistence_score":
            status, clr, note = "Baseline / Dropped", PALETTE["context"], "Naive last-value predictor used as a sanity benchmark."
        else:
            status, clr, note = "Reviewed", PALETTE["amber"], "Included for side-by-side comparison."
        decision_rows.append((model_display_name(col), status, clr, f"AUC-PR = {ap:.3f}", note))

    if decision_rows:
        d_cols = st.columns(min(3, len(decision_rows)))
        for idx, (mname, status, clr, metric_txt, note) in enumerate(decision_rows):
            with d_cols[idx % len(d_cols)]:
                st.markdown(
                    f"""
                    <div class="kpi-card" style="border-left: 3px solid {clr}; margin-bottom:10px;">
                      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                        <strong style="font-size:0.98rem;">{esc(mname)}</strong>
                        <span class="mc-badge" style="background:{clr}24; border:1px solid {clr}; color:{clr};">{esc(status)}</span>
                      </div>
                      <div style="font-size:1.12rem; font-weight:700; margin:6px 0 4px 0; font-variant-numeric:tabular-nums;">{esc(metric_txt)}</div>
                      <div class="kpi-sub">{esc(note)}</div>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

    # Methodology & Leakage card
    st.markdown("### Methodology & Leakage Guardrails")
    st.markdown(
        f"""
        <div class="mc-card" style="font-size:0.9rem; line-height:1.6;">
          <ul style="margin:0; padding-left:1.2rem;">
            <li><strong>Unsupervised training:</strong> Models are trained on <strong>nominal train segments only</strong>.</li>
            <li><strong>Strict fit isolation:</strong> Imputer, scaler, PCA, and baseline thresholds are fit on the train split only. This dashboard performs zero training or fitting.</li>
            <li><strong>Official split:</strong> Uses the dataset's official train/test split; labels are used strictly for evaluation and post-hoc model selection.</li>
            <li><strong>One-shot test evaluation:</strong> The held-out test split ({n_test} segments) is used solely for reporting performance metrics and transparent operator review.</li>
          </ul>
        </div>
        """,
        unsafe_allow_html=True,
    )

    st.markdown(
        f'<div class="disclaimer">Evaluated on one dataset ({n_test} test segments); not validated on other missions.</div>',
        unsafe_allow_html=True,
    )


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main() -> None:
    data = ds.load_dashboard_data()
    init_session_state(data)

    filtered_df, base_scored, threshold, analyst_view = render_sidebar(data)
    render_header(filtered_df, data, threshold)
    render_demo_banner(data, base_scored)

    active_page = st.session_state["active_page"]
    try:
        if active_page == "Overview":
            page_overview(filtered_df, data, threshold, analyst_view)
        elif active_page == "Segment Investigator":
            page_investigator(filtered_df, base_scored, data, threshold, analyst_view)
        elif active_page == "Channel Health":
            page_channel_health(filtered_df, data, threshold, analyst_view)
        elif active_page == "Insights":
            page_insights(filtered_df, data, analyst_view)
        elif active_page == "Model Evaluation":
            page_evaluation(data, threshold)
    except Exception as exc:
        st.error(f"Unable to render `{active_page}` cleanly ({type(exc).__name__}: {exc}). Check input files in `./outputs`.")


if __name__ == "__main__":
    main()
