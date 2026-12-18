"""HTTP API endpoints."""

import pytest

from app.schemas import EXAMPLE_FEATURES

BODY = {"features": EXAMPLE_FEATURES}


def test_health(client):
    j = client.get("/health").json()
    assert j["status"] == "ok" and j["models_ready"] is True


def test_model_info(client):
    j = client.get("/model-info").json()
    assert len(j["features"]) == 30 and j["primary_model"] in j["models"]


def test_model_performance(client):
    r = client.get("/model-performance")
    assert r.status_code == 200
    j = r.json()
    assert j["model_comparison"] and j["second_opinion_evaluation"]
    assert set(j["test"]) == {"logistic_regression", "random_forest", "svm"}
    for m in j["test"].values():
        assert {"accuracy", "precision", "recall", "specificity", "f1", "roc_auc",
                "confusion_matrix", "roc_curve"} <= set(m)


def test_feature_importance(client):
    assert len(client.get("/feature-importance").json()["features"]) == 30
    assert client.get("/feature-importance?model=bad").status_code == 422


def test_predict(client):
    r = client.post("/predict", json=BODY)
    assert r.status_code == 200 and r.json()["predicted_class"] == "Malignant"


def test_compare(client):
    r = client.post("/compare-models", json=BODY)
    assert r.status_code == 200 and len(r.json()["models"]) == 3


def test_explain(client):
    r = client.post("/explain", json={**BODY, "model": "logistic_regression", "top_k": 3})
    assert r.status_code == 200 and len(r.json()["top_contributions"]) == 3


def test_chat(client):
    r = client.post("/chat", json={"message": "What is SHAP?", "history": [
        {"role": "user", "content": "hi"}, {"role": "assistant", "content": "Hello!"}]})
    assert r.status_code == 200 and r.json()["mode"] == "knowledge_base"


def test_report_pdf(client):
    r = client.post("/report", json={**BODY, "sample_id": "TEST-1"})
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf" and r.content.startswith(b"%PDF")
    assert r.headers["content-disposition"] == 'attachment; filename="CancerSense_Report.pdf"'
    assert r.headers["x-sample-id"] == "TEST-1"


@pytest.mark.parametrize("body,field", [
    ({"features": {**EXAMPLE_FEATURES, "area_mean": "1001"}}, "features.area_mean"),
    ({"features": {k: v for k, v in EXAMPLE_FEATURES.items() if k != "radius_mean"}}, "features.radius_mean"),
    ({"features": {**EXAMPLE_FEATURES, "extra": 1.0}}, "features.extra"),
    ({"features": {**EXAMPLE_FEATURES, "area_mean": -5}}, "features.area_mean"),
    ({"features": EXAMPLE_FEATURES, "model": "xgboost"}, "model"),
    ({}, "features"),
])
@pytest.mark.parametrize("path", ["/predict", "/explain", "/report"])
def test_invalid_input_422(client, path, body, field):
    r = client.post(path, json=body)
    assert r.status_code == 422
    j = r.json()
    assert j["error"] == "validation_error" and field in [d["field"] for d in j["details"]]


def test_nan_literal_rejected(client):
    r = client.post("/predict", content=b'{"features": {"area_mean": NaN}}',
                    headers={"content-type": "application/json"})
    assert r.status_code == 422


def test_report_rejects_identifying_sample_id(client):
    assert client.post("/report", json={**BODY, "sample_id": "Jane Doe"}).status_code == 422


def test_chat_validation(client):
    assert client.post("/chat", json={"message": ""}).status_code == 422
    assert client.post("/chat", json={"message": "x" * 2001}).status_code == 422


def test_cors(client):
    ok = client.options("/predict", headers={"Origin": "http://localhost:5173",
                                             "Access-Control-Request-Method": "POST"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = client.options("/predict", headers={"Origin": "http://evil.example",
                                              "Access-Control-Request-Method": "POST"})
    assert bad.headers.get("access-control-allow-origin") is None


def test_server_error_is_structured(client, monkeypatch):
    import app.api.routes as routes
    monkeypatch.setattr(routes, "predict", lambda *a, **k: 1 / 0)
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.post("/predict", json=BODY)
    assert r.status_code == 500 and r.json()["error"] == "internal_error"
