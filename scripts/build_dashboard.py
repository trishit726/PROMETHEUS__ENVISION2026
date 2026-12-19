"""Build the static channel dashboard from the public ESA Mission 2 archive.

Requires pandas, numpy, pyarrow, inflate64 and tar.exe. The archive defaults to
tmp/esa_mission2/ESA-Mission2.zip. Generated files contain hourly summaries.
"""
import base64
import json
import shutil
import struct
import subprocess
import tempfile
import zipfile
import zlib
from pathlib import Path

import numpy as np
import pandas as pd
from inflate64 import Inflater

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "tmp/esa_mission2/ESA-Mission2.zip"
CLEAN = ROOT / "ESA_Mission2_Cleaned"
DEST = ROOT / "docs/dashboard/data"
DEST.mkdir(parents=True, exist_ok=True)


def read_member(archive, name):
    info = archive.getinfo("ESA-Mission2/" + name)
    if info.compress_type != 9:
        return archive.read(info)
    with ARCHIVE.open("rb") as f:
        f.seek(info.header_offset)
        header = struct.unpack("<IHHHHHIIIHH", f.read(30))
        f.seek(info.header_offset + 30 + header[-2] + header[-1])
        data = Inflater().inflate(f.read(info.compress_size))
    if len(data) != info.file_size or zlib.crc32(data) != info.CRC:
        raise ValueError(f"Integrity error: {name}")
    return data


def read_series(outer, member, name, categorical):
    clean = CLEAN / (name + ".parquet")
    if clean.exists():
        series = pd.read_parquet(clean)["value"]
        return series, not pd.api.types.is_numeric_dtype(series.dtype)
    with tempfile.TemporaryDirectory(dir=ARCHIVE.parent) as td:
        inner = Path(td) / "channel.zip"
        with outer.open(member) as src, inner.open("wb") as dst:
            shutil.copyfileobj(src, dst)
        with tempfile.TemporaryFile(dir=td) as f:
            subprocess.run(["tar.exe", "-xOf", str(inner)], stdout=f, check=True)
            f.seek(0)
            raw = pd.read_pickle(f, compression=None)
    if isinstance(raw, pd.DataFrame):
        raw = raw[name] if name in raw.columns else raw.iloc[:, 0]
    idx = pd.to_datetime(raw.index, errors="coerce", utc=True).tz_convert(None)
    series = pd.Series(raw.to_numpy(), index=idx, name="value")
    series = series[~series.index.isna()]
    series = series[~series.index.duplicated(keep="last")].sort_index()
    numeric = pd.to_numeric(series, errors="coerce")
    nonmissing = int(series.notna().sum())
    numeric_kind = not categorical and (
        nonmissing == 0 or int(numeric.notna().sum()) / max(nonmissing, 1) >= .99)
    if numeric_kind:
        return numeric.astype("float64").replace([np.inf, -np.inf], np.nan), False
    return series.astype("string"), True


def pack(data):
    return base64.b64encode(zlib.compress(data.tobytes(), level=9)).decode("ascii")


with zipfile.ZipFile(ARCHIVE) as outer:
    from io import BytesIO
    meta = pd.read_csv(BytesIO(read_member(outer, "channels.csv")))
    labels = pd.read_csv(BytesIO(read_member(outer, "labels.csv")), dtype={"ID": "string"})
    types = pd.read_csv(BytesIO(read_member(outer, "anomaly_types.csv")), dtype={"ID": "string"})
    labels = labels.merge(types[["ID", "Category"]].drop_duplicates("ID"), on="ID", how="left")
    for col in ("StartTime", "EndTime"):
        labels[col] = pd.to_datetime(labels[col], errors="coerce", utc=True, format="mixed").dt.tz_convert(None)
    labels = labels[labels.StartTime.notna() & labels.EndTime.notna() & (labels.EndTime >= labels.StartTime)]
    info = meta.set_index("Channel")
    members = sorted(n for n in outer.namelist()
                     if n.startswith("ESA-Mission2/channels/") and n.endswith(".zip"))
    catalog = []
    for i, member in enumerate(members, 1):
        name = Path(member).stem
        row = info.loc[name]
        categorical = str(row["Categorical"]).strip().upper() in ("YES", "TRUE", "1")
        target = DEST / (name + ".json")
        if target.exists():
            catalog.append(json.loads(target.read_text(encoding="utf-8"))["meta"])
            continue
        series, categorical = read_series(outer, member, name, categorical)
        hours = series.index.floor("h")
        categories = []
        if categorical:
            valid = series.dropna().astype(str)
            categories = sorted(valid.unique().tolist())
            counts = valid.groupby([valid.index.floor("h"), valid]).size()
            if len(counts):
                best = counts.groupby(level=0).idxmax()
                arr = np.empty(len(best), dtype=[("hour", "<i4"), ("category", "<u4"), ("count", "<u4")])
                arr["hour"] = best.index.as_unit("ns").asi8 // 3_600_000_000_000
                arr["category"] = [categories.index(key[1]) for key in best]
                arr["count"] = [counts.loc[key] for key in best]
            else:
                arr = np.empty(0, dtype=[("hour", "<i4"), ("category", "<u4"), ("count", "<u4")])
        else:
            grouped = series.groupby(hours).agg(["mean", "min", "max", "count"])
            grouped = grouped[grouped["count"] > 0]
            arr = np.empty(len(grouped), dtype=[("hour", "<i4"), ("mean", "<f8"),
                ("min", "<f8"), ("max", "<f8"), ("count", "<u4")])
            arr["hour"] = grouped.index.as_unit("ns").asi8 // 3_600_000_000_000
            for key in ("mean", "min", "max", "count"):
                arr[key] = grouped[key].to_numpy()
        events = labels[labels.Channel.eq(name)].sort_values("StartTime")
        intervals = [[int(r.StartTime.timestamp()), int(r.EndTime.timestamp()),
                      str(r.Category) if pd.notna(r.Category) else "Unclassified"]
                     for r in events.itertuples()]
        unit = str(row["Physical Unit"]) if pd.notna(row["Physical Unit"]) else None
        subsystem = str(row["Subsystem"]) if pd.notna(row["Subsystem"]) else None
        meta = {"channel": name, "subsystem": subsystem, "unit": unit,
                "kind": "categorical" if categorical else "numeric",
                "firstHour": int(arr["hour"][0]) if len(arr) else None,
                "lastHour": int(arr["hour"][-1]) if len(arr) else None}
        payload = {"meta": meta, "categories": categories, "events": intervals, "data": pack(arr)}
        target.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        catalog.append(meta)
        print(f"{i}/{len(members)} {name}", flush=True)
        del series, arr
    (DEST / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Dashboard ready: {len(catalog)} channels", flush=True)
