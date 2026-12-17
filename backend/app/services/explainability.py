"""
SHAP explanations for the exact models used for prediction.

Each saved model = base pipeline + monotonic Platt calibration. SHAP explains the
base pipeline's raw output; because calibration is monotonic, a feature that pushes
the raw output up also pushes the calibrated malignant probability up.

Explainer per model:
  logistic_regression -> shap.LinearExplainer   (exact; output = log-odds)
  random_forest       -> shap.TreeExplainer     (exact; output = forest malignant probability, pre-calibration)
  svm (RBF)           -> shap.KernelExplainer   (model-agnostic approximation; output = SVM margin)

Run `python -m app.services.explainability` to (re)build global importance.
"""

import json
import threading
from functools import lru_cache

import numpy as np
import pandas as pd
import shap

from app.config import FEATURE_NAMES, MODEL_DISPLAY_NAMES, MODELS_DIR, RANDOM_STATE
from app.services.prediction import (
    DISCLAIMER, feature_display_name, get_registry, validate_features,
)

GLOBAL_PATH = MODELS_DIR / "global_importance.json"
# KernelExplainer settings (SVM). SHAP 0.51 defaults to l1_reg="num_features(10)", which keeps only 10 features
# and forces the other 20 contributions to exactly 0 while still satisfying additivity, so the 10 kept features
# absorb the credit of all 30. We disable that feature selection (l1_reg=0) so all 30 features are estimated.
# analysis/shap_audit.py (training samples only): with l1_reg=0, nsamples=2048 deviates ~0.2% from a
# 20,000-sample reference, has seed-to-seed SD ~0.16% and identical top-5 features, at ~0.3 s per explanation.
KERNEL_NSAMPLES = 2048
KERNEL_L1_REG = 0

INTERPRETATION_NOTES = [
    "Positive SHAP values push this model's output toward Malignant; negative values push toward Benign.",
    "SHAP describes how the model uses its inputs, not biological cause. A large contribution does not mean "
    "the feature causes cancer.",
    "Many WDBC features are strongly correlated (e.g. radius, perimeter and area), so credit can be split "
    "between them in ways that look arbitrary.",
]


class ModelExplainer:
    def __init__(self, name: str, model, background: pd.DataFrame):
        self.name = name
        self.model = model
        # SHAP explainers keep per-call state (KernelExplainer) and the seed is global, so concurrent
        # API requests must not run the same explainer at the same time.
        self._lock = threading.Lock()
        pipe = model.base
        clf = pipe.named_steps["clf"]
        if name == "logistic_regression":
            scaler = pipe.named_steps["scaler"]
            self._prep = lambda X: scaler.transform(X)
            self.explainer = shap.LinearExplainer(
                clf, shap.maskers.Independent(scaler.transform(background), max_samples=len(background)))
            self.kind, self.output_space = "LinearExplainer", "log-odds (logistic regression decision function)"
            self._out = lambda X: pipe.decision_function(X)
        elif name == "random_forest":
            self._prep = lambda X: X
            self.explainer = shap.TreeExplainer(clf)
            self.kind = "TreeExplainer"
            self.output_space = "random forest malignant-class probability (before calibration)"
            self._out = lambda X: pipe.predict_proba(X)[:, 1]
        elif name == "svm":
            self._prep = lambda X: X.to_numpy(float)
            f = lambda a: pipe.decision_function(pd.DataFrame(a, columns=FEATURE_NAMES))  # noqa: E731
            self.explainer = shap.KernelExplainer(f, shap.kmeans(background.to_numpy(float), 20))
            self.kind = "KernelExplainer"
            self.output_space = "SVM decision margin (signed distance from the decision boundary)"
            self._out = lambda X: pipe.decision_function(X)
        else:
            raise ValueError(f"No explainer configured for {name}")

    def shap_values(self, X: pd.DataFrame) -> tuple[np.ndarray, float]:
        data = self._prep(X)
        with self._lock:
            if self.kind == "KernelExplainer":
                np.random.seed(RANDOM_STATE)  # KernelExplainer samples coalitions randomly
                vals = self.explainer.shap_values(data, nsamples=KERNEL_NSAMPLES, l1_reg=KERNEL_L1_REG, silent=True)
            else:
                vals = self.explainer.shap_values(data)
        base = self.explainer.expected_value
        if isinstance(vals, list):  # older SHAP: one array per class
            vals, base = vals[1], base[1]
        vals = np.asarray(vals)
        if vals.ndim == 3:  # (n, features, classes)
            vals = vals[:, :, 1]
            base = np.asarray(base).ravel()[1]
        return vals, float(np.asarray(base).ravel()[0])

    def model_output(self, X: pd.DataFrame) -> np.ndarray:
        return np.asarray(self._out(X), dtype=float)


