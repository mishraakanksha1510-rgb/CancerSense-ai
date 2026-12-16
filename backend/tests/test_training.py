"""Model training components and saved-artifact integrity."""

import json

import numpy as np
import pytest
from sklearn.metrics import roc_auc_score

from app.config import MODELS_DIR
from app.services.model_training import (
    build_candidates, choose_uncertainty_band, fit_calibrated, select_primary,
)
from app.services.prediction import get_registry


def test_pipelines_scale_only_where_needed():
    c = build_candidates()
    assert "scaler" in c["logistic_regression"][0].named_steps
    assert "scaler" in c["svm"][0].named_steps
    assert "scaler" not in c["random_forest"][0].named_steps


def test_saved_scaler_fitted_on_training_data_only(data):
    """Leakage check: the scaler inside the saved pipeline must match training-set statistics."""
    scaler = get_registry().models["logistic_regression"].base.named_steps["scaler"]
    assert np.allclose(scaler.mean_, data["X_train"].mean().to_numpy())
    assert not np.allclose(scaler.mean_, data["X"].mean().to_numpy())


def test_calibrated_model_outputs_valid_probabilities(data):
    pipe, _ = build_candidates()["logistic_regression"]
    model, oof = fit_calibrated("logistic_regression", pipe, data["X_train"], data["y_train"])
    p = model.predict_proba(data["X_test"])
    assert p.shape == (114, 2)
    assert np.allclose(p.sum(axis=1), 1)
    assert ((oof >= 0) & (oof <= 1)).all() and len(oof) == 455
    assert roc_auc_score(data["y_test"], p[:, 1]) > 0.95


def test_select_primary_prefers_recall_among_top_auc():
    def r(auc, rec, spec):
        return {"roc_auc": {"mean": auc}, "recall": {"mean": rec}, "specificity": {"mean": spec}}
    name, _ = select_primary({"a": r(0.99, 0.90, 0.99), "b": r(0.985, 0.95, 0.97), "c": r(0.95, 0.99, 0.99)})
    assert name == "b"  # c has best recall but is outside the AUC tolerance


def test_uncertainty_band_meets_target():
    rng = np.random.default_rng(0)
    y = rng.integers(0, 2, 500)
    p = np.clip(y * 0.7 + rng.normal(0.15, 0.2, 500), 0, 1)
    band = choose_uncertainty_band(p, y, max_error=0.05)
    confident = np.abs(p - 0.5) >= band["half_width"]
    assert ((p[confident] >= 0.5).astype(int) != y[confident]).mean() <= 0.05


@pytest.mark.parametrize("name", ["logistic_regression", "random_forest", "svm"])
def test_reported_test_metrics_are_reproducible(name, data):
    """Metrics in metrics.json must equal a fresh evaluation of the saved model on the test set."""
    saved = json.loads((MODELS_DIR / "metrics.json").read_text())["test"][name]
    model = get_registry().models[name]
    p = model.predict_proba(data["X_test"])[:, 1]
    pred = (p >= 0.5).astype(int)
    y = data["y_test"].to_numpy()
    assert saved["accuracy"] == pytest.approx((pred == y).mean())
    assert saved["roc_auc"] == pytest.approx(roc_auc_score(y, p))
    assert saved["false_negatives"] == int(((pred == 0) & (y == 1)).sum())
