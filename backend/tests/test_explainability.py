"""SHAP explanations."""

import pytest

from app.config import FEATURE_NAMES
from app.services.explainability import explain, get_global_importance
from app.services.prediction import get_registry, validate_features

EXPECTED = {"logistic_regression": "LinearExplainer", "random_forest": "TreeExplainer", "svm": "KernelExplainer"}


@pytest.mark.parametrize("model", list(EXPECTED))
def test_explainer_type_and_additivity(model, malignant_sample):
    e = explain(malignant_sample, model)
    assert e["explainer"] == EXPECTED[model]
    total = e["base_value"] + sum(c["shap_value"] for c in e["all_contributions"])
    assert total == pytest.approx(e["model_output"], abs=1e-6)


@pytest.mark.parametrize("model", list(EXPECTED))
def test_explanation_matches_actual_model_output(model, benign_sample):
    """The explained output is the saved model's own raw score, and it agrees with the prediction."""
    e = explain(benign_sample, model)
    m = get_registry().models[model]
    X = validate_features(benign_sample)
    p = m.predict_proba(X)[0, 1]
    assert e["prediction"]["probability_malignant"] == pytest.approx(p)
    if model != "random_forest":
        assert e["model_output"] == pytest.approx(float(m.raw_score(X)[0]))


def test_contributions_structure(malignant_sample):
    e = explain(malignant_sample, top_k=5)
    assert len(e["top_contributions"]) == 5 and len(e["all_contributions"]) == 30
    assert {c["feature"] for c in e["all_contributions"]} == set(FEATURE_NAMES)
    abs_vals = [c["abs_shap_value"] for c in e["all_contributions"]]
    assert abs_vals == sorted(abs_vals, reverse=True)
    for c in e["all_contributions"]:
        expected = "toward_malignant" if c["shap_value"] > 0 else "toward_benign" if c["shap_value"] < 0 else "neutral"
        assert c["direction"] == expected
    assert len(e["chart"]["labels"]) == len(e["chart"]["values"]) == 5
    assert any("cause" in n for n in e["interpretation_notes"])


def test_global_importance():
    g = get_global_importance("random_forest")
    assert len(g["features"]) == 30
    vals = [f["mean_abs_shap"] for f in g["features"]]
    assert vals == sorted(vals, reverse=True) and vals[0] > 0
