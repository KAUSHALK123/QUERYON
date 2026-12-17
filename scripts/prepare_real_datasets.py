"""Reproducible download and preparation script for UCI Online Retail & Bike Sharing datasets."""

from pathlib import Path
import urllib.request
import zipfile

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[1]
REAL_DIR = PROJECT_ROOT / "real_world_data"
RAW_DIR = REAL_DIR / "raw"
RAW_DIR.mkdir(parents=True, exist_ok=True)

RETAIL_URL = "https://archive.ics.uci.edu/static/public/352/online+retail.zip"
BIKE_URL = "https://archive.ics.uci.edu/static/public/275/bike+sharing+dataset.zip"


def download_file(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        print(f"Using cached archive: {dest.name}")
        return
    print(f"Downloading {url} -> {dest}")
    req = urllib.request.Request(url, headers={"User-Agent": "QUERYON-Dataset-Prep/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp, open(dest, "wb") as out:
        out.write(resp.read())


def prepare_online_retail() -> dict:
    zip_path = RAW_DIR / "online_retail.zip"
    download_file(RETAIL_URL, zip_path)

    with zipfile.ZipFile(zip_path, "r") as zf:
        xlsx_name = next(n for n in zf.namelist() if n.lower().endswith(".xlsx"))
        xlsx_path = RAW_DIR / Path(xlsx_name).name
        if not xlsx_path.exists():
            with zf.open(xlsx_name) as src, open(xlsx_path, "wb") as dst:
                dst.write(src.read())

    print("Reading Online Retail.xlsx...")
    df = pd.read_excel(xlsx_path, engine="openpyxl")
    original_rows = len(df)

    # Reproducible deterministic stride across the full chronological timeline
    # (every 10th record, capped at 50,000 rows so it preserves all months, countries, and returns)
    subset = df.iloc[::10].head(50_000).copy()
    out_csv = REAL_DIR / "online_retail_50k.csv"
    subset.to_csv(out_csv, index=False)

    info = {
        "name": "online_retail_50k.csv",
        "original_rows": int(original_rows),
        "prepared_rows": int(len(subset)),
        "columns": int(len(subset.columns)),
        "size_mb": round(out_csv.stat().st_size / (1024 * 1024), 2),
        "column_names": list(subset.columns),
    }
    print("Prepared Retail:", info)
    return info


def prepare_bike_sharing() -> dict:
    zip_path = RAW_DIR / "bike_sharing.zip"
    download_file(BIKE_URL, zip_path)

    out_csv = REAL_DIR / "bike_sharing_hour.csv"
    with zipfile.ZipFile(zip_path, "r") as zf:
        hour_member = next(n for n in zf.namelist() if Path(n).name.lower() == "hour.csv")
        with zf.open(hour_member) as src, open(out_csv, "wb") as dst:
            dst.write(src.read())

    df = pd.read_csv(out_csv)
    info = {
        "name": "bike_sharing_hour.csv",
        "original_rows": int(len(df)),
        "prepared_rows": int(len(df)),
        "columns": int(len(df.columns)),
        "size_mb": round(out_csv.stat().st_size / (1024 * 1024), 2),
        "column_names": list(df.columns),
    }
    print("Prepared Bike Sharing:", info)
    return info


if __name__ == "__main__":
    prepare_online_retail()
    prepare_bike_sharing()
