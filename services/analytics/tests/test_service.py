import random

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.model import (
    FEATURE_NAMES,
    NotEnoughData,
    confidence_from_spread,
    train_and_predict,
)

client = TestClient(app)


def row(last: float, sessions: int = 4, stage: int = 1) -> dict[str, float]:
    return {
        "current_stage": stage,
        "sessions_so_far": sessions,
        "sessions_per_week": 1.0,
        "last_percent_correct": last,
        "recent_pct_correct": last,
        "recent_pct_distortion": 100 - last,
        "recent_pct_compensatory": 0,
        "recent_pct_substitution": 0,
        "recent_pct_omission": 0,
    }


def dataset(n: int = 60, seed: int = 1) -> tuple[list[dict[str, float]], list[float]]:
    """Next session = last session + 5, with a little noise."""
    rng = random.Random(seed)
    rows, targets = [], []
    for _ in range(n):
        last = rng.uniform(10, 85)
        rows.append(row(last, sessions=rng.randint(1, 10)))
        targets.append(min(100.0, last + 5 + rng.uniform(-2, 2)))
    return rows, targets


def test_feature_names_match_the_app() -> None:
    # Keep in step with FEATURE_NAMES in src/lib/analytics/features.ts.
    assert FEATURE_NAMES[:4] == (
        "current_stage",
        "sessions_so_far",
        "sessions_per_week",
        "last_percent_correct",
    )
    assert len(FEATURE_NAMES) == 9


def test_learns_a_simple_relationship() -> None:
    rows, targets = dataset()
    p = train_and_predict(rows, targets, row(50), min_rows=30)
    assert 48 <= p.predicted_next <= 62
    assert p.training_rows == 60
    assert p.confidence in {"high", "moderate", "low"}


def test_is_deterministic() -> None:
    rows, targets = dataset()
    a = train_and_predict(rows, targets, row(40))
    b = train_and_predict(rows, targets, row(40))
    assert a == b


def test_refuses_too_few_rows() -> None:
    rows, targets = dataset(n=10)
    with pytest.raises(NotEnoughData):
        train_and_predict(rows, targets, row(40), min_rows=30)


def test_prediction_stays_within_0_to_100() -> None:
    rows = [row(95)] * 40
    p = train_and_predict(rows, [100.0] * 40, row(99))
    assert 0 <= p.predicted_next <= 100


def test_confidence_bands() -> None:
    assert confidence_from_spread(3) == "high"
    assert confidence_from_spread(12) == "moderate"
    assert confidence_from_spread(30) == "low"


def test_health() -> None:
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["model"] == "random_forest"


def test_predict_endpoint() -> None:
    rows, targets = dataset()
    body = {
        "rows": [{"features": f, "target": t} for f, t in zip(rows, targets)],
        "query": row(50),
        "min_rows": 30,
    }
    r = client.post("/predict", json=body)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["model"] == "random_forest"
    assert 0 <= data["predicted_next"] <= 100


def test_predict_endpoint_says_when_data_is_short() -> None:
    rows, targets = dataset(n=6)
    body = {
        "rows": [{"features": f, "target": t} for f, t in zip(rows, targets)],
        "query": row(50),
    }
    r = client.post("/predict", json=body)
    assert r.status_code == 422
    assert "training rows" in r.json()["detail"]


def test_rejects_identifiers_and_bad_values() -> None:
    with_alias = {**row(50), "alias_code": "C-0001"}
    r = client.post("/predict", json={"rows": [], "query": with_alias})
    assert r.status_code == 422
    r = client.post("/predict", json={"rows": [], "query": {**row(50), "last_percent_correct": 140}})
    assert r.status_code == 422
