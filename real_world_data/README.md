# Real-World Validation Datasets

These external benchmark datasets are used to verify **QUERYON** end-to-end against realistic, messy, domain-diverse tabular CSV data rather than toy synthetic fixtures alone.

> **Git Exclusion Notice:** Large downloaded archives, Excel workbooks, and prepared CSV files in `real_world_data/` are excluded by `.gitignore` so they are not committed to Git. Run `scripts/prepare_real_datasets.py` locally to reproduce the exact prepared CSVs.

---

## 1. UCI Online Retail Dataset (`online_retail_50k.csv`)

- **Source:** UCI Machine Learning Repository — *Online Retail* (ID 352)
- **URL:** `https://archive.ics.uci.edu/dataset/352/online+retail`
- **Direct Archive:** `https://archive.ics.uci.edu/static/public/352/online+retail.zip`
- **Creator / Attribution:** Daqing Chen (`chend@lsbu.ac.uk`), London South Bank University (2015).
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0).
- **Original Dimensions:** 541,909 rows × 8 columns (`Online Retail.xlsx`).
- **Prepared Subset Dimensions:** 50,000 rows × 8 columns (`online_retail_50k.csv`, ~4.28 MB).
- **Reproducible Preparation Rule:** Deterministic chronological stride sampling (`df.iloc[::10].head(50_000)`), preserving transactions across all 13 months, countries, negative return quantities, cancelled invoices (`C*`), and missing `CustomerID` values while keeping file size cleanly below QUERYON's 10 MB upload limit.
- **Columns:** `InvoiceNo`, `StockCode`, `Description`, `Quantity`, `InvoiceDate`, `UnitPrice`, `CustomerID`, `Country`.
- **Known Analytical Nuances Verified:**
  - `InvoiceNo` values beginning with `C` represent cancellations and correspond to negative `Quantity` returns.
  - `CustomerID` contains substantial missing values (~25%) representing anonymous/unregistered checkouts.
  - Transaction revenue is a derived calculation (`Quantity * UnitPrice`), not a pre-stored column.

---

## 2. UCI Bike Sharing Dataset (`bike_sharing_hour.csv`)

- **Source:** UCI Machine Learning Repository — *Bike Sharing Dataset* (ID 275)
- **URL:** `https://archive.ics.uci.edu/dataset/275/bike+sharing+dataset`
- **Direct Archive:** `https://archive.ics.uci.edu/static/public/275/bike+sharing+dataset.zip`
- **Creator / Citation:** Hadi Fanaee-T & Joao Gama (2013), *"Event labeling combining ensemble detectors and background knowledge"*, Progress in Artificial Intelligence, Springer, DOI `10.1007/s13748-013-0040-3`.
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0) with citation requested above.
- **Dimensions:** 17,379 rows × 17 columns (`hour.csv`, ~1.10 MB, hourly aggregation 2011–2012 from Capital Bikeshare Washington D.C.).
- **Prepared File:** Full `hour.csv` copied without row sampling as `bike_sharing_hour.csv`.
- **Official Data Dictionary:**
  - `instant`: record index
  - `dteday`: calendar date (`YYYY-MM-DD`)
  - `season`: `1` = spring, `2` = summer, `3` = fall, `4` = winter
  - `yr`: `0` = 2011, `1` = 2012
  - `mnth`: month (`1` to `12`)
  - `hr`: hour of day (`0` to `23`)
  - `holiday`: `1` = public holiday, `0` = otherwise
  - `weekday`: day of week (`0` to `6`)
  - `workingday`: `1` if neither weekend nor holiday, else `0`
  - `weathersit`: `1` (Clear/Partly cloudy), `2` (Mist/Cloudy), `3` (Light Snow/Rain), `4` (Heavy Rain/Snow/Fog)
  - `temp`: normalized temperature in Celsius (divided by 41 max)
  - `atemp`: normalized feeling temperature in Celsius (divided by 50 max)
  - `hum`: normalized humidity (divided by 100)
  - `windspeed`: normalized wind speed (divided by 67)
  - `casual`: count of casual (non-registered) users
  - `registered`: count of registered users
  - `cnt`: total rental bikes (`casual + registered`)
- **Known Analytical Nuances Verified:**
  - Categorical/temporal attributes (`season`, `yr`, `mnth`, `hr`, `holiday`, `weekday`, `workingday`, `weathersit`) are encoded as discrete integers rather than strings, requiring domain-aware grouping rather than treating them as continuous revenue metrics.
  - `cnt = casual + registered`, so total rentals should count `cnt` directly rather than summing all three columns together.

---

## Reproducing Locally

```powershell
. .\env.ps1
.\.venv\Scripts\python.exe scripts\prepare_real_datasets.py
```
