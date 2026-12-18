"""Tests for the fix/demo-parity changes: streaming assistant, rate limit, image flag, CORS previews, CV design."""

import json
import logging

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import assistant, image_research

CTX = {
    "primary_model": "SVM", "reliability": "unreliable",
    "model_probabilities": [{"model": "SVM", "label": "97% benign-like", "probability_malignant": 0.03}],
    "checks_fired": [{"id": "second", "title": "Second opinion disagrees",
                      "message": "Treat this result as unreliable. Its measurements look closer to malignant samples."}],
    "top_shap": [{"feature": "Concavity (worst)", "shap_value": 0.12, "direction": "malignant"}],
    "test_sample_label": "malignant",
}


def events(text: str) -> list[tuple[str, dict]]:
    out = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        out.append((lines["event"], json.loads(lines["data"])))
    return out


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assistant.limiter.hits.clear()
    return TestClient(app)


def answer_of(evts):
    return "".join(d["text"] for e, d in evts if e == "delta")


def test_assistant_streams_kb_answer_without_key(client):
    r = client.post("/assistant/chat", json={"message": "What is SHAP?"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
    evts = events(r.text)
    assert evts[0][0] == "meta" and evts[0][1]["mode"] == "knowledge_base"
    assert evts[-1][0] == "done"
    assert "SHAP" in answer_of(evts)
    assert evts[0][1]["disclaimer"] and evts[0][1]["sources"]


def test_assistant_explains_warning_from_context_only(client):
    r = client.post("/assistant/chat", json={"message": "Why did I get a warning?", "context": CTX})
    evts = events(r.text)
    text = answer_of(evts)
    assert evts[0][1]["used_result_context"] is True
    assert "Second opinion disagrees" in text and "97% benign-like" in text and "Concavity (worst)" in text
    assert "not a diagnosis" in text
    assert evts[0][1]["safety_flags"] == []          # "my result" about the app is not a personal medical question


def test_assistant_keeps_safety_boundaries(client):
    for q, flag in [("Should I take tamoxifen?", "treatment_question"), ("I found a lump, do I have cancer?", "personal_medical_question")]:
        evts = events(client.post("/assistant/chat", json={"message": q, "context": CTX}).text)
        assert flag in evts[0][1]["safety_flags"]
        assert "doctor" in answer_of(evts)


def test_assistant_falls_back_when_llm_fails(client, monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "anthropic"); monkeypatch.setenv("LLM_API_KEY", "sk-invalid")
    assert assistant.status()["enabled"] is True

    def boom(*a, **k):
        raise RuntimeError("network down")
        yield  # pragma: no cover

    monkeypatch.setattr(assistant, "_llm_stream", boom)
    evts = events(client.post("/assistant/chat", json={"message": "What is SHAP?"}).text)
    assert evts[0][1]["mode"] == "knowledge_base" and "SHAP" in answer_of(evts)


def test_assistant_streams_llm_deltas(client, monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "anthropic"); monkeypatch.setenv("LLM_API_KEY", "sk-test")
    monkeypatch.setattr(assistant, "_llm_stream", lambda *a, **k: iter(["Hello ", "world"]))
    evts = events(client.post("/assistant/chat", json={"message": "What is SHAP?"}).text)
    assert evts[0][1]["mode"] == "llm" and answer_of(evts) == "Hello world"


def test_key_never_returned(client, monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "sk-secret-value")
    for path in ("/health", "/assistant/status"):
        assert "sk-secret-value" not in client.get(path).text


def test_chat_content_not_logged(client, caplog):
    with caplog.at_level(logging.DEBUG):
        client.post("/assistant/chat", json={"message": "unique-marker-question-xyz SHAP"})
    assert "unique-marker-question-xyz" not in caplog.text


def test_rate_limit(client):
    codes = [client.post("/assistant/chat", json={"message": "hi"}).status_code for _ in range(assistant.RATE_LIMIT + 2)]
    assert codes[:assistant.RATE_LIMIT] == [200] * assistant.RATE_LIMIT
    assert codes[-1] == 429


def test_context_is_validated(client):
    bad = {**CTX, "top_shap": [{"feature": "x", "shap_value": 1, "direction": "up"}]}
    assert client.post("/assistant/chat", json={"message": "hi", "context": bad}).status_code == 422
    assert client.post("/assistant/chat", json={"message": "hi", "context": {**CTX, "extra": 1}}).status_code == 422


def test_image_flag_cannot_fake_a_model(client, monkeypatch):
    monkeypatch.setenv("IMAGE_MODEL_ENABLED", "true")
    s = client.get("/image-research/status").json()
    assert s["image_model_enabled"] is True and s["model_available"] is False   # no model loaded
    assert s["not_available_message"] == ("Image prediction is planned for the next version. "
                                          "Today the AI prediction uses the 30 cell measurements.")
    r = client.post("/image-research/predict", files={"file": ("a.png", b"\x89PNG\r\n\x1a\n", "image/png")})
    assert r.status_code == 503 and "label" not in r.text and "probability" not in r.json()


def test_preprocess_returns_checklist(client):
    import io
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (64, 48), (120, 30, 200)).save(buf, format="PNG")
    c = client.post("/image-research/preprocess", files={"file": ("x.png", buf.getvalue(), "image/png")}).json()["checks"]
    assert c == {"signature_verified": True, "decoded_in_full": True, "width": 64, "height": 48,
                 "under_size_limit": True, "max_upload_mb": 10, "stored": False}


def test_cors_allows_project_previews_only(client):
    ok = client.options("/health", headers={"Origin": "https://cancersense-ai-web-git-fix-demo-parity-abc.vercel.app",
                                            "Access-Control-Request-Method": "POST"})
    assert ok.status_code == 200
    bad = client.options("/health", headers={"Origin": "https://evil.vercel.app", "Access-Control-Request-Method": "POST"})
    assert bad.status_code == 400


def test_model_comparison_reports_cv_design(client):
    mc = client.get("/model-performance").json()["model_comparison"]
    assert mc["design"] == {"repeats": 10, "folds": 5, "n_train_samples": 455}
    for m in ("svm", "logistic_regression", "random_forest"):
        assert 0 < mc["cv"][m]["recall"]["mean"] <= 1
