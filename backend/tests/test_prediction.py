"""Prediction, input validation, OOD, uncertainty and model comparison."""

import math

import numpy as np
import pytest

from app.config import FEATURE_NAMES
from app.services.prediction import InputValidationError, compare_models, get_registry, predict


def test_predict_benign_and_malignant(benign_sample, malignant_sample):
    b, m = predict(benign_sample), predict(malignant_sample)
    assert b["predicted_class"] == "Benign" and m["predicted_class"] == "Malignant"
    for r in (b, m):
        assert math.isclose(r["probability"]["malignant"] + r["probability"]["benign"], 1)
        assert r["probability"]["calibrated"] is True
        assert r["disclaimer"]


@pytest.mark.parametrize("model", ["logistic_regression", "random_forest", "svm"])
def test_predict_each_model(model, malignant_sample):
    assert predict(malignant_sample, model)["model"] == model


def test_uncertainty_flag_matches_band(data):
    reg = get_registry()
    band = reg.metadata["models"][reg.primary]["uncertainty_band"]
    for _, row in data["X_test"].iloc[:30].iterrows():
        r = predict(row.to_dict())
        p = r["probability"]["malignant"]
        assert r["uncertainty"]["is_uncertain"] == (band["lower"] < p < band["upper"])


def test_uncertain_sample_gets_warning(data):
    reg = get_registry()
    p = reg.models[reg.primary].predict_proba(data["X_test"])[:, 1]
    band = reg.metadata["models"][reg.primary]["uncertainty_band"]
    idx = np.where((p > band["lower"]) & (p < band["upper"]))[0]
    assert len(idx) > 0
    r = predict(data["X_test"].iloc[int(idx[0])].to_dict())
    assert r["uncertainty"]["status"] == "uncertain_abstain"
    assert any("UNCERTAIN" in w for w in r["warnings"])


def test_ood_detected(benign_sample):
    # Scale mean AND worst so the input stays internally consistent (worst >= mean) but leaves the training range.
    f = {**benign_sample, "radius_mean": benign_sample["radius_mean"] * 3,
         "radius_worst": benign_sample["radius_worst"] * 3}
    r = predict(f)
    assert r["out_of_distribution"]["is_out_of_distribution"]
    assert "radius_mean" in [o["feature"] for o in r["out_of_distribution"]["features_outside_training_range"]]
    assert any("OUT-OF-DISTRIBUTION" in w for w in r["warnings"])


def test_in_distribution_sample_not_flagged(data):
    assert not predict(data["X_train"].iloc[0].to_dict())["out_of_distribution"]["features_outside_training_range"]


@pytest.mark.parametrize("change,err_type", [
    ({"area_mean": "abc"}, "invalid_type"),
    ({"area_mean": None}, "invalid_type"),
    ({"area_mean": True}, "invalid_type"),
    ({"area_mean": float("nan")}, "non_finite"),
    ({"area_mean": float("inf")}, "non_finite"),
    ({"area_mean": -1.0}, "negative"),
    ({"patient_name": 1.0}, "unexpected"),
])
def test_invalid_values_rejected(benign_sample, change, err_type):
    with pytest.raises(InputValidationError) as e:
        predict({**benign_sample, **change})
    assert err_type in [x["type"] for x in e.value.errors]


def test_missing_features_rejected(benign_sample):
    f = {k: v for k, v in benign_sample.items() if k not in ("radius_mean", "symmetry_worst")}
    with pytest.raises(InputValidationError) as e:
        predict(f)
    assert {x["field"] for x in e.value.errors if x["type"] == "missing"} == {"radius_mean", "symmetry_worst"}


def test_non_dict_and_unknown_model_rejected(benign_sample):
    with pytest.raises(InputValidationError):
        predict(list(benign_sample.values()))
    with pytest.raises(InputValidationError):
        predict(benign_sample, "xgboost")


def test_compare_agreement(malignant_sample):
    r = compare_models(malignant_sample)
    assert len(r["models"]) == 3
    assert r["agreement"]["all_agree"] and r["agreement"]["consensus_class"] == "Malignant"
    assert "does not prove correctness" in r["agreement"]["note"]


def test_compare_disagreement_warns(data):
    reg = get_registry()
    preds = np.vstack([m.predict(data["X_test"]) for m in reg.models.values()])
    idx = np.where(preds.min(axis=0) != preds.max(axis=0))[0]
    assert len(idx) > 0, "expected at least one test sample where models disagree"
    r = compare_models(data["X_test"].iloc[int(idx[0])].to_dict())
    assert r["agreement"]["status"] == "disagree" and r["agreement"]["consensus_class"] is None
    assert any("DISAGREE" in w for w in r["warnings"])


def test_feature_order_independent_of_dict_order(benign_sample):
    shuffled = {k: benign_sample[k] for k in reversed(FEATURE_NAMES)}
    assert predict(shuffled)["probability"]["malignant"] == predict(benign_sample)["probability"]["malignant"]
