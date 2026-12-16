"""
Model training, selection, calibration and evaluation.

Protocol
--------
1. Stratified 80/20 train/test split (test set untouched until step 6).
2. Hyper-parameter tuning per model with stratified 5-fold CV on TRAINING data
   (scoring = ROC-AUC). All scaling happens inside Pipelines -> no leakage.
3. CV metrics of each tuned model on training data (accuracy, precision,
   recall, specificity, F1, ROC-AUC).
4. Primary model selection on training-CV results only:
   candidates within 0.01 ROC-AUC of the best, then highest recall
   (fewest missed malignant cases), then highest specificity.
5. Platt calibration on out-of-fold training scores; the uncertainty band is
   chosen from the same out-of-fold calibrated probabilities.
6. One final evaluation of every model on the held-out test set.
"""

import hashlib
import json
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.base import clone
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score, confusion_matrix, f1_score, make_scorer, precision_score,
    recall_score, roc_auc_score, roc_curve,
)
from sklearn.model_selection import GridSearchCV, StratifiedKFold, cross_val_predict, cross_validate
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from app.config import (
    CV_FOLDS, FEATURE_NAMES, MAX_ERROR_OUTSIDE_BAND, MODEL_DISPLAY_NAMES, MODELS_DIR,
    RANDOM_STATE, RAW_DATA_PATH, TEST_SIZE,
)
from app.services.calibration import CalibratedModel, fit_platt, raw_scores

SCORING = {
    "accuracy": "accuracy",
    "precision": "precision",
    "recall": "recall",
    "specificity": make_scorer(recall_score, pos_label=0),
    "f1": "f1",
    "roc_auc": "roc_auc",
}


def build_candidates() -> dict:
    return {
        "logistic_regression": (
            Pipeline([("scaler", StandardScaler()),
                      ("clf", LogisticRegression(max_iter=10000, random_state=RANDOM_STATE))]),
            {"clf__C": [0.01, 0.1, 1, 10, 100]},
        ),
        "random_forest": (
            # Trees are scale-invariant: no scaler needed.
            Pipeline([("clf", RandomForestClassifier(n_estimators=300, random_state=RANDOM_STATE, n_jobs=-1))]),
            {"clf__max_depth": [None, 5, 10], "clf__min_samples_leaf": [1, 2, 4],
             "clf__max_features": ["sqrt", 0.3]},
        ),
        "svm": (
            Pipeline([("scaler", StandardScaler()),
                      ("clf", SVC(kernel="rbf", random_state=RANDOM_STATE))]),
            {"clf__C": [0.1, 1, 10, 100], "clf__gamma": ["scale", 0.01, 0.001]},
        ),
    }


def cv_splitter() -> StratifiedKFold:
    return StratifiedKFold(n_splits=CV_FOLDS, shuffle=True, random_state=RANDOM_STATE)


def tune(pipe, grid, X, y) -> GridSearchCV:
    search = GridSearchCV(pipe, grid, scoring="roc_auc", cv=cv_splitter(), n_jobs=-1)
    search.fit(X, y)
    return search


def cv_metrics(estimator, X, y) -> dict:
    res = cross_validate(estimator, X, y, cv=cv_splitter(), scoring=SCORING, n_jobs=-1)
    return {m: {"mean": float(np.mean(res[f"test_{m}"])), "std": float(np.std(res[f"test_{m}"]))}
            for m in SCORING}


def select_primary(cv_results: dict, auc_tolerance: float = 0.01) -> tuple[str, str]:
    best_auc = max(r["roc_auc"]["mean"] for r in cv_results.values())
    pool = [n for n, r in cv_results.items() if r["roc_auc"]["mean"] >= best_auc - auc_tolerance]
    chosen = max(pool, key=lambda n: (cv_results[n]["recall"]["mean"],
                                      cv_results[n]["specificity"]["mean"],
                                      cv_results[n]["roc_auc"]["mean"]))
    rationale = (
        f"Selected on training cross-validation only. Models within {auc_tolerance} ROC-AUC of the best "
        f"({best_auc:.4f}) were {pool}; among them '{chosen}' had the highest CV recall (sensitivity), "
        "prioritising fewer missed malignant cases (false negatives), with specificity as tie-breaker."
    )
    return chosen, rationale


def fit_calibrated(name: str, tuned_pipe, X, y) -> tuple[CalibratedModel, np.ndarray]:
    """Return calibrated model and out-of-fold calibrated malignant probabilities (training data)."""
    method = "decision_function" if hasattr(tuned_pipe, "decision_function") else "predict_proba"
    oof = cross_val_predict(clone(tuned_pipe), X, y, cv=cv_splitter(), method=method, n_jobs=-1)
    if method == "predict_proba":
        p = np.clip(oof[:, 1], 1e-6, 1 - 1e-6)
        oof_scores = np.log(p / (1 - p))
    else:
        oof_scores = oof
    platt = fit_platt(oof_scores, y)
    base = clone(tuned_pipe).fit(X, y)
    oof_probs = platt.predict_proba(oof_scores.reshape(-1, 1))[:, 1]
    return CalibratedModel(base, platt, name), oof_probs


def choose_uncertainty_band(probs: np.ndarray, y, max_error: float = MAX_ERROR_OUTSIDE_BAND) -> dict:
    """Smallest half-width d so that predictions with |p - 0.5| >= d had error <= max_error."""
    y = np.asarray(y)
    pred = (probs >= 0.5).astype(int)
    for d in np.round(np.arange(0.0, 0.50, 0.01), 2):
        confident = np.abs(probs - 0.5) >= d
        if confident.sum() == 0:
            break
        err = float((pred[confident] != y[confident]).mean())
        if err <= max_error:
            return {"half_width": float(d), "lower": float(0.5 - d), "upper": float(0.5 + d),
                    "validation_error_outside_band": err,
                    "validation_coverage": float(confident.mean()),
                    "max_error_target": max_error,
                    "source": "out-of-fold calibrated probabilities on the training set"}
    raise RuntimeError("Could not find an uncertainty band meeting the error target")


