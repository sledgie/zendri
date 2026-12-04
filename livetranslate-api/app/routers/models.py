from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from .. import model_store
from ..auth import User, current_user
from ..hub import hub
from ..speech import engine

router = APIRouter(tags=["models"])


def _spec(model_id: str) -> model_store.ModelSpec:
    spec = model_store.BY_ID.get(model_id)
    if not spec:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown model")
    return spec


@router.get("/api/models")
async def list_models(_user: User = Depends(current_user)) -> dict:
    return {
        "engine": {"state": engine.status.state, "device": engine.status.device, "message": engine.status.message},
        "models": [model_store.describe(m) for m in model_store.CATALOG],
    }


@router.post("/api/models/{model_id}/install", status_code=202)
async def install_model(model_id: str, _user: User = Depends(current_user)) -> dict:
    """Any signed-in family member may install (the models are shared by everyone)."""
    return await model_store.install(_spec(model_id))


@router.delete("/api/models/{model_id}")
async def remove_model(model_id: str, _user: User = Depends(current_user)) -> dict:
    if hub.active_translation_sessions():
        raise HTTPException(status.HTTP_409_CONFLICT, "Stop the running translation sessions first")
    try:
        return model_store.remove(_spec(model_id))
    except RuntimeError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc


@router.post("/api/models/warmup")
async def warmup(_user: User = Depends(current_user)) -> dict:
    """Loads the models now (otherwise they load when the first session starts)."""
    st = await engine.ensure_loaded()
    return {"state": st.state, "device": st.device, "message": st.message}
