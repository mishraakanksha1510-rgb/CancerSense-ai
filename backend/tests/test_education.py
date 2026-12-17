"""Educational guidance module: must never diagnose, score risk or reassure."""

import re

import pytest

from app.services.education import breast_changes

FORBIDDEN_EN = [r"\brisk score\b", r"\byour risk\b", r"\bprobability\b", r"\bnot cancer\b(?! ,)", r"\bharmless\b",
                r"\bnothing to worry\b", r"\bno need to\b", r"\byou (have|probably have|likely have)\b", r"\bdiagnos(e|is) (you|of)\b"]


@pytest.mark.parametrize("lang", ["en", "hi"])
def test_structure_and_flags(lang):
    d = breast_changes(lang)
    assert d["provides_diagnosis"] is False and d["provides_risk_score"] is False
    assert len(d["changes"]) >= 5
    assert all(c["title"] and c["text"] for c in d["changes"])
    assert d["sources"] and all(s["url"].startswith("https://") for s in d["sources"])
    assert d["disclaimer"]


def test_english_wording_is_safe():
    d = breast_changes("en")
    text = " ".join([d["intro"], d["advice"], d["urgent"], d["screening"], d["same_advice_note"]]
                    + [c["title"] + " " + c["text"] for c in d["changes"]]).lower()
    # "Many breast changes are not cancer" is the only allowed use of "not cancer" (general statement, not reassurance)
    text = text.replace("many breast changes are not cancer", "")
    for pat in FORBIDDEN_EN:
        assert not re.search(pat, text), f"forbidden phrase matched: {pat}"
    assert "healthcare professional" in d["advice"]


def test_same_advice_for_every_change():
    d = breast_changes("en")
    # Per-change entries carry descriptions only; there is no per-change severity, score or triage field.
    for c in d["changes"]:
        assert set(c) == {"id", "title", "text"}


def test_hindi_flagged_for_review_and_unknown_language_falls_back():
    assert breast_changes("hi")["translation_status"] == "draft_pending_native_review"
    assert breast_changes("hi")["review_note"]
    assert breast_changes("fr")["language"] == "en"


def test_endpoint(client):
    assert client.get("/education/breast-changes?lang=hi").json()["language"] == "hi"
    assert client.get("/education/breast-changes?lang=xx").status_code == 422


def test_model_version_exposed(client):
    v = client.get("/health").json()["model_version"]
    assert len(v) == 12 and v == client.get("/model-info").json()["model_version"]
