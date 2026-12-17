"""FastAPI routes for Workflow Studio (prebuilt + custom), execution traces, and Saved Prompts."""

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import AuthenticatedUser, get_authorized_dataset, get_current_user, require_writer
from app.chat_store import chat_store
from app.services.workflow_engine import (
    ALLOWED_STEP_TYPES,
    BUILTIN_PROMPT_TEMPLATES,
    MAX_WORKFLOW_STEPS,
    PREBUILT_WORKFLOWS,
    WorkflowStepDef,
    execute_workflow_steps,
)

router = APIRouter(tags=["workflows-and-prompts"])


class WorkflowSaveRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = Field(default="", max_length=400)
    steps: list[WorkflowStepDef] = Field(..., min_length=1, max_length=MAX_WORKFLOW_STEPS)


class WorkflowRunRequest(BaseModel):
    dataset_id: str
    secondary_dataset_id: Optional[str] = None
    metric_override: Optional[str] = None
    category_override: Optional[str] = None


class SavedPromptRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=100)
    prompt_text: str = Field(..., min_length=1, max_length=500)
    category: str = Field(default="general", max_length=40)


@router.get("/api/workflows")
def list_workflows(user: AuthenticatedUser = Depends(get_current_user)) -> dict[str, Any]:
    return {
        "prebuilt": PREBUILT_WORKFLOWS,
        "custom": chat_store.list_workflows(user.user_id),
        "allowed_step_types": sorted(ALLOWED_STEP_TYPES),
    }


@router.post("/api/workflows")
def create_custom_workflow(
    body: WorkflowSaveRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    steps_dicts = [s.model_dump() for s in body.steps]
    wf = chat_store.create_workflow(user.user_id, body.name, body.description, steps_dicts)
    chat_store.record_audit_event(user.user_id, "create_workflow", target=wf["workflow_id"], detail=wf["name"])
    return wf


@router.put("/api/workflows/{workflow_id}")
def update_custom_workflow(
    workflow_id: str,
    body: WorkflowSaveRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    try:
        return chat_store.update_workflow(
            user.user_id, workflow_id, body.name, body.description, [s.model_dump() for s in body.steps]
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/api/workflows/{workflow_id}")
def delete_custom_workflow(
    workflow_id: str,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, str]:
    try:
        chat_store.delete_workflow(user.user_id, workflow_id)
        return {"status": "deleted", "workflow_id": workflow_id}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/workflows/{workflow_id}/run")
def run_workflow(
    workflow_id: str,
    body: WorkflowRunRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    # Enforce read authorization on primary & optional secondary dataset
    entry = get_authorized_dataset(user, body.dataset_id, write=False)
    sec_entry = (
        get_authorized_dataset(user, body.secondary_dataset_id, write=False)
        if body.secondary_dataset_id
        else None
    )

    prebuilt = next((w for w in PREBUILT_WORKFLOWS if w["workflow_id"] == workflow_id), None)
    if prebuilt:
        wf_name = prebuilt["name"]
        steps = [WorkflowStepDef(**s) for s in prebuilt["steps"]]
    else:
        try:
            custom = chat_store.get_workflow(user.user_id, workflow_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        wf_name = custom["name"]
        steps = [WorkflowStepDef(**s) for s in custom["steps"]]

    # Viewers cannot run data-cleaning workflows
    if user.role == "viewer" and any(s.type == "cleaning_preview" for s in steps):
        raise HTTPException(status_code=403, detail="Viewer role cannot run cleaning workflows.")

    res = execute_workflow_steps(
        entry.df,
        entry.profile,
        wf_name,
        steps,
        secondary_df=sec_entry.df if sec_entry else None,
        secondary_profile=sec_entry.profile if sec_entry else None,
        metric_override=body.metric_override,
        category_override=body.category_override,
    )
    run_record = chat_store.record_workflow_run(
        owner_id=user.user_id,
        workflow_id=workflow_id,
        workflow_name=wf_name,
        dataset_id=entry.dataset_id,
        dataset_filename=entry.filename,
        status=res["status"],
        trace=res["trace"],
        summary=res["summary"],
        llm_calls=res["llm_calls"],
        tokens_used=res["tokens_used"],
        duration_ms=res["duration_ms"],
    )
    return {**res, "run_id": run_record["run_id"], "workflow_name": wf_name}


@router.get("/api/workflows/runs")
def list_workflow_runs(user: AuthenticatedUser = Depends(get_current_user)) -> dict[str, Any]:
    return {"runs": chat_store.list_workflow_runs(user.user_id)}


@router.get("/api/prompts")
def list_prompts(user: AuthenticatedUser = Depends(get_current_user)) -> dict[str, Any]:
    return {
        "templates": BUILTIN_PROMPT_TEMPLATES,
        "saved": chat_store.list_saved_prompts(user.user_id),
    }


@router.post("/api/prompts")
def create_prompt(
    body: SavedPromptRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    return chat_store.create_saved_prompt(user.user_id, body.title, body.prompt_text, body.category)


@router.put("/api/prompts/{prompt_id}")
def update_prompt(
    prompt_id: str,
    body: SavedPromptRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    try:
        return chat_store.update_saved_prompt(
            user.user_id, prompt_id, body.title, body.prompt_text, body.category
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/api/prompts/{prompt_id}")
def delete_prompt(
    prompt_id: str,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, str]:
    try:
        chat_store.delete_saved_prompt(user.user_id, prompt_id)
        return {"status": "deleted", "prompt_id": prompt_id}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
