"""Audit 3: Exhaustive chart matrix, chart-aware AI, selected-row scope, and 10-turn memory."""

import json
from pathlib import Path
import sys

import pandas as pd
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[3]
AUDIT = ROOT / "production_audit"
PREP = AUDIT / "datasets" / "prepared"
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402


def run() -> dict:
    client = TestClient(app)
    hdr = {"X-Session-ID": "audit-chart-mem-001"}
    report: dict = {"chart_matrix": [], "chart_aware_ai": [], "selected_scope": {}, "conversation_10_turns": [], "identical_filenames": {}}

    # Upload Dataset A (Retail), Dataset B (Bike), Dataset F (Adversarial)
    def upload(fname: str) -> tuple[str, dict]:
        r = client.post("/api/datasets/upload", headers=hdr, files={"files": (fname, (PREP / fname).read_bytes(), "text/csv")})
        assert r.status_code == 200, r.text
        prof = r.json()["uploaded"][0]
        return prof["dataset_id"], prof

    ds_retail, _ = upload("dataset_a_retail_50k.csv")
    ds_bike, _ = upload("dataset_b_bike_hour.csv")
    ds_adv, _ = upload("dataset_f_adversarial.csv")

    # 1. Chart Matrix Tests
    chart_cases = [
        ("bar_cat_sum", ds_retail, {"chart_type": "bar", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum"}, 200),
        ("bar_cat_count", ds_retail, {"chart_type": "bar", "x_column": "Country", "aggregation": "count"}, 200),
        ("bar_id_x", ds_adv, {"chart_type": "bar", "x_column": "lead_zero_id", "y_column": "net_revenue", "aggregation": "sum"}, "check"),
        ("bar_constant_col", ds_adv, {"chart_type": "bar", "x_column": "constant_flag", "y_column": "net_revenue", "aggregation": "sum"}, 200),
        ("line_date_sum", ds_retail, {"chart_type": "line", "x_column": "InvoiceDate", "y_column": "Quantity", "aggregation": "sum"}, 200),
        ("line_text_rejected", ds_retail, {"chart_type": "line", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum"}, 400),
        ("line_date_text_rejected", ds_retail, {"chart_type": "line", "x_column": "InvoiceDate", "y_column": "Country", "aggregation": "sum"}, 400),
        ("line_mixed_dates", ds_adv, {"chart_type": "line", "x_column": "event_date", "y_column": "net_revenue", "aggregation": "sum"}, "check"),
        ("pie_cat_positive", ds_bike, {"chart_type": "pie", "x_column": "season", "y_column": "cnt", "aggregation": "sum"}, "check"),
        ("pie_negative_rejected", ds_adv, {"chart_type": "pie", "x_column": "notes", "y_column": "gross_revenue", "aggregation": "sum"}, 400),
        ("pie_retail_negative_country", ds_retail, {"chart_type": "pie", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum"}, "check"),
        ("scatter_num_num", ds_bike, {"chart_type": "scatter", "x_column": "temp", "y_column": "cnt"}, 200),
        ("scatter_text_rejected", ds_retail, {"chart_type": "scatter", "x_column": "Country", "y_column": "Quantity"}, 400),
        ("bar_empty_filter", ds_retail, {"chart_type": "bar", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum", "filter_column": "Country", "filter_value": "Atlantis"}, "check"),
    ]
    for cname, ds, payload, exp in chart_cases:
        res = client.post(f"/api/datasets/{ds}/chart", headers=hdr, json=payload)
        body = res.json() if res.status_code == 200 else res.json()
        report["chart_matrix"].append({
            "case": cname,
            "status": res.status_code,
            "expected": exp,
            "points": body.get("total_points") if res.status_code == 200 else 0,
            "disclosure": body.get("disclosure") if res.status_code == 200 else body.get("detail"),
        })

    # 2. Chart-Aware AI & Stale Chart Switch Test
    bar_data = client.post(f"/api/datasets/{ds_retail}/chart", headers=hdr, json={"chart_type": "bar", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum", "limit": 5}).json()
    scatter_data = client.post(f"/api/datasets/{ds_bike}/chart", headers=hdr, json={"chart_type": "scatter", "x_column": "temp", "y_column": "cnt"}).json()

    ctx_bar = {"chart_type": "bar", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum", "title": bar_data.get("title"), "data": bar_data.get("data", [])}
    ctx_scatter = {"chart_type": "scatter", "x_column": "temp", "y_column": "cnt", "title": scatter_data.get("title"), "data": scatter_data.get("data", [])[:50]}

    for label, ds, q, ctx in [
        ("bar_explain", ds_retail, "Explain this chart.", ctx_bar),
        ("bar_highest", ds_retail, "Which category is highest in this chart?", ctx_bar),
        ("bar_nontechnical", ds_retail, "Explain this graph to a nontechnical person.", ctx_bar),
        ("bar_better_viz", ds_retail, "Would another visualization communicate this better?", ctx_bar),
        ("scatter_explain", ds_bike, "What does this relationship indicate in this chart?", ctx_scatter),
    ]:
        qr = client.post(f"/api/datasets/{ds}/query", headers=hdr, json={"question": q, "mode": "smart", "chart_context": ctx}).json()
        report["chart_aware_ai"].append({
            "case": label,
            "route": qr["route"],
            "llm_called": qr["llm_called"],
            "answer": qr["answer"][:200],
        })

    # Stale chart switch test: change chart from Country bar to Month line immediately
    line_data = client.post(f"/api/datasets/{ds_retail}/chart", headers=hdr, json={"chart_type": "line", "x_column": "InvoiceDate", "y_column": "Quantity", "aggregation": "sum"}).json()
    ctx_line = {"chart_type": "line", "x_column": "InvoiceDate", "y_column": "Quantity", "aggregation": "sum", "title": line_data.get("title"), "data": line_data.get("data", [])}
    stale_q = client.post(f"/api/datasets/{ds_retail}/query", headers=hdr, json={"question": "Explain this chart.", "mode": "smart", "chart_context": ctx_line}).json()
    report["chart_aware_ai"].append({
        "case": "after_chart_switch_line",
        "route": stale_q["route"],
        "mentions_line_or_date": ("line" in stale_q["answer"].lower()) or ("201" in stale_q["answer"]),
        "mentions_stale_uk": "united kingdom" in stale_q["answer"].lower(),
        "answer": stale_q["answer"][:200],
    })

    # 3. Selected-Row & Selected-Column Scope Verification vs Pandas
    df_r = pd.read_csv(PREP / "dataset_a_retail_50k.csv")
    sel_1based = [1, 3, 5, 10, 25]  # non-consecutive rows
    sel_0based = [i - 1 for i in sel_1based]
    expected_sel_sum = float(df_r.iloc[sel_0based]["Quantity"].sum())
    expected_full_sum = float(df_r["Quantity"].sum())
    q_sel = client.post(
        f"/api/datasets/{ds_retail}/query",
        headers=hdr,
        json={"question": "What is the total Quantity?", "mode": "local", "scope": "selected", "selected_row_indices": sel_1based, "selected_columns": ["Quantity"]},
    ).json()
    got_sel_sum = q_sel["rows"][0]["aggregated_value"] if q_sel.get("rows") else None
    report["selected_scope"] = {
        "expected_selected_sum": expected_sel_sum,
        "full_dataset_sum": expected_full_sum,
        "got_sum": got_sel_sum,
        "matches_selected_only": got_sel_sum == expected_sel_sum,
        "scope_label": q_sel.get("scope"),
    }

    # 4. 10-Turn Conversational Memory on Retail
    client.delete(f"/api/datasets/{ds_retail}/conversation", headers=hdr)
    turns = [
        "What is this dataset about?",
        "Which country has the highest Quantity?",
        "Show its monthly trend.",
        "Compare it with France.",
        "What explains the difference?",
        "Show that as a bar chart.",
        "What is the total Quantity excluding United Kingdom?",
        "What are the anomalies in Quantity?",
        "What columns are missing values?",
        "Summarize everything we discovered.",
    ]
    for q in turns:
        qr = client.post(f"/api/datasets/{ds_retail}/query", headers=hdr, json={"question": q, "mode": "smart"}).json()
        report["conversation_10_turns"].append({
            "question": q,
            "route": qr["route"],
            "llm_called": qr["llm_called"],
            "has_chart": bool(qr.get("chart")),
            "answer": qr["answer"][:160],
        })

    # 5. Identical Filename Isolation (two different CSVs both named "report.csv")
    hdr_iso = {"X-Session-ID": "audit-identical-names"}
    f1 = client.post("/api/datasets/upload", headers=hdr_iso, files={"files": ("report.csv", b"region,revenue\nNorth,100\n", "text/csv")}).json()["uploaded"][0]["dataset_id"]
    f2 = client.post("/api/datasets/upload", headers=hdr_iso, files={"files": ("report.csv", b"dept,cost\nEng,999\n", "text/csv")}).json()["uploaded"][0]["dataset_id"]
    client.post(f"/api/datasets/{f1}/query", headers=hdr_iso, json={"question": "What is total revenue?"})
    c1 = client.get(f"/api/datasets/{f1}/conversation", headers=hdr_iso).json()
    c2 = client.get(f"/api/datasets/{f2}/conversation", headers=hdr_iso).json()
    report["identical_filenames"] = {
        "f1_chat_id": c1["chat_id"],
        "f2_chat_id": c2["chat_id"],
        "f1_msgs": len(c1["messages"]),
        "f2_msgs": len(c2["messages"]),
        "isolated": c1["chat_id"] != c2["chat_id"] and len(c2["messages"]) == 0,
    }

    out = AUDIT / "results" / "03_charts_selection_memory.json"
    out.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    print(f"Saved {out}")
    return report


if __name__ == "__main__":
    run()
