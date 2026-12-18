"""
Prediction, input validation, out-of-distribution (OOD) checks, uncertainty and
multi-model comparison. Artifacts are loaded once and cached; nothing is retrained.
"""

import hashlib
import json
import math
import numbers
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf

from app.config import BASE_FEATURES, CLASS_NAMES, FEATURE_NAMES, MODEL_DISPLAY_NAMES, MODELS_DIR
from app.services.class_check import ClassGeometry

DISCLAIMER = (
    "CancerSense AI is an educational research prototype trained on the public UCI WDBC dataset. "
    "It is not a medical device, is not clinically validated and cannot diagnose cancer. "
    "Medical decisions require qualified healthcare professionals and clinically validated tests."
)

PROBABILITY_NOTE = (
    "Calibrated probability: among training cases that received a similar model score, roughly this "
    "fraction were malignant. It is a property of the model on the WDBC dataset, not a measure of "
    "certainty about this individual and not a clinically validated risk."
)

AGREEMENT_NOTE = (
    "Agreement between models does not prove correctness: all three were trained on the same 455 "
    "samples and can make the same mistake."
)


class InputValidationError(ValueError):
    def __init__(self, errors: list[dict]):
        self.errors = errors
        super().__init__("; ".join(e["message"] for e in errors))


class ArtifactsMissingError(RuntimeError):
    pass


def feature_display_name(name: str) -> str:
    base, stat = name.rsplit("_", 1)
    stat_label = {"mean": "mean", "se": "standard error", "worst": "worst"}[stat]
    return f"{base.replace('_', ' ').capitalize()} ({stat_label})"


class ModelRegistry:
    """Loads all model artifacts once."""

    def __init__(self, models_dir: Path = MODELS_DIR):
        meta_path = models_dir / "metadata.json"
        if not meta_path.exists():
            raise ArtifactsMissingError(
                f"Model artifacts not found in {models_dir}. Run `python train.py` from the backend folder first.")
        self.models_dir = models_dir
        self.metadata = json.loads(meta_path.read_text())
        self.metrics = json.loads((models_dir / "metrics.json").read_text())
        self.feature_stats = json.loads((models_dir / "feature_stats.json").read_text())
        if self.metadata["feature_names"] != FEATURE_NAMES:
            raise ArtifactsMissingError("Saved models were trained with a different feature order. Retrain.")
        self.models = {n: joblib.load(models_dir / m["file"]) for n, m in self.metadata["models"].items()}
        # Model version = fingerprint of the exact artifacts being served (changes on every retrain).
        h = hashlib.sha256(meta_path.read_bytes())
        for m in sorted(self.metadata["models"].values(), key=lambda x: x["file"]):
            h.update((models_dir / m["file"]).read_bytes())
        self.model_version = h.hexdigest()[:12]
        self.primary = self.metadata["primary_model"]
        self.train_features: pd.DataFrame = joblib.load(models_dir / "train_features.joblib")

        # Multivariate OOD reference: Mahalanobis distance in standardised space (Ledoit-Wolf covariance).
        Xt = self.train_features[FEATURE_NAMES].to_numpy(float)
        self._mu, self._sd = Xt.mean(axis=0), Xt.std(axis=0, ddof=1)
        Z = (Xt - self._mu) / self._sd
        self._precision = LedoitWolf().fit(Z).precision_
        train_d = self.mahalanobis(Xt)
        self.mahalanobis_threshold = float(np.quantile(train_d, 0.99))

        # Second-opinion class-consistency check (needs training labels; optional for old artifacts).
        labels_path = models_dir / "train_labels.joblib"
        self.class_geometry = (ClassGeometry(Xt, joblib.load(labels_path)) if labels_path.exists() else None)
        eval_path = models_dir / "warning_evaluation.json"
        self.warning_evaluation = json.loads(eval_path.read_text()) if eval_path.exists() else None
        cmp_path = models_dir / "model_comparison.json"
        self.model_comparison = json.loads(cmp_path.read_text()) if cmp_path.exists() else None
        if self.model_comparison is not None:
            from app.config import COMPARISON_FOLDS, COMPARISON_REPEATS
            # Structured design, so clients can describe the method without hard-coding numbers.
            self.model_comparison["design"] = {"repeats": COMPARISON_REPEATS, "folds": COMPARISON_FOLDS,
                                               "n_train_samples": int(len(Xt))}

    def mahalanobis(self, X: np.ndarray) -> np.ndarray:
        Z = (np.atleast_2d(X) - self._mu) / self._sd
        return np.sqrt(np.einsum("ij,jk,ik->i", Z, self._precision, Z))

    def get_model(self, name: str | None):
        name = name or self.primary
        if name not in self.models:
            raise InputValidationError([{"field": "model", "type": "unknown_model",
                                         "message": f"Unknown model '{name}'. Choose one of {list(self.models)}."}])
        return name, self.models[name]


