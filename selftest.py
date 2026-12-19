"""Automated self-test for Spacecraft Anomaly Intelligence dashboard.

Run: python selftest.py
Prints PASS / FAIL for each assertion and exits non-zero if any required check fails.
"""

from __future__ import annotations

import sys
import time

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

import charts
import data as ds
import insights as ins
from utils import build_incident_report_html, format_utc, status_from_score


def main() -> int:
    results: list[tuple[str, bool, str]] = []

    def record(name: str, ok: bool, detail: str = "") -> None:
        results.append((name, ok, detail))
        tag = "PASS" if ok else "FAIL"
        print(f"[{tag}] {name}" + (f" — {detail}" if detail else ""))

    t0 = time.perf_counter()
    d = ds.load_dashboard_data()
    elapsed = time.perf_counter() - t0
    record("Load dashboard data under 5s", elapsed < 5.0 and not d.scores.empty, f"{elapsed:.2f}s, {len(d.scores)} rows")

    # 1. scores.csv row count matches expected test total
    if not d.features.empty and "train" in d.features.columns:
        expected_test = int((d.features["train"] == 0).sum())
    else:
        expected_test = 529
    record(
        "scores.csv row count matches test split total",
        len(d.scores) == expected_test,
        f"scores={len(d.scores)}, expected={expected_test}",
    )

    # 2. No NaN in score columns
    score_cols = list(d.available_model_cols) + (
        ["anomaly_score_0_100"] if "anomaly_score_0_100" in d.scores.columns else []
    )
    nan_summary = {c: int(d.scores[c].isna().sum()) for c in score_cols if d.scores[c].isna().any()}
    record(
        "No NaN in score columns",
        len(nan_summary) == 0 and len(score_cols) > 0,
        f"checked={score_cols}" if not nan_summary else f"NaNs={nan_summary}",
    )

    # 3. Every flagged segment has non-empty alert text
    flagged = d.scores[d.scores["alert_flag"] == 1]
    empty_txt = int(flagged["alert_text"].fillna("").str.strip().eq("").sum()) if not flagged.empty else 0
    record(
        "Every flagged segment has non-empty alert text",
        empty_txt == 0 and "alert_text" in d.scores.columns,
        f"flagged={len(flagged)}, empty_alert_text={empty_txt}",
    )

    # 4. timestep_errors / per_timestep_errors covers every test segment
    test_ids = set(d.scores.loc[d.scores["split"] == "test", "segment_id"].astype(int).tolist())
    err_ids = set(d.timestep_errors["segment_id"].astype(int).unique().tolist()) if not d.timestep_errors.empty else set()
    missing_ids = test_ids - err_ids
    record(
        "timestep_errors covers every test segment",
        len(test_ids) > 0 and len(missing_ids) == 0,
        f"covered={len(test_ids) - len(missing_ids)}/{len(test_ids)}",
    )

    # 5. Headline AUC-PR matches metrics.json (or exact sklearn check when metrics.json missing)
    test_df = d.scores[d.scores["split"] == "test"]
    hl_col = d.headline_model_col
    dash_ap = float(average_precision_score(test_df["label"].to_numpy(), test_df[hl_col].to_numpy()))
    if d.metrics and isinstance(d.metrics.get("headline_auc_pr"), (int, float)):
        target_ap = float(d.metrics["headline_auc_pr"])
        record(
            "Headline AUC-PR matches metrics.json",
            abs(dash_ap - target_ap) < 1e-4,
            f"dashboard={dash_ap:.5f}, metrics.json={target_ap:.5f}",
        )
    else:
        comp_df, src = ds.compute_model_comparison_table(d, d.default_threshold)
        row = comp_df[comp_df["score_column"] == hl_col]
        table_ap = float(row["AUC-PR"].iloc[0]) if not row.empty else float("nan")
        record(
            "Headline AUC-PR matches comparison table (metrics.json missing)",
            np.isfinite(table_ap) and abs(dash_ap - table_ap) < 1e-6,
            f"headline={dash_ap:.5f}, table={table_ap:.5f}, source={src}",
        )

    # 6. Dynamic charts, insights, demo cases, and HTML report smoke test
    recomputed = ds.recompute_alerts(d.scores, d.default_threshold)
    ins_op = ins.generate_insights(d, recomputed, analyst_view=False)
    ins_an = ins.generate_insights(d, recomputed, analyst_view=True)
    record(
        "Insights generated (3-5, data-driven)",
        3 <= len(ins_an) <= 5 and len(ins_op) >= 3,
        f"operator={len(ins_op)}, analyst={len(ins_an)}",
    )

    top_row = recomputed.sort_values("anomaly_score_0_100", ascending=False).iloc[0]
    sid = int(top_row["segment_id"])
    ts_df = ds.get_segment_timeseries(d, sid)
    contribs, method = ds.get_top_feature_contributors(d, sid)
    stacked = charts.build_synced_telemetry_error_plot(ts_df, str(top_row["channel"]), d.error_band_threshold)
    _ = charts.build_alert_timeline(recomputed, d.default_threshold)
    _ = charts.build_channel_alert_bar(recomputed)
    _ = charts.build_channel_hour_heatmap(recomputed)
    _ = charts.build_score_gauge(float(top_row["anomaly_score_0_100"]), d.default_threshold)
    _ = charts.build_contributor_bar(contribs, method)
    _ = charts.build_channel_score_distribution(recomputed, d.default_threshold)
    pr_cols = tuple(d.available_model_cols + ["anomaly_score_0_100"])
    pr_slice = d.scores[[c for c in ("split", "label") if c in d.scores.columns] + list(pr_cols)]
    curves = ds.compute_pr_curves_data(pr_slice, pr_cols)
    _ = charts.build_pr_curves(curves, float(test_df["label"].mean()))
    html_out = build_incident_report_html(
        segment_id=sid,
        channel=str(top_row["channel"]),
        score=float(top_row["anomaly_score_0_100"]),
        threshold=d.default_threshold,
        status=status_from_score(float(top_row["anomaly_score_0_100"]), d.default_threshold)[0],
        start_utc=format_utc(top_row.get("start_time")),
        end_utc=format_utc(top_row.get("end_time")),
        alert_text=str(top_row["alert_text"]),
        driver_model=str(top_row["driver_model"]),
        contributors=contribs,
        model_scores=[],
        fig_html=stacked.to_html(include_plotlyjs=False, full_html=False),
    )
    record(
        "Charts, feature attribution & HTML report build cleanly",
        len(contribs) == 5 and len(html_out) > 1000,
        f"contribs={len(contribs)} ({method}), html_bytes={len(html_out)}",
    )

    cases = ds.pick_guided_demo_cases(d, recomputed)
    record("Guided demo selects curated cases", len(cases) >= 4, f"cases={len(cases)}: {[c['title'] for c in cases]}")

    # Missing file resilience check
    empty_d = ds.load_dashboard_data("__nonexistent_outputs_dir__")
    record(
        "Graceful handling of missing outputs directory",
        empty_d.scores.empty and len(empty_d.schema.warnings) > 0,
        f"warnings={len(empty_d.schema.warnings)}",
    )

    n_fail = sum(1 for _, ok, _ in results if not ok)
    print(f"\nSummary: {len(results) - n_fail}/{len(results)} checks passed.")
    return 0 if n_fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
