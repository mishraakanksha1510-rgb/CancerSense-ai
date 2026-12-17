"""Concurrent requests must not corrupt shared explainer state (KernelExplainer is not thread-safe)."""

from concurrent.futures import ThreadPoolExecutor

import pytest

from app.services.explainability import explain


@pytest.mark.parametrize("model", ["svm", "logistic_regression", "random_forest"])
def test_concurrent_explanations_are_correct(model, malignant_sample, benign_sample):
    samples = [malignant_sample, benign_sample] * 4
    expected = [explain(s, model) for s in samples[:2]]
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda s: explain(s, model), samples))
    for i, r in enumerate(results):
        ref = expected[i % 2]
        assert r["additivity_check"]["abs_error"] < 1e-6
        assert [c["feature"] for c in r["top_contributions"]] == [c["feature"] for c in ref["top_contributions"]]
