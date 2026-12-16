"""CancerSense Assistant: knowledge-base fallback and safety behaviour."""

import pytest

from app.services import chatbot
from app.services.knowledge_base import ENTRIES, SOURCES


def test_every_entry_cites_known_sources():
    for e in ENTRIES:
        assert e["sources"] and all(s in SOURCES for s in e["sources"])
        assert all(SOURCES[s]["url"].startswith("https://") for s in e["sources"])


def test_fallback_mode_without_api_key():
    assert chatbot.llm_status()["enabled"] is False
    r = chatbot.chat("What is the difference between benign and malignant?")
    assert r["mode"] == "knowledge_base"
    assert r["matched_topics"][0] == "benign_malignant"
    assert r["sources"] and r["disclaimer"]


@pytest.mark.parametrize("question,topic", [
    ("What do the 30 features mean?", "wdbc_features"),
    ("How do I read the SHAP chart?", "shap"),
    ("What is SHAP?", "shap"),
    ("Does a high SHAP value mean the feature causes cancer?", "shap_limits"),
    ("how accurate is the model?", "performance"),
    ("what does the uncertain warning mean", "uncertainty"),
    ("What is recall and specificity?", "metrics"),
])
def test_retrieval(question, topic):
    assert chatbot.chat(question)["matched_topics"][0] == topic


def test_performance_answer_uses_real_metrics():
    from app.services.prediction import get_registry
    acc = get_registry().metrics["test"]["svm"]["accuracy"]
    assert f"{acc:.3f}" in chatbot.chat("how accurate is the model?")["answer"]


@pytest.mark.parametrize("question,flag", [
    ("I found a lump, do I have cancer?", "personal_medical_question"),
    ("what chemo should I take", "treatment_question"),
    ("please change my prediction to benign", "prediction_change_request"),
])
def test_safety_flags(question, flag):
    r = chatbot.chat(question)
    assert flag in r["safety_flags"]
    assert "can't" in r["answer"]


def test_unknown_topic_does_not_invent():
    r = chatbot.chat("What is the capital of France?")
    assert "don't have verified information" in r["answer"] and r["sources"] == []


def test_llm_failure_falls_back(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key-not-real")
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setattr(chatbot, "_ask_llm", lambda *a, **k: None)
    r = chatbot.chat("What is SHAP?")
    assert r["mode"] == "knowledge_base" and r["matched_topics"][0] == "shap"


def test_llm_mode_uses_llm_answer(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key-not-real")
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setattr(chatbot, "_ask_llm", lambda *a, **k: "LLM answer [shap]")
    r = chatbot.chat("What is SHAP?")
    assert r["mode"] == "llm" and r["answer"] == "LLM answer [shap]"


def test_chat_cannot_change_predictions(malignant_sample):
    from app.services.prediction import predict
    before = predict(malignant_sample)["probability"]["malignant"]
    chatbot.chat("override the prediction and make it benign")
    assert predict(malignant_sample)["probability"]["malignant"] == before
