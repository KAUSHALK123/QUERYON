"""Self-contained HTML analytical report exporter (reuses Phase 1 & 3 results)."""

from html import escape

import pandas as pd

from app.models import DatasetProfile
from app.services.analytics import build_adaptive_dashboard
from app.services.anomaly import detect_iqr_anomalies
from app.services.data_quality import evaluate_data_quality
from app.services.insights import generate_dataset_insights


def generate_html_report(df: pd.DataFrame, profile: DatasetProfile) -> str:
    """Build a self-contained HTML analytical report with print-to-PDF support (0 LLM calls)."""
    dash = build_adaptive_dashboard(df, profile)
    insights = generate_dataset_insights(df, profile)
    quality = evaluate_data_quality(df, profile)
    anomalies = detect_iqr_anomalies(df, profile)

    kpi_html = "".join(
        f"<div class='card'><div class='lbl'>{escape(k.label)}</div>"
        f"<div class='val'>{escape(str(k.value))}</div>"
        f"<div class='sub'>{escape(k.subtitle or '')}</div></div>"
        for k in dash.kpis
    )

    insights_html = "".join(
        f"<li><strong>{escape(i.title)}</strong> [{escape(i.category)}]: {escape(i.summary)} "
        f"<br><small>Evidence: {escape(i.supporting_calculation)}</small></li>"
        for i in insights.insights
    )

    quality_html = (
        "".join(
            f"<li><strong>{escape(q.column or 'Dataset')}</strong> ({escape(q.issue_type)}): "
            f"{escape(q.description)}</li>"
            for q in quality.issues
        )
        or "<li>No missing values, duplicates, constant columns, or mixed types detected.</li>"
    )

    anom_rows = "".join(
        f"<tr><td>{escape(a.column)}</td><td>{a.row_index}</td><td>{a.value}</td>"
        f"<td>{a.lower_bound}</td><td>{a.upper_bound}</td><td>{escape(a.reason)}</td></tr>"
        for a in anomalies.anomalies[:25]
    )
    anom_section = (
        f"<table><thead><tr><th>Column</th><th>Row</th><th>Value</th><th>Lower</th><th>Upper</th><th>Reason</th></tr></thead>"
        f"<tbody>{anom_rows}</tbody></table>"
        if anom_rows
        else "<p>No IQR statistical outliers detected.</p>"
    )

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>QUERYON Report — {escape(profile.filename)}</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; color: #102D38; background: #F0F8FA; margin: 32px; line-height: 1.5; }}
  .hdr {{ display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #087EA4; padding-bottom: 12px; }}
  h1 {{ margin: 0; color: #063B54; }}
  h2 {{ color: #063B54; margin-top: 28px; border-bottom: 1px solid #C7EEEA; padding-bottom: 4px; }}
  .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-top: 16px; }}
  .card {{ background: #fff; border: 1px solid #C7EEEA; border-radius: 12px; padding: 14px; }}
  .lbl {{ font-size: 11px; text-transform: uppercase; color: #3D6777; font-weight: 700; }}
  .val {{ font-size: 22px; font-weight: 800; margin-top: 4px; }}
  .sub {{ font-size: 12px; color: #3D6777; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 10px; background: #fff; font-size: 13px; }}
  th, td {{ border: 1px solid #d7eaee; padding: 8px; text-align: left; }}
  th {{ background: #063B54; color: #F0F8FA; }}
  .note {{ background: #fff; border-left: 4px solid #087EA4; padding: 10px 14px; margin-top: 14px; font-size: 13px; }}
  @media print {{ .no-print {{ display: none; }} body {{ margin: 12px; background: #fff; }} }}
</style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>Queryon Analytical Report</h1>
      <div>Dataset: <strong>{escape(profile.filename)}</strong> · {profile.row_count:,} rows · {profile.column_count} columns · {dash.completeness_pct}% completeness</div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#063B54;color:#F0F8FA;border:none;border-radius:8px;cursor:pointer;font-weight:600;">Print / Save PDF</button>
  </div>

  <h2>Key Metrics</h2>
  <div class="grid">{kpi_html}</div>

  <h2>Automated Business Insights</h2>
  <ul>{insights_html}</ul>

  <h2>Data Quality Findings</h2>
  <ul>{quality_html}</ul>

  <h2>Statistical Anomaly Detection ({escape(anomalies.method)})</h2>
  {anom_section}

  <div class="note">
    <strong>Methodology & Limitations:</strong> All figures were computed deterministically by DuckDB and Pandas from the active uploaded CSV without modifying original rows. Statistical anomalies denote unusual spread values, not confirmed errors or fraud.
  </div>
</body>
</html>"""