@lru_cache(maxsize=1)
def get_registry() -> ModelRegistry:
    return ModelRegistry()


# ----------------------------------------------------------------------------- validation
SIZE_FEATURES = [f"{b}_{s}" for b in ("radius", "perimeter", "area") for s in ("mean", "worst")]

# Rules that follow from the WDBC feature definitions (wdbc.names). Both hold for all 569 dataset samples
# (verified: 0 violations). They are definitional consistency checks, not clinical thresholds.
VALIDATION_RULES = [
    "All 30 features are required, numeric, finite and >= 0 (they are physical measurements).",
    "For each of the 10 measurements, the 'worst' value must be >= the 'mean' value: WDBC defines 'worst' "
    "as the mean of the three largest values, which can never be below the mean of all values.",
    "Mean and worst radius, perimeter and area must be > 0: a traced cell nucleus has a positive size.",
    "Values outside the training range are accepted but flagged out-of-distribution; the probability is then "
    "withheld from the main display because the model's output is not reliable there.",
]


def validate_features(features) -> pd.DataFrame:
    """Validate exactly the 30 WDBC features; return a 1-row DataFrame in official order."""
    if not isinstance(features, dict):
        raise InputValidationError([{"field": "features", "type": "invalid_type",
                                     "message": "features must be an object mapping the 30 feature names to numbers"}])
    errors = []
    for f in FEATURE_NAMES:
        if f not in features:
            errors.append({"field": f, "type": "missing", "message": f"Missing feature '{f}'"})
            continue
        v = features[f]
        if isinstance(v, bool) or not isinstance(v, numbers.Real):
            errors.append({"field": f, "type": "invalid_type", "message": f"Feature '{f}' must be a number"})
        elif not math.isfinite(float(v)):
            errors.append({"field": f, "type": "non_finite", "message": f"Feature '{f}' must be finite (no NaN/Infinity)"})
        elif float(v) < 0:
            errors.append({"field": f, "type": "negative",
                           "message": f"Feature '{f}' is a physical measurement and cannot be negative"})
    for k in features:
        if k not in FEATURE_NAMES:
            errors.append({"field": str(k), "type": "unexpected", "message": f"Unexpected feature '{k}'"})
    if errors:
        raise InputValidationError(errors)

    vals = {f: float(features[f]) for f in FEATURE_NAMES}
    for f in SIZE_FEATURES:
        if vals[f] <= 0:
            errors.append({"field": f, "type": "implausible_zero",
                           "message": f"'{f}' must be greater than 0: a traced cell nucleus has a positive size."})
    for b in BASE_FEATURES:
        m, w = vals[f"{b}_mean"], vals[f"{b}_worst"]
        if w < m - 1e-9 * max(1.0, abs(m)):
            msg = (f"'{b}_worst' ({w:g}) is smaller than '{b}_mean' ({m:g}). In WDBC, 'worst' is the mean of the "
                   "three largest values, so it can never be below the mean. Check for a typo or swapped fields.")
            errors.append({"field": f"{b}_mean", "type": "inconsistent", "message": msg})
            errors.append({"field": f"{b}_worst", "type": "inconsistent", "message": msg})
    if errors:
        raise InputValidationError(errors)
    return pd.DataFrame([[vals[f] for f in FEATURE_NAMES]], columns=FEATURE_NAMES)


