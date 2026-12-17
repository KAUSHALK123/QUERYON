"""Phase 2 tests: deterministic NLP, RapidFuzz matching, SQL safety, LLM fallback, and evaluation."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
SAMPLE_DIR = PROJECT_ROOT / "sample_data"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.nlp.cache import query_cache  # noqa: E402
from app.nlp.llm_provider import LLMPlanResult, LLMUnavailableError  # noqa: E402
from app.nlp.query_plan import QueryPlan  # noqa: E402
from app.nlp.query_validator import PlanValidationError, validate_query_plan  # noqa: E402
from app.nlp.router import answer_question, usage_tracker  # noqa: E402
from app.services.profiler import profile_dataframe  # noqa: E402
from app.session_store import session_store  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_state():
    usage_tracker.reset()
    query_cache.clear()
    yield
    session_store.clear_session("p2-session-a")
    session_store.clear_session("p2-session-b")


def _load_sales(session_id: str = "p2-session-a") -> str:
    resp = client.post(
        "/api/datasets/samples/sales_data.csv",
        headers={"X-Session-ID": session_id},
    )
    assert resp.status_code == 200
    return resp.json()["dataset_id"]


def _load_students(session_id: str = "p2-session-a") -> str:
    resp = client.post(
        "/api/datasets/samples/student_performance.csv",
        headers={"X-Session-ID": session_id},
    )
    assert resp.status_code == 200
    return resp.json()["dataset_id"]


def test_pdf_six_example_questions_deterministic():
    ds_id = _load_sales()

    # 1. Which region generated the highest revenue?
    r1 = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "Which region generated the highest revenue?"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r1["route"] == "deterministic"
    assert r1["llm_called"] is False
    assert r1["rows"][0]["region"] == "North"
    assert r1["rows"][0]["aggregated_value"] == 47100.0
    assert "GROUP BY" in r1["sql"]

    # 2. Show monthly sales trends
    r2 = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "Show monthly sales trends"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r2["route"] == "deterministic"
    assert len(r2["rows"]) == 4
    assert r2["chart"]["chart_type"] == "line"

    # 3. Which products are underperforming? -> clarification (revenue vs profit)
    r3 = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "Which products are underperforming?"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r3["route"] == "clarification"
    assert len(r3["clarification_options"]) >= 2

    # 4. What are the top five customers?
    r4 = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What are the top five customers by revenue?"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r4["route"] == "deterministic"
    assert len(r4["rows"]) == 5
    assert r4["rows"][0]["customer"] == "Omega Corp"
    assert r4["rows"][0]["aggregated_value"] == 45000.0

    # 5. Detect anomalies in the dataset
    r5 = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "Detect anomalies in the dataset"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r5["route"] == "deterministic"
    assert any(row["column"] == "revenue" and row["value"] == 45000.0 for row in r5["rows"])

    # 6. Check usage tracker (0 LLM calls)
    usage = client.get("/api/datasets/nlp/usage").json()
    assert usage["llm_calls"] == 0
    assert usage["deterministic_count"] == 4


def test_fuzzy_misspelling_synonyms_filters_and_other_datasets():
    ds_id = _load_sales()

    # Misspelled column "revnue" -> RapidFuzz matches "revenue"
    r_fuzzy = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What is the total revnue?"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r_fuzzy["route"] == "deterministic"
    assert r_fuzzy["rows"][0]["aggregated_value"] == 55390.0

    # Filter: "What is the total revenue for region North?"
    r_filter = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What is the total revenue for region North?"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r_filter["route"] == "deterministic"
    assert r_filter["rows"][0]["aggregated_value"] == 47100.0
    assert r_filter["sql_params"] == ["North"]

    # Student dataset: "Show average marks by subject"
    s_id = _load_students()
    r_stu = client.post(
        f"/api/datasets/{s_id}/query",
        json={"question": "Show average marks by subject"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r_stu["route"] == "deterministic"
    assert len(r_stu["rows"]) == 3


def test_ambiguous_column_triggers_clarification():
    df = pd.DataFrame({"region": ["North", "South"], "gross_revenue": [100, 200], "net_revenue": [80, 150]})
    profile = profile_dataframe("ds_amb", "amb.csv", 100, df, "2026-01-01T00:00:00Z")
    res = answer_question(df, profile, "What is the total revenue?")
    assert res.route == "clarification"
    assert "gross_revenue" in res.clarification_options
    assert "net_revenue" in res.clarification_options


def test_sql_injection_and_invalid_column_type_rejection():
    ds_id = _load_sales()
    # SQL injection attempt in question
    r_inj = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What is the total revenue where region = 'North; DROP TABLE dataset;'"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    # Either safely parameterized (0 matching rows) or unsupported, never executes DROP TABLE
    assert r_inj["route"] in ("deterministic", "unsupported")

    # Verify dataset is still intact
    r_count = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "How many records are there?"},
        headers={"X-Session-ID": "p2-session-a"},
    ).json()
    assert r_count["rows"][0]["aggregated_value"] == 15

    # Invalid aggregation on categorical column via validator
    df = pd.DataFrame({"region": ["North", "South"], "revenue": [100, 200]})
    profile = profile_dataframe("ds_val", "val.csv", 50, df, "2026-01-01T00:00:00Z")
    with pytest.raises(PlanValidationError):
        validate_query_plan(
            QueryPlan(analysis_type="aggregation", metric="region", aggregation="sum"),
            profile,
        )


def test_session_isolation_for_nl_query():
    ds_id = _load_sales("p2-session-a")
    resp = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What is the total revenue?"},
        headers={"X-Session-ID": "p2-session-b"},
    )
    assert resp.status_code == 404


def test_llm_fallback_mocked_and_unavailable():
    df = pd.DataFrame({"region": ["North", "South"], "revenue": [1000, 2000]})
    profile = profile_dataframe("ds_llm", "llm.csv", 50, df, "2026-01-01T00:00:00Z")

    class MockLLMProvider:
        def plan_query(self, question: str, prof):
            return LLMPlanResult(
                plan=QueryPlan(
                    analysis_type="aggregation",
                    metric="revenue",
                    aggregation="sum",
                    group_by=["region"],
                ),
                prompt_tokens=120,
                completion_tokens=45,
            )

    # Complex phrasing that deterministic parser hands off
    res = answer_question(
        df,
        profile,
        "Compare the combined financial performance across territories",
        llm_provider=MockLLMProvider(),
    )
    assert res.route == "llm"
    assert res.llm_called is True
    assert res.tokens_used == 165
    assert len(res.rows) == 2

    class UnavailableProvider:
        def plan_query(self, question: str, prof):
            raise LLMUnavailableError("No API key configured.")

    res_unavail = answer_question(
        df,
        profile,
        "Compare the combined financial performance across territories",
        llm_provider=UnavailableProvider(),
    )
    assert res_unavail.route == "unsupported"
    assert res_unavail.llm_called is False
    assert "No API key" in res_unavail.answer
