"""Professional PDF analytical report generator using ReportLab + Matplotlib."""

from datetime import datetime, timezone
import io
from typing import Optional

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.pagesizes import letter  # noqa: E402
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet  # noqa: E402
from reportlab.lib.units import inch  # noqa: E402
from reportlab.platypus import (  # noqa: E402
    Image,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.models import ChartRequest, DatasetProfile  # noqa: E402
from app.services.analytics import (  # noqa: E402
    build_adaptive_dashboard,
    rank_categorical_dimensions,
    rank_numeric_metrics,
)
from app.services.anomaly import detect_iqr_anomalies  # noqa: E402
from app.services.charts import ChartValidationError, generate_chart_data  # noqa: E402
from app.services.data_quality import evaluate_data_quality  # noqa: E402
from app.services.insights import generate_dataset_insights  # noqa: E402

_CHARCOAL = colors.HexColor("#202020")
_TEAL = colors.HexColor("#258B87")
_SUBTLE_BG = colors.HexColor("#F2F2EF")
_BORDER = colors.HexColor("#D9DDD8")
_CHART_PALETTE = ["#258B87", "#6574D8", "#52CBD8", "#B3A5ED", "#F27878", "#D2F45C"]


def _render_bar_png(labels: list[str], values: list[float], title: str, y_label: str) -> bytes:
    fig, ax = plt.subplots(figsize=(6.4, 2.8), dpi=160)
    bar_colors = [_CHART_PALETTE[i % len(_CHART_PALETTE)] for i in range(len(labels))]
    ax.bar(range(len(labels)), values, color=bar_colors, edgecolor="#202020", linewidth=0.4)
    ax.set_xticks(range(len(labels)))
    ax.set_xticklabels([l[:14] for l in labels], rotation=22, ha="right", fontsize=8)
    ax.set_ylabel(y_label, fontsize=8)
    ax.set_title(title, fontsize=10, fontweight="bold", color="#202020", pad=8)
    ax.grid(axis="y", linestyle="--", alpha=0.35)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    return buf.getvalue()


def _render_line_png(labels: list[str], values: list[float], title: str, y_label: str) -> bytes:
    fig, ax = plt.subplots(figsize=(6.4, 2.6), dpi=160)
    ax.plot(range(len(labels)), values, color="#258B87", marker="o", linewidth=2.0, markersize=4)
    step = max(1, len(labels) // 10)
    ax.set_xticks(range(0, len(labels), step))
    ax.set_xticklabels([labels[i] for i in range(0, len(labels), step)], rotation=20, ha="right", fontsize=8)
    ax.set_ylabel(y_label, fontsize=8)
    ax.set_title(title, fontsize=10, fontweight="bold", color="#202020", pad=8)
    ax.grid(True, linestyle="--", alpha=0.35)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    return buf.getvalue()


def _render_pie_png(labels: list[str], values: list[float], title: str) -> bytes:
    fig, ax = plt.subplots(figsize=(5.8, 2.8), dpi=160)
    pie_colors = [_CHART_PALETTE[i % len(_CHART_PALETTE)] for i in range(len(labels))]
    ax.pie(values, labels=[l[:12] for l in labels], colors=pie_colors, autopct="%1.1f%%", textprops={"fontsize": 7.5})
    ax.set_title(title, fontsize=10, fontweight="bold", color="#202020", pad=8)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    return buf.getvalue()


def _render_scatter_png(xs: list[float], ys: list[float], title: str, x_label: str, y_label: str) -> bytes:
    fig, ax = plt.subplots(figsize=(6.4, 2.6), dpi=160)
    ax.scatter(xs, ys, color="#6574D8", alpha=0.75, s=18, edgecolors="#202020", linewidths=0.3)
    ax.set_xlabel(x_label, fontsize=8)
    ax.set_ylabel(y_label, fontsize=8)
    ax.set_title(title, fontsize=10, fontweight="bold", color="#202020", pad=8)
    ax.grid(True, linestyle="--", alpha=0.35)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    return buf.getvalue()


def _page_chrome(canvas, doc) -> None:
    canvas.saveState()
    canvas.setFont("Helvetica-Bold", 8)
    canvas.setFillColor(_TEAL)
    canvas.drawString(0.65 * inch, 0.45 * inch, "Queryon · Deterministic AI Analytics")
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#686D70"))
    canvas.drawRightString(letter[0] - 0.65 * inch, 0.45 * inch, f"Page {doc.page}")
    canvas.restoreState()


def generate_pdf_report(
    df: pd.DataFrame,
    profile: DatasetProfile,
    *,
    report_title: Optional[str] = None,
    scope: str = "entire",
    include_charts: bool = True,
    include_quality: bool = True,
    include_anomalies: bool = True,
    executed_sql: Optional[str] = None,
    custom_charts: Optional[list[dict]] = None,
    comparison_result: Optional[dict] = None,
    predictive_result: Optional[dict] = None,
) -> bytes:
    """Build a genuine ReportLab PDF report with embedded Matplotlib charts."""
    dash = build_adaptive_dashboard(df, profile)
    insights = generate_dataset_insights(df, profile)
    quality = evaluate_data_quality(df, profile)
    anomalies = detect_iqr_anomalies(df, profile)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.7 * inch,
        title=report_title or f"Queryon Report - {profile.filename}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "QTitle", parent=styles["Heading1"], fontSize=18, textColor=_CHARCOAL, spaceAfter=4
    )
    sub_style = ParagraphStyle(
        "QSub", parent=styles["Normal"], fontSize=9.5, textColor=colors.HexColor("#686D70"), spaceAfter=12
    )
    h2_style = ParagraphStyle(
        "QH2", parent=styles["Heading2"], fontSize=12, textColor=_TEAL, spaceBefore=12, spaceAfter=6
    )
    body_style = ParagraphStyle("QBody", parent=styles["Normal"], fontSize=9.5, leading=13, textColor=_CHARCOAL)
    code_style = ParagraphStyle(
        "QCode", parent=styles["Code"], fontSize=8, leading=10.5, backColor=_SUBTLE_BG, textColor=_CHARCOAL
    )

    story = []
    gen_date = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    story.append(Paragraph(report_title or f"Queryon Analytical Report: {profile.filename}", title_style))
    story.append(
        Paragraph(
            f"Generated {gen_date} | Scope: {scope} | {profile.row_count:,} rows × {profile.column_count} columns | "
            f"Completeness: {dash.completeness_pct}%",
            sub_style,
        )
    )

    # 1. KPI Summary Table
    story.append(Paragraph("1. Key Performance Indicators", h2_style))
    kpi_rows = [["Metric", "Value", "Detail"]] + [
        [k.label, str(k.value), (k.subtitle or "")[:55]] for k in dash.kpis[:8]
    ]
    kpi_tbl = Table(kpi_rows, colWidths=[1.9 * inch, 1.5 * inch, 3.6 * inch], repeatRows=1)
    kpi_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), _CHARCOAL),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SUBTLE_BG]),
                ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(kpi_tbl)

    # 2. Numeric Statistics
    if dash.numeric_summaries:
        story.append(Paragraph("2. Numerical Summary Statistics", h2_style))
        num_rows = [["Column", "Mean", "Median", "Min", "Max", "Std"]] + [
            [
                s.name[:22],
                f"{s.mean:,.2f}" if s.mean is not None else "—",
                f"{s.median:,.2f}" if s.median is not None else "—",
                f"{s.min_value:,.2f}" if isinstance(s.min_value, (int, float)) else str(s.min_value or "—"),
                f"{s.max_value:,.2f}" if isinstance(s.max_value, (int, float)) else str(s.max_value or "—"),
                f"{s.std:,.2f}" if s.std is not None else "—",
            ]
            for s in dash.numeric_summaries[:10]
        ]
        num_tbl = Table(num_rows, colWidths=[1.7 * inch, 1.05 * inch, 1.05 * inch, 1.05 * inch, 1.05 * inch, 1.1 * inch], repeatRows=1)
        num_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), _TEAL),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SUBTLE_BG]),
                    ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(num_tbl)

    # 3. Embedded Visualizations (Matplotlib PNGs)
    if include_charts:
        if custom_charts:
            story.append(Paragraph("3. Workspace Visualizations", h2_style))
            for ch in custom_charts:
                pts = ch.get("data") or []
                if not pts:
                    continue
                ctype = str(ch.get("chart_type") or "bar")
                ctitle = str(ch.get("title") or "Chart")
                ylabel = str(ch.get("y_label") or ch.get("y_column") or "Value")
                xlabel = str(ch.get("x_label") or ch.get("x_column") or "X")
                if ctype == "pie":
                    pos_pts = [p for p in pts if isinstance(p.get("y"), (int, float)) and float(p["y"]) >= 0]
                    if pos_pts:
                        png = _render_pie_png([str(p["x"]) for p in pos_pts[:10]], [float(p["y"]) for p in pos_pts[:10]], ctitle)
                        story.append(Image(io.BytesIO(png), width=5.6 * inch, height=2.7 * inch))
                        story.append(Spacer(1, 8))
                elif ctype == "line":
                    png = _render_line_png([str(p["x"]) for p in pts], [float(p["y"]) for p in pts], ctitle, ylabel)
                    story.append(Image(io.BytesIO(png), width=6.6 * inch, height=2.65 * inch))
                    story.append(Spacer(1, 8))
                elif ctype == "scatter":
                    num_pts = [p for p in pts if isinstance(p.get("x"), (int, float)) and isinstance(p.get("y"), (int, float))]
                    if num_pts:
                        png = _render_scatter_png([float(p["x"]) for p in num_pts], [float(p["y"]) for p in num_pts], ctitle, xlabel, ylabel)
                        story.append(Image(io.BytesIO(png), width=6.6 * inch, height=2.65 * inch))
                        story.append(Spacer(1, 8))
                else:
                    png = _render_bar_png([str(p["x"]) for p in pts], [float(p["y"]) for p in pts], ctitle, ylabel)
                    story.append(Image(io.BytesIO(png), width=6.6 * inch, height=2.85 * inch))
                    story.append(Spacer(1, 8))
        else:
            num_ranked = rank_numeric_metrics(profile)
            cat_ranked = rank_categorical_dimensions(profile)
            primary_metric = num_ranked[0] if num_ranked else None
            primary_cat = cat_ranked[0] if cat_ranked else None

            charts_added = 0
            if primary_cat:
                try:
                    bar_ch = generate_chart_data(
                        df,
                        profile,
                        ChartRequest(
                            chart_type="bar",
                            x_column=primary_cat,
                            y_column=primary_metric,
                            aggregation="sum" if primary_metric else "count",
                            limit=10,
                        ),
                    )
                    if bar_ch.data:
                        if charts_added == 0:
                            story.append(Paragraph("3. Visualizations", h2_style))
                        png = _render_bar_png(
                            [str(d["x"]) for d in bar_ch.data],
                            [float(d["y"]) for d in bar_ch.data],
                            bar_ch.title,
                            bar_ch.y_label,
                        )
                        story.append(Image(io.BytesIO(png), width=6.6 * inch, height=2.85 * inch))
                        story.append(Spacer(1, 8))
                        charts_added += 1
                except ChartValidationError:
                    pass

            if profile.datetime_columns:
                try:
                    line_ch = generate_chart_data(
                        df,
                        profile,
                        ChartRequest(
                            chart_type="line",
                            x_column=profile.datetime_columns[0],
                            y_column=primary_metric,
                            aggregation="sum" if primary_metric else "count",
                            limit=24,
                        ),
                    )
                    if len(line_ch.data) >= 2:
                        if charts_added == 0:
                            story.append(Paragraph("3. Visualizations", h2_style))
                        png = _render_line_png(
                            [str(d["x"]) for d in line_ch.data],
                            [float(d["y"]) for d in line_ch.data],
                            line_ch.title,
                            line_ch.y_label,
                        )
                        story.append(Image(io.BytesIO(png), width=6.6 * inch, height=2.65 * inch))
                        story.append(Spacer(1, 8))
                except ChartValidationError:
                    pass

    if comparison_result and comparison_result.get("summary"):
        story.append(Paragraph("Chart Comparison Findings", h2_style))
        story.append(Paragraph(str(comparison_result["summary"]), body_style))
        story.append(Spacer(1, 6))
        ov_rows = comparison_result.get("overlap_rows") or []
        if ov_rows:
            c_rows = [["Category", "Chart 1", "Chart 2", "Diff", "% Diff"]] + [
                [
                    str(r["category"])[:22],
                    f"{r['chart_1_value']:,.2f}",
                    f"{r['chart_2_value']:,.2f}",
                    f"{r['abs_diff']:+,.2f}",
                    f"{r['pct_diff']:+.2f}%" if r.get("pct_diff") is not None else "—",
                ]
                for r in ov_rows[:12]
            ]
            c_tbl = Table(c_rows, colWidths=[2.0 * inch, 1.25 * inch, 1.25 * inch, 1.25 * inch, 1.25 * inch], repeatRows=1)
            c_tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), _CHARCOAL),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SUBTLE_BG]),
                        ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                        ("PADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story.append(c_tbl)

    # 4. Automated Insights
    story.append(Paragraph("4. Grounded Analytical Insights", h2_style))
    for ins in insights.insights[:6]:
        story.append(
            Paragraph(
                f"• <b>{ins.title}</b>: {ins.summary} <i>(Evidence: {ins.supporting_calculation})</i>",
                body_style,
            )
        )
        story.append(Spacer(1, 4))

    # 5. Data Quality
    if include_quality:
        story.append(Paragraph("5. Data Quality Findings", h2_style))
        if quality.issues:
            q_rows = [["Column", "Issue", "Severity", "Count", "Description"]] + [
                [q.column or "Dataset", q.issue_type, q.severity, str(q.count), q.description[:60]]
                for q in quality.issues[:12]
            ]
            q_tbl = Table(q_rows, colWidths=[1.1 * inch, 1.1 * inch, 0.75 * inch, 0.65 * inch, 3.4 * inch], repeatRows=1)
            q_tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), _CHARCOAL),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SUBTLE_BG]),
                        ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                        ("PADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story.append(q_tbl)
        else:
            story.append(Paragraph("No missing values, duplicates, constant columns, or mixed types detected.", body_style))

    # 6. IQR Anomalies
    if include_anomalies:
        story.append(Paragraph("6. Statistical Anomalies (1.5x IQR Rule)", h2_style))
        story.append(
            Paragraph(
                f"Total flagged outliers: {anomalies.total_anomalies:,}. Note: {anomalies.note}",
                body_style,
            )
        )
        story.append(Spacer(1, 4))
        if anomalies.anomalies:
            a_rows = [["Column", "Row", "Value", "Bounds", "Reason"]] + [
                [
                    a.column[:18],
                    str(a.row_index),
                    f"{a.value:,.2f}",
                    f"[{a.lower_bound:,.2f}, {a.upper_bound:,.2f}]",
                    a.reason[:50],
                ]
                for a in anomalies.anomalies[:15]
            ]
            a_tbl = Table(a_rows, colWidths=[1.2 * inch, 0.55 * inch, 0.9 * inch, 1.65 * inch, 2.7 * inch], repeatRows=1)
            a_tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), _TEAL),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _SUBTLE_BG]),
                        ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                        ("PADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story.append(a_tbl)

    # 6b. Predictive Analytics (Forecasting, What-If & Growth Opportunities)
    if predictive_result:
        story.append(Paragraph("7. Predictive Analytics & Scenario Simulation", h2_style))
        if predictive_result.get("forecast"):
            m = predictive_result.get("metrics", {})
            story.append(
                Paragraph(
                    f"Model: {predictive_result.get('method')} | Horizon: +{predictive_result.get('horizon')} "
                    f"{predictive_result.get('granularity')} periods | MAE: {m.get('mae')} | RMSE: {m.get('rmse')} "
                    f"(Baseline RMSE: {m.get('baseline_rmse')})",
                    body_style,
                )
            )
            hist_pts = predictive_result.get("historical", [])
            fc_pts = predictive_result.get("forecast", [])
            if hist_pts and fc_pts:
                fig, ax = plt.subplots(figsize=(6.4, 3.0), dpi=160)
                hx = [p["period"] for p in hist_pts]
                hy = [float(p["actual"]) for p in hist_pts]
                fx = [p["period"] for p in fc_pts]
                fy = [float(p["predicted"]) for p in fc_pts]
                ax.plot(range(len(hx)), hy, marker="o", linewidth=2.0, color="#258B87", label="Historical")
                ax.plot(
                    range(len(hx) - 1, len(hx) + len(fx)),
                    [hy[-1]] + fy,
                    linestyle="--",
                    marker="s",
                    linewidth=2.0,
                    color="#6574D8",
                    label="Forecast",
                )
                all_lbls = hx + fx
                step = max(1, len(all_lbls) // 8)
                ax.set_xticks(range(0, len(all_lbls), step))
                ax.set_xticklabels([all_lbls[i] for i in range(0, len(all_lbls), step)], rotation=25, ha="right", fontsize=7.5)
                ax.set_title(f"{predictive_result.get('target_column')} Forecast", fontsize=10, fontweight="bold", color="#202020")
                ax.legend(fontsize=8)
                ax.grid(axis="y", linestyle="--", alpha=0.35)
                ax.spines["top"].set_visible(False)
                ax.spines["right"].set_visible(False)
                plt.tight_layout()
                fbuf = io.BytesIO()
                fig.savefig(fbuf, format="png")
                plt.close(fig)
                story.append(Spacer(1, 4))
                story.append(Image(io.BytesIO(fbuf.getvalue()), width=5.8 * inch, height=2.7 * inch))
                story.append(Spacer(1, 6))
        if predictive_result.get("baseline_revenue") is not None:
            w_rows = [
                ["Metric", "Baseline", "Simulated", "Difference", "% Change"],
                [
                    str(predictive_result.get("target_column", "Revenue")),
                    f"{predictive_result['baseline_revenue']:,.2f}",
                    f"{predictive_result['simulated_revenue']:,.2f}",
                    f"{predictive_result['revenue_diff']:+,.2f}",
                    f"{predictive_result.get('revenue_diff_pct')}%",
                ],
            ]
            if predictive_result.get("profit_available"):
                w_rows.append(
                    [
                        "Profit",
                        f"{predictive_result['baseline_profit']:,.2f}",
                        f"{predictive_result['simulated_profit']:,.2f}",
                        f"{predictive_result['profit_diff']:+,.2f}",
                        f"{predictive_result.get('profit_diff_pct')}%",
                    ]
                )
            wtbl = Table(w_rows, colWidths=[1.6 * inch, 1.35 * inch, 1.35 * inch, 1.35 * inch, 1.35 * inch], repeatRows=1)
            wtbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), _CHARCOAL),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                        ("PADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story.append(wtbl)
            story.append(Spacer(1, 6))
        if predictive_result.get("rankings"):
            g_rows = [["Category", "Total", "Share %", "Hist Growth %", "Pred Growth %", "Score"]] + [
                [
                    str(r["category"])[:18],
                    f"{r['historical_total']:,.2f}",
                    f"{r['revenue_share_pct']}%",
                    f"{r['historical_growth_pct']}%" if r["historical_growth_pct"] is not None else "—",
                    f"{r['predicted_growth_pct']}%" if r["predicted_growth_pct"] is not None else "—",
                    str(r["opportunity_score"]),
                ]
                for r in predictive_result["rankings"][:10]
            ]
            gtbl = Table(g_rows, colWidths=[1.6 * inch, 1.2 * inch, 0.9 * inch, 1.1 * inch, 1.1 * inch, 1.1 * inch], repeatRows=1)
            gtbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), _TEAL),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                        ("PADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story.append(gtbl)
            story.append(Spacer(1, 6))

    # 7. Methodology & SQL Appendix
    story.append(Paragraph("7. Methodology, Assumptions & Reproducibility", h2_style))
    story.append(
        Paragraph(
            "All numerical calculations were executed deterministically via DuckDB SQL and Pandas on preserved uploaded data. "
            "Statistical outliers represent mathematical deviations from [Q1 - 1.5*IQR, Q3 + 1.5*IQR], not confirmed fraud or errors.",
            body_style,
        )
    )
    if executed_sql:
        story.append(Spacer(1, 6))
        story.append(Paragraph(f"Executed SQL: {executed_sql}", code_style))

    doc.build(story, onFirstPage=_page_chrome, onLaterPages=_page_chrome)
    return buf.getvalue()
