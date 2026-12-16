"""Second-opinion class-consistency check and the training-only analyses behind it."""

import json

import numpy as np
import pytest

from app.config import MODELS_DIR
from app.services.class_check import ClassGeometry
from app.services.prediction import compare_models, get_registry, predict

FN_ROW = 73  # dataset row of the malignant test sample all models predict Benign (see analysis/)


@pytest.fixture(scope="module")
def fn_sample(data):
    assert FN_ROW in data["X_test"].index and data["y"].loc[FN_ROW] == 1
    return data["X"].loc[FN_ROW].to_dict()


def test_known_false_negative_is_still_misclassified(fn_sample):
    """The check must not alter predictions: the sample stays a (documented) false negative."""
    r = compare_models(fn_sample)
    assert all(m["predicted_class"] == "Benign" for m in r["models"])


def test_known_false_negative_now_warned(fn_sample):
    p = predict(fn_sample)
    assert p["class_consistency"]["available"] and p["class_consistency"]["agrees_with_prediction"] is False
    assert p["class_consistency"]["closer_class"] == "Malignant"
    assert any("SECOND OPINION DISAGREES" in w for w in p["warnings"])
    assert any("SECOND OPINION DISAGREES" in w for w in compare_models(fn_sample)["warnings"])


def test_typical_samples_agree(benign_sample, malignant_sample):
    assert predict(benign_sample)["class_consistency"]["agrees_with_prediction"] is True
    assert predict(malignant_sample)["class_consistency"]["agrees_with_prediction"] is True


def test_geometry_fitted_on_training_data_only(data):
    g = get_registry().class_geometry
    assert len(g.y) == 455
    assert np.allclose(g.mu, data["X_train"].mean().to_numpy())


def test_class_distance_matches_definition(data):
    g = ClassGeometry(data["X_train"].to_numpy(), data["y_train"].to_numpy())
    x = data["X_test"].iloc[:3].to_numpy()
    d = g.class_distance(x, [0, 0, 0])
    mu, P = g.cls[0]
    z = (x - g.mu) / g.sd - mu
    assert np.allclose(d, np.sqrt(np.einsum("ij,jk,ik->i", z, P, z)))


def test_warning_adopted_on_training_evidence_only():
    ev = json.loads((MODELS_DIR / "warning_evaluation.json").read_text())
    s = ev["results"][ev["chosen"]]["oof_train"]
    c = ev["criteria"]
    assert ev["chosen"] == "C_posthoc_generative_disagreement"
    assert s["error_capture"] >= c["min_error_capture"]
    assert s["correct_flag_rate"] <= c["max_correct_flag_rate"]
    assert s["ratio"] >= c["min_error_rate_ratio"]


def test_model_comparison_artifact():
    c = json.loads((MODELS_DIR / "model_comparison.json").read_text())
    assert {"logistic_regression", "svm", "random_forest"} <= set(c["cv"])
    for k in ("recall", "specificity", "roc_auc", "pr_auc", "brier"):
        assert k in c["paired_svm_minus_lr"]


def test_api_exposes_class_consistency(client, fn_sample):
    j = client.post("/predict", json={"features": fn_sample}).json()
    assert j["class_consistency"]["agrees_with_prediction"] is False
    j = client.post("/compare-models", json={"features": fn_sample}).json()
    assert j["class_consistency"]["closer_class"] == "Malignant"


def test_documented_false_alarm_rate(data):
    """README/report state: flags all 3 test errors and 11 of 111 correct test predictions (all benign)."""
    reg = get_registry()
    m = reg.models[reg.primary]
    X, yt = data["X_test"], data["y_test"].to_numpy()
    pred = m.predict(X)
    g = reg.class_geometry
    Xn = X.to_numpy(float)
    flag = g.class_distance(Xn, 1 - pred) < g.class_distance(Xn, pred)
    correct = pred == yt
    assert flag[~correct].sum() == (~correct).sum() == 3
    assert flag[correct].sum() == 11 and correct.sum() == 111
    assert (yt[correct & flag] == 0).all()


def test_chatbot_explains_second_opinion():
    from app.services.chatbot import chat
    r = chat("why did I get a second opinion disagrees warning?")
    assert r["matched_topics"][0] == "second_opinion"
