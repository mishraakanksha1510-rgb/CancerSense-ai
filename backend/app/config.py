"""Central configuration: paths, feature schema, reproducibility and runtime settings."""

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")  # optional; real environment variables take precedence

API_VERSION = "1.0.0"
# Repeated cross-validation used for the SVM-vs-LR comparison (analysis/model_comparison.py).
COMPARISON_REPEATS = 10
COMPARISON_FOLDS = 5
CORS_ORIGINS = [o.strip() for o in os.getenv(
    "CORS_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
).split(",") if o.strip()]
# Vercel preview deployments of the frontend project (public API, no credentials, so a pattern is acceptable).
CORS_ORIGIN_REGEX = os.getenv("CORS_ORIGIN_REGEX", r"https://cancersense-ai-web(-[a-z0-9-]+)?\.vercel\.app") or None
DATASET_DIR = BACKEND_DIR / "dataset"
MODELS_DIR = BACKEND_DIR / "models"
RAW_DATA_PATH = DATASET_DIR / "wdbc.data"
CLEAN_DATA_PATH = DATASET_DIR / "cleaned_data.csv"
SPLIT_PATH = DATASET_DIR / "split_indices.json"

DATASET_URL = "https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic"

# The 10 cell-nucleus measurements described in wdbc.names.
BASE_FEATURES = [
    "radius", "texture", "perimeter", "area", "smoothness",
    "compactness", "concavity", "concave_points", "symmetry", "fractal_dimension",
]
# wdbc.data stores them in 3 blocks of 10: mean, standard error, worst (largest).
FEATURE_NAMES = (
    [f"{f}_mean" for f in BASE_FEATURES]
    + [f"{f}_se" for f in BASE_FEATURES]
    + [f"{f}_worst" for f in BASE_FEATURES]
)
COLUMN_NAMES = ["id", "diagnosis"] + FEATURE_NAMES
TARGET = "diagnosis"
LABEL_MAP = {"B": 0, "M": 1}
CLASS_NAMES = {0: "Benign", 1: "Malignant"}

RANDOM_STATE = 42
TEST_SIZE = 0.20
CV_FOLDS = 5

MODEL_DISPLAY_NAMES = {
    "logistic_regression": "Logistic Regression",
    "random_forest": "Random Forest",
    "svm": "Support Vector Machine (RBF kernel)",
}

# Honest record of how the held-out test set has been used (served by GET /model-performance and shown in the UI).
TEST_SET_USAGE = [
    "The 114-sample test set was not used to train, tune, calibrate or select the models, nor to choose the "
    "uncertainty band. Its first use was the final evaluation of all three models.",
    "After that evaluation the test set was inspected to analyse errors. A malignant test sample missed by all three "
    "models led to proposing the second-opinion class check. The check was adopted using pre-registered criteria on "
    "out-of-fold training predictions only, but because it was designed after seeing test errors - and its "
    "evaluation script was re-run, including a combined candidate added after test results had been printed - its "
    "test-set results are NOT independent evidence.",
    "Test-set results were also reported (not used for any decision) in the SVM vs Logistic Regression comparison. "
    "Each further look at a test set makes it less independent, so the reported test metrics should be read as "
    "optimistic.",
    "Policy for further development: decisions use repeated cross-validation on the 455 training samples only "
    "(see backend/analysis). The test set is not used to select or tune anything further; an unbiased estimate for "
    "any further change requires new, external data.",
]

# Uncertainty band: the smallest band around p = 0.5 such that predictions
# OUTSIDE it had at most this error rate on out-of-fold training predictions.
MAX_ERROR_OUTSIDE_BAND = 0.02
