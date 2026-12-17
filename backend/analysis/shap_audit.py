"""
Audit SHAP output for all three models: zero contributions, additivity, and (for the SVM's
KernelExplainer) the effect of l1_reg feature selection and nsamples on accuracy and stability.

Run from backend/:  python -m analysis.shap_audit
Uses training data only (no test-set decisions).
"""

import inspect
import time

import numpy as np
import pandas as pd
import shap

from app.config import FEATURE_NAMES, RANDOM_STATE
from app.services.explainability import explain, get_explainer
from app.services.prediction import get_registry


def kernel_values(exp, X, nsamples, l1_reg, seed):
    np.random.seed(seed)
    v = exp.explainer.shap_values(exp._prep(X), nsamples=nsamples, l1_reg=l1_reg, silent=True)
    return np.asarray(v).reshape(len(X), -1)


def main() -> None:
    print("shap", shap.__version__)
    src = inspect.getsource(shap.explainers._kernel.KernelExplainer.solve)
    print("KernelExplainer.solve l1_reg logic:")
    for line in src.splitlines():
        if any(k in line for k in ("l1_reg", "num_features", "fraction_evaluated", '"auto"')):
            print("   ", line.strip())

    reg = get_registry()
    X = reg.train_features.sample(n=5, random_state=RANDOM_STATE)
    print("\n=== Current API explanations (5 training samples) ===")
    for m in reg.models:
        zeros, errs = [], []
        for _, row in X.iterrows():
            e = explain(row.to_dict(), m, top_k=30)
            v = np.array([c["shap_value"] for c in e["all_contributions"]])
            zeros.append(int((v == 0).sum()))
            errs.append(e["additivity_check"]["abs_error"])
        print(f"  {m:20} exact zeros per sample: {zeros}  max additivity error {max(errs):.1e}")

    svm = get_explainer("svm")
    print("\n=== SVM KernelExplainer: l1_reg x nsamples (5 training samples, 3 seeds each) ===")
    # "Reference" = very large nsamples with no feature selection: best available estimate
    ref = kernel_values(svm, X, 20000, 0, RANDOM_STATE)
    out = svm.model_output(X)
    print(f"  reference: nsamples=20000, l1_reg=0; additivity max err "
          f"{np.max(np.abs(ref.sum(1) + svm.explainer.expected_value - out)):.1e}")
    rows = []
    for l1 in ("auto", 0):
        for ns in (1000, 2048, 4096, 8192):
            t = time.perf_counter()
            runs = [kernel_values(svm, X, ns, l1, s) for s in (1, 2, 3)]
            dt = (time.perf_counter() - t) / (3 * len(X))
            R = np.stack(runs)
            zeros = float((R == 0).sum(axis=2).mean())
            seed_sd = float(R.std(axis=0).mean())                      # instability across seeds
            err_ref = float(np.abs(R - ref).mean())                    # deviation from reference
            scale = float(np.abs(ref).mean())
            top5 = np.mean([len(set(np.argsort(-np.abs(r[i]))[:5]) & set(np.argsort(-np.abs(ref[i]))[:5])) / 5
                            for r in runs for i in range(len(X))])
            add = float(np.max(np.abs(R.sum(2) + svm.explainer.expected_value - out)))
            rows.append({"l1_reg": l1, "nsamples": ns, "sec_per_sample": round(dt, 3), "zeros_per_sample": zeros,
                         "seed_sd/|ref|": round(seed_sd / scale, 4), "mean_abs_err/|ref|": round(err_ref / scale, 4),
                         "top5_overlap_with_ref": round(float(top5), 3), "max_additivity_err": f"{add:.1e}"})
    print(pd.DataFrame(rows).to_string(index=False))
    print(f"\n  mean |SHAP| of reference = {np.abs(ref).mean():.4f}; features = {len(FEATURE_NAMES)}")


def row73_and_timing() -> None:
    """Row 73 (documented false negative) explanations with the fix, and per-explanation latency."""
    from load_data import load_features_target
    X, _ = load_features_target()
    row = X.loc[73].to_dict()
    print("row 73 top-6 SHAP (all 30 features estimated):")
    for m in ("svm", "logistic_regression", "random_forest"):
        e = explain(row, m, top_k=6)
        print(f"  {m:20}", ", ".join(f"{c['feature']} {c['shap_value']:+.3f}" for c in e["top_contributions"]))
    S = get_registry().train_features.sample(n=10, random_state=1)
    print("explanation latency (10 training samples):")
    for m in ("svm", "logistic_regression", "random_forest"):
        t = time.perf_counter()
        for _, r in S.iterrows():
            explain(r.to_dict(), m)
        print(f"  {m:20} {(time.perf_counter() - t) / len(S) * 1000:.0f} ms")


if __name__ == "__main__":
    import sys
    row73_and_timing() if "--row73" in sys.argv else main()
