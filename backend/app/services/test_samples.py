"""Held-out test samples of the public WDBC dataset (features + real label), for examples and test-sample lookup."""

from functools import lru_cache

from app.config import CLASS_NAMES, FEATURE_NAMES


@lru_cache(maxsize=1)
def test_samples() -> list[dict]:
    from load_data import load_features_target, split_train_test   # backend/load_data.py
    X, y = load_features_target()
    _, X_test, _, y_test = split_train_test(X, y)
    return [{"dataset_row": int(i), "label": CLASS_NAMES[int(y_test.loc[i])].lower(),
             "features": {f: float(X_test.loc[i, f]) for f in FEATURE_NAMES}} for i in X_test.index]


def find_test_sample(features: dict) -> dict | None:
    """Exact match (within float tolerance) of all 30 values against the held-out test set."""
    for s in test_samples():
        if all(abs(float(features[f]) - s["features"][f]) <= 1e-9 * max(1.0, abs(s["features"][f])) for f in FEATURE_NAMES):
            return s
    return None