@lru_cache(maxsize=None)
def get_explainer(name: str) -> ModelExplainer:
    reg = get_registry()
    background = reg.train_features.sample(n=100, random_state=RANDOM_STATE)
    return ModelExplainer(name, reg.models[name], background)


def explain(features: dict, model_name: str | None = None, top_k: int = 10) -> dict:
    reg = get_registry()
    X = validate_features(features)
    name, model = reg.get_model(model_name)
    exp = get_explainer(name)
    vals, base = exp.shap_values(X)
    vals = vals[0]
    out = float(exp.model_output(X)[0])
    p = float(model.predict_proba(X)[0, 1])

    contribs = []
    for f, v, s in zip(FEATURE_NAMES, X.iloc[0].to_numpy(float), vals):
        contribs.append({"feature": f, "display_name": feature_display_name(f), "value": float(v),
                         "shap_value": float(s), "abs_shap_value": float(abs(s)),
                         "direction": "toward_malignant" if s > 0 else "toward_benign" if s < 0 else "neutral"})
    contribs.sort(key=lambda c: c["abs_shap_value"], reverse=True)
    top_k = max(1, min(int(top_k), len(FEATURE_NAMES)))
    top = contribs[:top_k]
    rest = sum(c["shap_value"] for c in contribs[top_k:])

    return {
        "model": name,
        "model_display_name": MODEL_DISPLAY_NAMES[name],
        "explainer": exp.kind,
        "output_space": exp.output_space,
        "base_value": base,
        "model_output": out,
        "additivity_check": {"base_plus_sum": base + float(vals.sum()), "model_output": out,
                             "abs_error": abs(base + float(vals.sum()) - out),
                             "exact": exp.kind != "KernelExplainer"},
        "prediction": {"predicted_class": "Malignant" if p >= 0.5 else "Benign", "probability_malignant": p},
        "top_contributions": top,
        "other_features_sum": float(rest),
        "all_contributions": contribs,
        "chart": {"labels": [c["display_name"] for c in top], "features": [c["feature"] for c in top],
                  "values": [c["shap_value"] for c in top],
                  "colors": ["malignant" if c["shap_value"] > 0 else "benign" for c in top]},
        "interpretation_notes": INTERPRETATION_NOTES,
        "disclaimer": DISCLAIMER,
    }


# ----------------------------------------------------------------------------- global importance
def build_global_importance(verbose: bool = True) -> dict:
    """Mean |SHAP| per feature on training samples (no labels used). Cached to models/global_importance.json."""
    reg = get_registry()
    result = {}
    for name in reg.models:
        n = 60 if name == "svm" else len(reg.train_features)  # KernelExplainer is slow
        X = reg.train_features.sample(n=n, random_state=RANDOM_STATE) if n < len(reg.train_features) \
            else reg.train_features
        if verbose:
            print(f"Global SHAP for {name} on {len(X)} training samples ...")
        exp = get_explainer(name)
        vals, _ = exp.shap_values(X)
        imp = np.abs(vals).mean(axis=0)
        mean_signed = vals.mean(axis=0)
        order = np.argsort(-imp)
        result[name] = {
            "model_display_name": MODEL_DISPLAY_NAMES[name], "explainer": exp.kind,
            "output_space": exp.output_space, "n_samples": int(len(X)),
            "method": "mean absolute SHAP value over training samples",
            "features": [{"feature": FEATURE_NAMES[i], "display_name": feature_display_name(FEATURE_NAMES[i]),
                          "mean_abs_shap": float(imp[i]), "mean_shap": float(mean_signed[i])} for i in order],
        }
    GLOBAL_PATH.write_text(json.dumps(result, indent=2))
    _load_global.cache_clear()
    get_global_importance.cache_clear()
    return result


@lru_cache(maxsize=1)
def _load_global() -> dict:
    if not GLOBAL_PATH.exists():
        return build_global_importance(verbose=False)
    return json.loads(GLOBAL_PATH.read_text())


@lru_cache(maxsize=None)
def get_global_importance(model_name: str | None = None) -> dict:
    name, _ = get_registry().get_model(model_name)
    data = dict(_load_global()[name])
    data["model"] = name
    data["notes"] = INTERPRETATION_NOTES[1:]
    return data


if __name__ == "__main__":
    for name, d in build_global_importance().items():
        print(f"\n{name} ({d['explainer']}, {d['output_space']}) top 8:")
        for f in d["features"][:8]:
            print(f"  {f['feature']:26} mean|SHAP|={f['mean_abs_shap']:.4f}")
