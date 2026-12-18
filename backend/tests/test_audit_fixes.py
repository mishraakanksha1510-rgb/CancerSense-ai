"""Regression tests for the audit fixes: SHAP for all 30 features, impossible-input rejection,
reliability status consistency, and the PDF using the same corrected data."""

import io

import numpy as np
import pytest

from app.config import BASE_FEATURES, FEATURE_NAMES
from app.services.explainability import KERNEL_L1_REG, explain, get_explainer, get_global_importance
from app.services.prediction import InputValidationError, compare_models, predict, validate_features
from app.services.report import build_report

FN_ROW = 73


# ----------------------------------------------------------------------------- SHAP
@pytest.mark.parametrize("model", ["svm", "logistic_regression", "random_forest"])
def test_shap_explains_all_30_features(model, data):
    for idx in data["X_test"].index[:3]:
        e = explain(data["X"].loc[idx].to_dict(), model, top_k=30)
        v = np.array([c["shap_value"] for c in e["all_contributions"]])
        assert v.shape == (30,)
        assert np.isfinite(v).all()
        assert (v == 0).sum() == 0, f"{model}: {(v == 0).sum()} features have exactly zero contribution"
        assert e["base_value"] + v.sum() == pytest.approx(e["model_output"], abs=1e-6)


def test_svm_kernel_explainer_has_no_feature_selection():
    assert KERNEL_L1_REG == 0
    exp = get_explainer("svm")
    assert exp.kind == "KernelExplainer"


def test_svm_base_value_is_expected_value(malignant_sample):
    e = explain(malignant_sample, "svm")
    assert e["base_value"] == pytest.approx(float(np.ravel(get_explainer("svm").explainer.expected_value)[0]))


def test_svm_explanation_is_deterministic(malignant_sample):
    a = explain(malignant_sample, "svm", top_k=30)["all_contributions"]
    b = explain(malignant_sample, "svm", top_k=30)["all_contributions"]
    assert [c["shap_value"] for c in a] == [c["shap_value"] for c in b]


def test_features_pushing_against_prediction_are_kept(data):
    """Row 73 is predicted Benign; some features must still push toward Malignant (positive SHAP)."""
    e = explain(data["X"].loc[FN_ROW].to_dict(), "svm", top_k=30)
    assert e["prediction"]["predicted_class"] == "Benign"
    against = [c for c in e["all_contributions"] if c["direction"] == "toward_malignant"]
    assert len(against) >= 1
    assert all(c["shap_value"] > 0 for c in against)


@pytest.mark.parametrize("model", ["svm", "logistic_regression", "random_forest"])
def test_global_importance_covers_all_30_features(model):
    g = get_global_importance(model)
    assert len(g["features"]) == 30
    assert all(f["mean_abs_shap"] > 0 for f in g["features"])


# ----------------------------------------------------------------------------- input validation
def test_all_dataset_samples_pass_validation(data):
    for _, row in data["X"].iterrows():
        validate_features(row.to_dict())  # must not raise for any of the 569 real samples


def test_impossible_radius_rejected(malignant_sample):
    with pytest.raises(InputValidationError) as e:
        predict({**malignant_sample, "radius_mean": 999999.0})
    fields = {(x["field"], x["type"]) for x in e.value.errors}
    assert ("radius_mean", "inconsistent") in fields and ("radius_worst", "inconsistent") in fields


@pytest.mark.parametrize("base", BASE_FEATURES)
def test_worst_below_mean_rejected_for_every_measurement(base, malignant_sample):
    f = {**malignant_sample, f"{base}_worst": malignant_sample[f"{base}_mean"] * 0.5}
    if f[f"{base}_worst"] == f[f"{base}_mean"]:  # both zero (e.g. concavity) -> make mean positive
        f[f"{base}_mean"] = 0.1
    with pytest.raises(InputValidationError):
        validate_features(f)


@pytest.mark.parametrize("field", ["radius_mean", "perimeter_mean", "area_mean", "radius_worst", "perimeter_worst", "area_worst"])
def test_zero_size_rejected(field, malignant_sample):
    f = {**malignant_sample, field: 0.0}
    with pytest.raises(InputValidationError) as e:
        validate_features(f)
    assert any(x["field"] == field for x in e.value.errors)


