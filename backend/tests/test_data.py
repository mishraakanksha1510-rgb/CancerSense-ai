"""Dataset loading and preprocessing."""

import numpy as np
import pytest

from app.config import FEATURE_NAMES, RANDOM_STATE
from load_data import DatasetNotFoundError, load_features_target, load_raw


def test_dataset_shape_and_labels(data):
    X, y = data["X"], data["y"]
    assert X.shape == (569, 30)
    assert list(X.columns) == FEATURE_NAMES
    assert "id" not in X.columns
    assert y.value_counts().to_dict() == {0: 357, 1: 212}


def test_no_missing_nonfinite_or_negative(data):
    X = data["X"].to_numpy()
    assert np.isfinite(X).all()
    assert (X >= 0).all()


def test_feature_order_matches_official_uci_order():
    from sklearn.datasets import load_breast_cancer
    ref = load_breast_cancer()
    X, _ = load_features_target()
    assert np.allclose(X.to_numpy(), ref.data)


def test_missing_file_explains_download(tmp_path):
    with pytest.raises(DatasetNotFoundError) as e:
        load_raw(tmp_path / "wdbc.data")
    assert "archive.ics.uci.edu/dataset/17" in str(e.value)


def test_stratified_split(data):
    assert len(data["X_train"]) == 455 and len(data["X_test"]) == 114
    assert set(data["X_train"].index).isdisjoint(data["X_test"].index)
    # class ratio preserved within 1 percentage point
    assert abs(data["y_train"].mean() - data["y"].mean()) < 0.01
    assert abs(data["y_test"].mean() - data["y"].mean()) < 0.01


def test_split_is_reproducible(data):
    from load_data import split_train_test
    _, X_test2, _, _ = split_train_test(data["X"], data["y"])
    assert list(X_test2.index) == list(data["X_test"].index)
    assert RANDOM_STATE == 42