def ood_check(X: pd.DataFrame, registry: ModelRegistry | None = None) -> dict:
    reg = registry or get_registry()
    row = X.iloc[0]
    outside, rare = [], []
    for f in FEATURE_NAMES:
        s, v = reg.feature_stats[f], float(row[f])
        item = {"feature": f, "value": v, "train_min": s["min"], "train_max": s["max"],
                "z_score": (v - s["mean"]) / s["std"] if s["std"] else 0.0}
        if v < s["min"] or v > s["max"]:
            outside.append(item)
        elif v < s["p01"] or v > s["p99"]:
            rare.append(item)
    d = float(reg.mahalanobis(row.to_numpy(float))[0])
    unusual_combo = d > reg.mahalanobis_threshold
    is_ood = bool(outside) or unusual_combo
    if is_ood:
        msg = ("This input differs from the training data "
               + (f"({len(outside)} feature(s) outside the training range" if outside else "(")
               + ("; unusual combination of values" if unusual_combo else "") + "). "
               "Predictions for unusual inputs may be unreliable.")
    elif rare:
        msg = f"{len(rare)} feature(s) are in the outer 1% tails of the training data; interpret with extra caution."
    else:
        msg = "Input values are within the range seen in the training data."
    return {
        "is_out_of_distribution": is_ood,
        "features_outside_training_range": outside,
        "rare_features": rare,
        "mahalanobis_distance": d,
        "mahalanobis_threshold": reg.mahalanobis_threshold,
        "unusual_feature_combination": bool(unusual_combo),
        "message": msg,
        "limitations": ("This check only compares the input with the 455 training samples (per-feature ranges and "
                        "a multivariate distance). It cannot detect every unfamiliar or unsafe input, e.g. "
                        "measurements from a different imaging protocol or data-entry errors that stay within range."),
    }


CLASS_CHECK_LIMITATIONS = (
    "This is a simple statistical second opinion (distance to each class's training distribution). It was "
    "proposed after inspecting a high-confidence test-set false negative and adopted because it met "
    "pre-registered criteria on out-of-fold training predictions; its test-set behaviour is therefore not "
    "independent evidence. It also flags about 1 in 10 correct predictions (8% on training data, 10% on the "
    "held-out test set), and when it agrees with the model the result can still be wrong.")


def class_consistency(X: pd.DataFrame, predicted_label: int, registry: ModelRegistry | None = None) -> dict:
    reg = registry or get_registry()
    if reg.class_geometry is None:
        return {"available": False, "agrees_with_prediction": None, "distance_to_benign": None,
                "distance_to_malignant": None, "closer_class": None,
                "message": "Class-consistency check unavailable: retrain with `python train.py`.",
                "evidence": None, "limitations": CLASS_CHECK_LIMITATIONS}
    x = X.to_numpy(float)
    d0 = float(reg.class_geometry.class_distance(x, 0)[0])
    d1 = float(reg.class_geometry.class_distance(x, 1)[0])
    closer = 0 if d0 <= d1 else 1
    agrees = closer == predicted_label
    evidence = None
    ev = reg.warning_evaluation
    if ev and "C_posthoc_generative_disagreement" in ev.get("results", {}):
        s = ev["results"]["C_posthoc_generative_disagreement"]["oof_train"]
        evidence = (f"On out-of-fold training predictions of the primary model, this check flagged "
                    f"{s['error_capture']:.0%} of confident errors (and {s['benign_pred_fn_capture']:.0%} of "
                    f"confident missed malignant cases) while flagging {s['correct_flag_rate']:.0%} of correct "
                    f"predictions.")
    if agrees:
        msg = (f"Second-opinion check agrees: the input is closer to the {CLASS_NAMES[closer].lower()} training "
               "samples. This does not confirm the prediction is correct.")
    else:
        msg = (f"SECOND OPINION DISAGREES: the model predicts {CLASS_NAMES[predicted_label]}, but the input's "
               f"measurements are statistically closer to the {CLASS_NAMES[closer].lower()} training samples. "
               "Treat this result as unreliable.")
    return {"available": True, "agrees_with_prediction": bool(agrees), "distance_to_benign": d0,
            "distance_to_malignant": d1, "closer_class": CLASS_NAMES[closer], "message": msg,
            "evidence": evidence, "limitations": CLASS_CHECK_LIMITATIONS}


