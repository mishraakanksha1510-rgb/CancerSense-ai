import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

from app.config import MODELS_DIR  # noqa: E402

if not (MODELS_DIR / "metadata.json").exists():
    pytest.exit("Model artifacts missing - run `python train.py` before the tests.", returncode=1)


@pytest.fixture(scope="session")
def data():
    from load_data import load_features_target, split_train_test
    X, y = load_features_target()
    X_train, X_test, y_train, y_test = split_train_test(X, y)
    return {"X": X, "y": y, "X_train": X_train, "X_test": X_test, "y_train": y_train, "y_test": y_test}


@pytest.fixture(scope="session")
def benign_sample(data):
    pos = int((data["y_test"] == 0).to_numpy().argmax())
    return data["X_test"].iloc[pos].to_dict()


@pytest.fixture(scope="session")
def malignant_sample(data):
    pos = int((data["y_test"] == 1).to_numpy().argmax())
    return data["X_test"].iloc[pos].to_dict()


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    """Tests never call a paid external API."""
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("LLM_PROVIDER", "none")