def test_zero_concavity_still_allowed(benign_sample):
    f = dict(benign_sample)
    for k in ("concavity_mean", "concavity_se", "concavity_worst", "concave_points_mean", "concave_points_se", "concave_points_worst"):
        f[k] = 0.0
    validate_features(f)


def test_consistent_but_out_of_range_input_is_unreliable(malignant_sample):
    f = {**malignant_sample, "radius_mean": 999999.0, "radius_worst": 999999.0}
    p = predict(f)
    assert p["out_of_distribution"]["is_out_of_distribution"]
    assert p["reliability"]["level"] == "unreliable" and p["reliability"]["show_probability"] is False
    assert compare_models(f)["reliability"]["level"] == "unreliable"


def test_api_rejects_impossible_input(client, malignant_sample):
    r = client.post("/predict", json={"features": {**malignant_sample, "radius_mean": 999999.0}})
    assert r.status_code == 422
    assert {"radius_mean", "radius_worst"} <= {d["field"].replace("features.", "") for d in r.json()["details"]}


def test_model_info_publishes_validation_rules(client):
    rules = client.get("/model-info").json()["validation_rules"]
    assert any("worst" in r for r in rules) and any("> 0" in r for r in rules)


# ----------------------------------------------------------------------------- reliability consistency
def test_no_flags_only_when_no_warnings(data):
    for idx in data["X_test"].index:
        p = predict(data["X"].loc[idx].to_dict())
        rel = p["reliability"]
        if p["warnings"]:
            assert rel["level"] != "no_flags"
        if rel["level"] == "no_flags":
            assert not p["warnings"] and not p["uncertainty"]["is_uncertain"]
        if p["uncertainty"]["is_uncertain"]:
            assert rel["level"] in ("caution", "unreliable")


def test_test_set_usage_is_disclosed(client):
    usage = client.get("/model-performance").json()["test_set_usage"]
    text = " ".join(usage)
    assert "NOT independent evidence" in text and "second-opinion" in text


# ----------------------------------------------------------------------------- PDF report
def _pdf_text(pdf: bytes) -> str:
    """Extract text with pypdf (handles the embedded DejaVu font used for the check/warning glyphs)."""
    from pypdf import PdfReader
    return "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(pdf)).pages)


def test_pdf_uses_corrected_shap_values(malignant_sample):
    pdf, _ = build_report(malignant_sample, "svm", "AUDIT-1")
    text = _pdf_text(pdf)
    top = explain(malignant_sample, "svm", top_k=10)["top_contributions"]
    for c in top:
        assert f"{c['shap_value']:+.4f}" in text, f"PDF missing SHAP value for {c['feature']}"


def test_pdf_withholds_probability_for_ood_input(malignant_sample):
    f = {**malignant_sample, "radius_mean": 999999.0, "radius_worst": 999999.0}
    text = _pdf_text(build_report(f, None, "AUDIT-OOD")[0])
    assert "withheld (unfamiliar input)" in text
    assert "Unfamiliar input" in text and "This input is outside the data the models were trained on." in text
    assert "Do not rely on this result. Ask an expert to review the sample." in text


def test_pdf_layout_and_second_opinion_wording(data):
    pdf, sid = build_report(data["X"].loc[FN_ROW].to_dict(), None, None)
    text = _pdf_text(pdf)
    assert sid.startswith("CS-") and sid in text
    for s in ("Prediction Report", "1. Input", "2. Model results", "3. Reliability checks", "4. What to do next",
              "Second opinion disagrees", "Treat this result as unreliable.",
              "Its measurements look closer to malignant samples than the models suggest.",
              "Research prototype trained on the public WDBC dataset. Not a medical device. Not a diagnosis.",
              "30 of 30 valid"):
        assert s in text, f"PDF missing: {s}"


def test_test_samples_endpoint(client, data):
    j = client.get("/test-samples").json()
    assert j["count"] == len(data["X_test"]) == 114
    rows = {s["dataset_row"]: s for s in j["samples"]}
    assert rows[FN_ROW]["label"] == "malignant"
    assert set(rows) == set(int(i) for i in data["X_test"].index)
    from app.services.test_samples import find_test_sample
    assert find_test_sample(data["X"].loc[FN_ROW].to_dict())["dataset_row"] == FN_ROW
    assert find_test_sample(data["X_train"].iloc[0].to_dict()) is None