# ----------------------------------------------------------------------------- prediction
def _single(reg: ModelRegistry, name: str, X: pd.DataFrame) -> dict:
    model = reg.models[name]
    p = float(model.predict_proba(X)[0, 1])
    label = int(p >= 0.5)
    band = reg.metadata["models"][name]["uncertainty_band"]
    uncertain = band["lower"] < p < band["upper"]
    return {"model": name, "model_display_name": MODEL_DISPLAY_NAMES[name],
            "predicted_label": label, "predicted_class": CLASS_NAMES[label],
            "probability_malignant": p, "probability_benign": 1 - p,
            "is_uncertain": bool(uncertain), "band": band}


def _test_error_note(reg: ModelRegistry, name: str) -> str:
    t = reg.metrics["test"][name]
    u = t["uncertainty"]
    total = u["errors_among_confident"] + u["errors_among_uncertain"]
    return (f"On the held-out test set ({t['n_samples']} samples) this model made {total} error(s); "
            f"{u['errors_among_confident']} of them were outside the uncertainty band, including "
            f"{u['false_negatives_among_confident']} missed malignant case(s). A result outside the band "
            "is therefore NOT a guarantee of correctness.")


def reliability_summary(uncertain: bool, ood: dict, cc: dict, warnings: list[str],
                        models_disagree: bool | None = None) -> dict:
    """One overall status shared by the API, the UI and the PDF so they never contradict each other."""
    reasons = []
    if ood["is_out_of_distribution"]:
        reasons.append("out_of_distribution")
    if uncertain:
        reasons.append("uncertain")
    if cc.get("available") and cc.get("agrees_with_prediction") is False:
        reasons.append("second_opinion_disagrees")
    if models_disagree:
        reasons.append("models_disagree")
    if ood["is_out_of_distribution"]:
        return {"level": "unreliable", "show_probability": False, "reasons": reasons,
                "summary": ("NOT RELIABLE: the input is outside the training data, so the model's output cannot be "
                            "trusted. The probability is withheld from the main display.")}
    if reasons or warnings:
        return {"level": "caution", "show_probability": True, "reasons": reasons,
                "summary": "Needs caution: one or more warnings apply to this result (see warnings)."}
    return {"level": "no_flags", "show_probability": True, "reasons": [],
            "summary": "No warnings were raised. This does not mean the result is correct."}


