"""Progress analytics service (PRD F8). Called only by the Next.js server.

Run locally:  .venv/Scripts/python -m uvicorn app.main:app --port 8000
"""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .model import FEATURE_NAMES, MODEL_NAME, NotEnoughData, train_and_predict

app = FastAPI(title="Progress analytics", version="1.0.0")


class Features(BaseModel):
    """One feature row. Extra fields are refused so no identifier can slip in."""

    model_config = ConfigDict(extra="forbid")

    current_stage: float = Field(ge=1, le=4)
    sessions_so_far: float = Field(ge=1)
    sessions_per_week: float = Field(ge=0)
    last_percent_correct: float = Field(ge=0, le=100)
    recent_pct_correct: float = Field(ge=0, le=100)
    recent_pct_distortion: float = Field(ge=0, le=100)
    recent_pct_compensatory: float = Field(ge=0, le=100)
    recent_pct_substitution: float = Field(ge=0, le=100)
    recent_pct_omission: float = Field(ge=0, le=100)


class TrainingRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    features: Features
    target: float = Field(ge=0, le=100)


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rows: list[TrainingRow] = Field(max_length=100_000)
    query: Features
    min_rows: int = Field(default=30, ge=5)


class PredictResponse(BaseModel):
    model: str
    predicted_next: float
    spread: float
    confidence: str
    training_rows: int


@app.get("/health")
def health() -> dict[str, object]:
    return {"status": "ok", "model": MODEL_NAME, "features": list(FEATURE_NAMES)}


@app.post("/predict", response_model=PredictResponse)
def predict(req: PredictRequest) -> PredictResponse:
    try:
        result = train_and_predict(
            rows=[r.features.model_dump() for r in req.rows],
            targets=[r.target for r in req.rows],
            query=req.query.model_dump(),
            min_rows=req.min_rows,
        )
    except NotEnoughData as e:
        # 422 tells the app to fall back to the trend method.
        raise HTTPException(status_code=422, detail=str(e)) from e
    return PredictResponse(
        model=MODEL_NAME,
        predicted_next=result.predicted_next,
        spread=result.spread,
        confidence=result.confidence,
        training_rows=result.training_rows,
    )
