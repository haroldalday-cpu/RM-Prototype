"""ML method for progress analytics (PRD F8).

Random forest regression of the next session's % correct from the features
built by the Next.js app (src/lib/analytics/features.ts). The service is
stateless: each request carries its training rows, so no child data is kept
here. Rows hold numbers only, never identifiers.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.ensemble import RandomForestRegressor

# Same names, same order as FEATURE_NAMES in src/lib/analytics/features.ts.
FEATURE_NAMES: tuple[str, ...] = (
    "current_stage",
    "sessions_so_far",
    "sessions_per_week",
    "last_percent_correct",
    "recent_pct_correct",
    "recent_pct_distortion",
    "recent_pct_compensatory",
    "recent_pct_substitution",
    "recent_pct_omission",
)

MODEL_NAME = "random_forest"
DEFAULT_MIN_ROWS = 30


class NotEnoughData(ValueError):
    """Too few training rows for the model to be used."""


@dataclass(frozen=True)
class Prediction:
    predicted_next: float
    spread: float
    confidence: str
    training_rows: int


def to_matrix(rows: list[dict[str, float]]) -> np.ndarray:
    return np.array([[float(r[name]) for name in FEATURE_NAMES] for r in rows], dtype=float)


def confidence_from_spread(spread: float) -> str:
    """Spread is the standard deviation of the trees' predictions, in % points."""
    if spread <= 8:
        return "high"
    if spread <= 15:
        return "moderate"
    return "low"


def train_and_predict(
    rows: list[dict[str, float]],
    targets: list[float],
    query: dict[str, float],
    min_rows: int = DEFAULT_MIN_ROWS,
    seed: int = 0,
) -> Prediction:
    if len(rows) != len(targets):
        raise ValueError("rows and targets differ in length")
    if len(rows) < min_rows:
        raise NotEnoughData(f"{len(rows)} training rows; at least {min_rows} needed")

    x = to_matrix(rows)
    y = np.clip(np.array(targets, dtype=float), 0, 100)
    model = RandomForestRegressor(
        n_estimators=200, min_samples_leaf=2, random_state=seed, n_jobs=1
    )
    model.fit(x, y)

    q = to_matrix([query])
    per_tree = np.array([tree.predict(q)[0] for tree in model.estimators_])
    predicted = float(np.clip(model.predict(q)[0], 0, 100))
    spread = float(per_tree.std())
    return Prediction(
        predicted_next=round(predicted, 1),
        spread=round(spread, 1),
        confidence=confidence_from_spread(spread),
        training_rows=len(rows),
    )
