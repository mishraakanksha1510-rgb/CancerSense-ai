"""
Probability calibration (Platt scaling fitted on out-of-fold training scores).

The base pipeline is trained on the full training set. A 1-D logistic map
(Platt scaling) converts its raw decision score into a calibrated probability.
The map is fitted on *out-of-fold* scores from cross-validation on the training
set only, so the test set is never used for calibration.

Because the map is monotonic, the calibrated probability ranks samples exactly
as the base model's score does; SHAP explanations of the base score therefore
describe the same decision that produces the reported probability.
"""

import numpy as np
from sklearn.linear_model import LogisticRegression

_EPS = 1e-6


def raw_scores(estimator, X) -> np.ndarray:
    """Model's raw score for the malignant class (margin or log-odds)."""
    if hasattr(estimator, "decision_function"):
        return np.asarray(estimator.decision_function(X), dtype=float)
    p = np.clip(estimator.predict_proba(X)[:, 1], _EPS, 1 - _EPS)
    return np.log(p / (1 - p))


def fit_platt(scores: np.ndarray, y) -> LogisticRegression:
    platt = LogisticRegression(C=1e6)  # effectively unregularised Platt scaling
    platt.fit(np.asarray(scores).reshape(-1, 1), np.asarray(y))
    return platt


class CalibratedModel:
    """Base sklearn pipeline + Platt calibration map. Picklable with joblib."""

    def __init__(self, base, platt: LogisticRegression, name: str):
        self.base = base
        self.platt = platt
        self.name = name
        self.classes_ = np.array([0, 1])

    def raw_score(self, X) -> np.ndarray:
        return raw_scores(self.base, X)

    def predict_proba(self, X) -> np.ndarray:
        return self.platt.predict_proba(self.raw_score(X).reshape(-1, 1))

    def predict(self, X, threshold: float = 0.5) -> np.ndarray:
        return (self.predict_proba(X)[:, 1] >= threshold).astype(int)
