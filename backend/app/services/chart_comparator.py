"""Deterministic chart-to-chart comparison and compatibility validation."""

from typing import Any


def compare_charts(charts: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Compare 2+ calculated charts using their actual series values and configurations.
    Rejects incompatible comparisons instead of fabricating misleading numbers.
    """
    if len(charts) < 2:
        return {
            "compatible": False,
            "reason": "Select at least two charts to compare.",
            "summary": "At least two charts are required for comparison.",
            "chart_summaries": [],
            "overlap_rows": [],
        }

    c1, c2 = charts[0], charts[1]
    t1 = str(c1.get("chart_type", "bar"))
    t2 = str(c2.get("chart_type", "bar"))
    y1 = str(c1.get("y_label") or c1.get("y_column") or "value")
    y2 = str(c2.get("y_label") or c2.get("y_column") or "value")
    agg1 = str(c1.get("aggregation") or "none").lower()
    agg2 = str(c2.get("aggregation") or "none").lower()

    # Validate compatibility
    if (t1 == "scatter") != (t2 == "scatter"):
        reason = f"Incompatible chart types: cannot directly compare a {t1} plot with a {t2} chart."
        return {"compatible": False, "reason": reason, "summary": reason, "chart_summaries": [], "overlap_rows": []}

    if agg1 != agg2 and agg1 != "none" and agg2 != "none":
        reason = (
            f"Incompatible aggregations: Chart 1 uses '{agg1}' ({y1}) while Chart 2 uses '{agg2}' ({y2}). "
            "Align both charts to the same aggregation method before comparing."
        )
        return {"compatible": False, "reason": reason, "summary": reason, "chart_summaries": [], "overlap_rows": []}

    summaries: list[dict[str, Any]] = []
    maps: list[dict[str, float]] = []

    for idx, ch in enumerate(charts, 1):
        pts = ch.get("data") or []
        numeric_pts = [p for p in pts if isinstance(p.get("y"), (int, float))]
        if not numeric_pts:
            reason = f"Chart {idx} ({ch.get('title', 'Untitled')}) contains no numeric points to compare."
            return {"compatible": False, "reason": reason, "summary": reason, "chart_summaries": [], "overlap_rows": []}

        hi = max(numeric_pts, key=lambda p: float(p["y"]))
        lo = min(numeric_pts, key=lambda p: float(p["y"]))
        total = sum(float(p["y"]) for p in numeric_pts)
        avg = total / len(numeric_pts)
        summaries.append(
            {
                "chart_index": idx,
                "title": str(ch.get("title") or f"Chart {idx}"),
                "chart_type": str(ch.get("chart_type") or "bar"),
                "y_label": str(ch.get("y_label") or ch.get("y_column") or "value"),
                "points": len(numeric_pts),
                "highest_label": str(hi["x"]),
                "highest_value": round(float(hi["y"]), 2),
                "lowest_label": str(lo["x"]),
                "lowest_value": round(float(lo["y"]), 2),
                "total": round(total, 2),
                "average": round(avg, 2),
            }
        )
        maps.append({str(p["x"]): float(p["y"]) for p in numeric_pts})

    # Overlap comparison between Chart 1 and Chart 2
    shared_keys = sorted(set(maps[0]) & set(maps[1]))
    overlap_rows: list[dict[str, Any]] = []
    for k in shared_keys[:20]:
        v1 = maps[0][k]
        v2 = maps[1][k]
        diff = round(v2 - v1, 2)
        pct = round(((v2 - v1) / abs(v1)) * 100, 2) if v1 != 0 else None
        overlap_rows.append(
            {
                "category": k,
                "chart_1_value": round(v1, 2),
                "chart_2_value": round(v2, 2),
                "abs_diff": diff,
                "pct_diff": pct,
            }
        )

    s1, s2 = summaries[0], summaries[1]
    total_diff = round(s2["total"] - s1["total"], 2)
    total_pct = round(((s2["total"] - s1["total"]) / abs(s1["total"])) * 100, 2) if s1["total"] != 0 else None
    pct_str = f" ({total_pct:+.2f}%)" if total_pct is not None else ""

    summary = (
        f"Compared '{s1['title']}' (highest: {s1['highest_label']} at {s1['highest_value']:,.2f}, "
        f"lowest: {s1['lowest_label']} at {s1['lowest_value']:,.2f}, total: {s1['total']:,.2f}) "
        f"against '{s2['title']}' (highest: {s2['highest_label']} at {s2['highest_value']:,.2f}, "
        f"lowest: {s2['lowest_label']} at {s2['lowest_value']:,.2f}, total: {s2['total']:,.2f}). "
        f"Overall difference: {total_diff:+,.2f}{pct_str}; {len(overlap_rows)} overlapping category/period point(s)."
    )

    return {
        "compatible": True,
        "reason": None,
        "summary": summary,
        "chart_summaries": summaries,
        "overlap_rows": overlap_rows,
    }