def evaluate(model: CalibratedModel, X, y, band: dict) -> dict:
    y = np.asarray(y)
    probs = model.predict_proba(X)[:, 1]
    pred = (probs >= 0.5).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    fpr, tpr, thr = roc_curve(y, probs)
    uncertain = (probs > band["lower"]) & (probs < band["upper"])
    confident = ~uncertain
    return {
        "n_samples": int(len(y)),
        "accuracy": float(accuracy_score(y, pred)),
        "precision": float(precision_score(y, pred, zero_division=0)),
        "recall": float(recall_score(y, pred)),
        "specificity": float(tn / (tn + fp)) if (tn + fp) else 0.0,
        "f1": float(f1_score(y, pred)),
        "roc_auc": float(roc_auc_score(y, probs)),
        "confusion_matrix": {"labels": ["Benign", "Malignant"],
                             "matrix": [[int(tn), int(fp)], [int(fn), int(tp)]],
                             "tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "false_negatives": int(fn),
        "false_positives": int(fp),
        "roc_curve": {"fpr": [float(v) for v in fpr], "tpr": [float(v) for v in tpr],
                      "thresholds": [float(min(v, 1.0)) for v in thr]},
        "uncertainty": {
            "n_flagged_uncertain": int(uncertain.sum()),
            "coverage_confident": float(confident.mean()),
            "errors_among_confident": int((pred[confident] != y[confident]).sum()),
            "errors_among_uncertain": int((pred[uncertain] != y[uncertain]).sum()),
            "false_negatives_among_confident": int(((pred == 0) & (y == 1) & confident).sum()),
        },
    }


def feature_stats(X_train: pd.DataFrame) -> dict:
    return {f: {"min": float(X_train[f].min()), "max": float(X_train[f].max()),
                "mean": float(X_train[f].mean()), "std": float(X_train[f].std()),
                "p01": float(X_train[f].quantile(0.01)), "p99": float(X_train[f].quantile(0.99))}
            for f in FEATURE_NAMES}


def _sha256(path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def train_all(X_train, X_test, y_train, y_test, verbose: bool = True) -> dict:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    log = print if verbose else (lambda *a, **k: None)

    tuned, best_params, cv_results = {}, {}, {}
    for name, (pipe, grid) in build_candidates().items():
        log(f"Tuning {name} ...")
        search = tune(pipe, grid, X_train, y_train)
        tuned[name] = search.best_estimator_
        best_params[name] = {k.replace("clf__", ""): v for k, v in search.best_params_.items()}
        cv_results[name] = cv_metrics(search.best_estimator_, X_train, y_train)

    primary, rationale = select_primary(cv_results)

    calibrated, bands, test_metrics = {}, {}, {}
    for name, pipe in tuned.items():
        model, oof_probs = fit_calibrated(name, pipe, X_train, y_train)
        calibrated[name] = model
        bands[name] = choose_uncertainty_band(oof_probs, y_train)
        joblib.dump(model, MODELS_DIR / f"{name}.joblib")

    # ---- the ONLY use of the test set ----
    for name, model in calibrated.items():
        test_metrics[name] = evaluate(model, X_test, y_test, bands[name])

    joblib.dump(X_train.reset_index(drop=True), MODELS_DIR / "train_features.joblib")
    joblib.dump(np.asarray(y_train, dtype=int), MODELS_DIR / "train_labels.joblib")
    metadata = {
        "project": "CancerSense AI (educational research prototype - not a diagnostic device)",
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "dataset": {"name": "UCI Wisconsin Diagnostic Breast Cancer (WDBC)",
                    "file": RAW_DATA_PATH.name, "sha256": _sha256(RAW_DATA_PATH),
                    "n_train": int(len(y_train)), "n_test": int(len(y_test)),
                    "test_size": TEST_SIZE,
                    "train_class_counts": {"benign": int((y_train == 0).sum()), "malignant": int((y_train == 1).sum())},
                    "test_class_counts": {"benign": int((y_test == 0).sum()), "malignant": int((y_test == 1).sum())}},
        "feature_names": FEATURE_NAMES,
        "positive_class": "Malignant (1)",
        "random_state": RANDOM_STATE, "cv_folds": CV_FOLDS,
        "primary_model": primary, "selection_rationale": rationale,
        "models": {n: {"display_name": MODEL_DISPLAY_NAMES[n], "best_params": best_params[n],
                       "file": f"{n}.joblib", "calibration": "Platt scaling on out-of-fold training scores",
                       "decision_threshold": 0.5, "uncertainty_band": bands[n]}
                   for n in calibrated},
        "versions": {"scikit-learn": sklearn.__version__, "numpy": np.__version__, "pandas": pd.__version__},
    }
    metrics = {"primary_model": primary, "cross_validation_train": cv_results, "test": test_metrics,
               "notes": ["CV metrics are on training folds used for tuning, so they are slightly optimistic.",
                         "Test metrics come from a single held-out set of 114 samples; small-sample variance is substantial.",
                         "These are research metrics on a public dataset, not clinical performance."]}
    (MODELS_DIR / "metadata.json").write_text(json.dumps(metadata, indent=2, default=str))
    (MODELS_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2))
    (MODELS_DIR / "feature_stats.json").write_text(json.dumps(feature_stats(X_train), indent=2))
    return {"metadata": metadata, "metrics": metrics}