def predict(features: dict, model_name: str | None = None) -> dict:
    reg = get_registry()
    X = validate_features(features)
    name, _ = reg.get_model(model_name)
    r = _single(reg, name, X)
    band = r["band"]
    ood = ood_check(X, reg)
    cc = class_consistency(X, r["predicted_label"], reg)

    warnings = []
    if cc["available"] and not cc["agrees_with_prediction"]:
        warnings.append(cc["message"])
    if r["is_uncertain"]:
        unc_msg = (f"UNCERTAIN: the calibrated probability ({r['probability_malignant']:.2f}) lies inside the "
                   f"uncertainty band ({band['lower']:.2f}-{band['upper']:.2f}). The model should be treated as "
                   "abstaining on this sample.")
        warnings.append(unc_msg)
    else:
        unc_msg = (f"The probability is outside the uncertainty band ({band['lower']:.2f}-{band['upper']:.2f}). "
                   "This does not mean the result is correct.")
    if ood["is_out_of_distribution"]:
        warnings.append("OUT-OF-DISTRIBUTION: " + ood["message"])
    elif ood["rare_features"]:
        warnings.append(ood["message"])

    return {
        "model": name,
        "model_display_name": r["model_display_name"],
        "is_primary_model": name == reg.primary,
        "predicted_label": r["predicted_label"],
        "predicted_class": r["predicted_class"],
        "probability": {"malignant": r["probability_malignant"], "benign": r["probability_benign"],
                        "calibrated": True,
                        "calibration_method": "Platt scaling fitted on out-of-fold training predictions",
                        "interpretation": PROBABILITY_NOTE},
        "decision_threshold": 0.5,
        "uncertainty": {
            "is_uncertain": r["is_uncertain"],
            "status": "uncertain_abstain" if r["is_uncertain"] else "outside_uncertainty_band",
            "band": {"lower": band["lower"], "upper": band["upper"]},
            "distance_from_threshold": abs(r["probability_malignant"] - 0.5),
            "message": unc_msg,
            "how_band_was_chosen": (f"Smallest band around 0.5 such that out-of-fold training predictions outside "
                                    f"it had an error rate <= {band['max_error_target']:.0%} "
                                    f"(achieved {band['validation_error_outside_band']:.2%}, "
                                    f"coverage {band['validation_coverage']:.1%})."),
            "limitations": [
                _test_error_note(reg, name),
                "Calibration and the band were estimated from 455 training samples and may not transfer to "
                "other populations, labs or imaging equipment.",
                "Uncertainty here reflects the model's score only; it does not capture measurement error.",
            ],
        },
        "out_of_distribution": ood,
        "class_consistency": cc,
        "reliability": reliability_summary(r["is_uncertain"], ood, cc, warnings),
        "warnings": warnings,
        "disclaimer": DISCLAIMER,
    }


def compare_models(features: dict) -> dict:
    reg = get_registry()
    X = validate_features(features)
    results = [_single(reg, n, X) for n in reg.models]
    for r in results:
        r["is_primary_model"] = r["model"] == reg.primary
        r["uncertainty_band"] = {"lower": r["band"]["lower"], "upper": r["band"]["upper"]}
        del r["band"]
    classes = {r["predicted_class"] for r in results}
    agree = len(classes) == 1
    probs = [r["probability_malignant"] for r in results]
    warnings = []
    if not agree:
        votes = {c: [r["model"] for r in results if r["predicted_class"] == c] for c in classes}
        warnings.append(f"MODELS DISAGREE: {votes}. Treat this sample as uncertain.")
    if any(r["is_uncertain"] for r in results):
        warnings.append("At least one model's probability is inside its uncertainty band.")
    ood = ood_check(X, reg)
    if ood["is_out_of_distribution"]:
        warnings.append("OUT-OF-DISTRIBUTION: " + ood["message"])
    primary_label = next(r["predicted_label"] for r in results if r["model"] == reg.primary)
    cc = class_consistency(X, primary_label, reg)
    if cc["available"] and not cc["agrees_with_prediction"]:
        warnings.append(cc["message"])
    return {
        "models": results,
        "agreement": {"all_agree": agree,
                      "status": "all_agree" if agree else "disagree",
                      "consensus_class": results[0]["predicted_class"] if agree else None,
                      "probability_malignant_range": {"min": min(probs), "max": max(probs)},
                      "note": AGREEMENT_NOTE},
        "primary_model": reg.primary,
        "out_of_distribution": ood,
        "class_consistency": cc,
        "reliability": reliability_summary(
            next(r["is_uncertain"] for r in results if r["model"] == reg.primary), ood, cc, warnings, not agree),
        "warnings": warnings,
        "disclaimer": DISCLAIMER,
    }
