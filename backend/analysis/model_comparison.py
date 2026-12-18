"""
Careful SVM vs Logistic Regression (and Random Forest) comparison.

Selection evidence uses TRAINING data only: repeated stratified 5-fold CV (10 repeats) of the
full deployed procedure (fixed tuned hyper-parameters + Platt calibration fitted inside each
outer-training fold). Test-set numbers are reported separately for transparency, never for selection.

Run from backend/:  python -m analysis.model_comparison
Writes models/model_comparison.json
"""

import json

import numpy as np
from scipy.stats import binomtest
from sklearn.base import clone
from sklearn.metrics import (
    average_precision_score, brier_score_loss, log_loss, recall_score, roc_auc_score,
)
from sklearn.model_selection import RepeatedStratifiedKFold

from app.config import COMPARISON_FOLDS, COMPARISON_REPEATS, MODELS_DIR, RANDOM_STATE
from app.services.model_training import build_candidates, fit_calibrated
from app.services.prediction import get_registry
from load_data import load_features_target, split_train_test

N_REPEATS = COMPARISON_REPEATS


def ece(y, p, bins=10):
    """Expected calibration error with equal-width bins."""
    idx = np.minimum((p * bins).astype(int), bins - 1)
    return float(sum(abs(p[idx == b].mean() - y[idx == b].mean()) * (idx == b).mean()
                     for b in range(bins) if (idx == b).any()))


def fold_metrics(y, p):
    pred = (p >= 0.5).astype(int)
    return {"recall": recall_score(y, pred), "specificity": recall_score(y, pred, pos_label=0),
            "roc_auc": roc_auc_score(y, p), "pr_auc": average_precision_score(y, p),
            "brier": brier_score_loss(y, p), "log_loss": log_loss(y, np.clip(p, 1e-6, 1 - 1e-6), labels=[0, 1]),
            "fn": int(((pred == 0) & (y == 1)).sum()), "fp": int(((pred == 1) & (y == 0)).sum())}


def main() -> None:
    X, y = load_features_target()
    X_train, X_test, y_train, y_test = split_train_test(X, y)
    reg = get_registry()
    names = list(reg.models)
    tuned = {}
    for n in names:
        pipe, _ = build_candidates()[n]
        params = {f"clf__{k}": v for k, v in reg.metadata["models"][n]["best_params"].items()}
        tuned[n] = pipe.set_params(**params)

    rskf = RepeatedStratifiedKFold(n_splits=COMPARISON_FOLDS, n_repeats=N_REPEATS, random_state=RANDOM_STATE)
    per_fold = {n: [] for n in names}
    oof = {n: np.zeros((N_REPEATS, len(y_train))) for n in names}
    ytr = y_train.to_numpy()
    for i, (tr, va) in enumerate(rskf.split(X_train, y_train)):
        rep = i // 5
        for n in names:
            model, _ = fit_calibrated(n, clone(tuned[n]), X_train.iloc[tr], y_train.iloc[tr])
            p = model.predict_proba(X_train.iloc[va])[:, 1]
            oof[n][rep, va] = p
            per_fold[n].append(fold_metrics(ytr[va], p))

    keys = ["recall", "specificity", "roc_auc", "pr_auc", "brier", "log_loss", "fn", "fp"]
    summary = {}
    print(f"\n=== Repeated stratified CV on TRAINING data ({N_REPEATS}x5 folds, calibrated probabilities) ===")
    print(f"{'model':20}" + "".join(f"{k:>18}" for k in keys))
    for n in names:
        arr = {k: np.array([f[k] for f in per_fold[n]]) for k in keys}
        rep_ece = [ece(ytr, oof[n][r]) for r in range(N_REPEATS)]
        rep_fn = [int(((oof[n][r] < 0.5) & (ytr == 1)).sum()) for r in range(N_REPEATS)]
        summary[n] = {k: {"mean": float(arr[k].mean()), "std": float(arr[k].std())} for k in keys}
        summary[n]["ece_per_repeat"] = {"mean": float(np.mean(rep_ece)), "std": float(np.std(rep_ece))}
        summary[n]["oof_false_negatives_per_repeat"] = {"mean": float(np.mean(rep_fn)), "min": min(rep_fn),
                                                         "max": max(rep_fn)}
        print(f"{n:20}" + "".join(f"{arr[k].mean():>11.4f}±{arr[k].std():.4f}" for k in keys))
    for n in names:
        print(f"  {n:20} OOF ECE={summary[n]['ece_per_repeat']['mean']:.4f}  OOF false negatives per full pass "
              f"(of {int(ytr.sum())} malignant): mean {summary[n]['oof_false_negatives_per_repeat']['mean']:.1f} "
              f"[{summary[n]['oof_false_negatives_per_repeat']['min']}-{summary[n]['oof_false_negatives_per_repeat']['max']}]")

    print("\n=== Paired fold differences: SVM - Logistic Regression (same folds) ===")
    paired = {}
    for k in keys:
        d = np.array([a[k] - b[k] for a, b in zip(per_fold["svm"], per_fold["logistic_regression"])])
        better = "svm" if k not in ("brier", "log_loss", "fn", "fp") else "logistic_regression"
        paired[k] = {"mean_diff": float(d.mean()), "std_diff": float(d.std()),
                     "svm_better_folds": int((d > 0).sum() if better == "svm" else (d < 0).sum()),
                     "lr_better_folds": int((d < 0).sum() if better == "svm" else (d > 0).sum()),
                     "ties": int((d == 0).sum())}
        print(f"  {k:12} mean diff {d.mean():+.4f} (sd {d.std():.4f}) | SVM better in {paired[k]['svm_better_folds']}, "
              f"LR better in {paired[k]['lr_better_folds']}, ties {paired[k]['ties']} of {len(d)} folds")

    # ---- held-out test set: reported for transparency only ----
    print("\n=== Held-out TEST set (reporting only - not used for any decision) ===")
    yt = y_test.to_numpy()
    test = {}
    for n in names:
        p = reg.models[n].predict_proba(X_test)[:, 1]
        test[n] = {**fold_metrics(yt, p), "ece": ece(yt, p)}
        test[n]["_pred"] = (p >= 0.5).astype(int)
        print(f"  {n:20} " + "  ".join(f"{k}={test[n][k]:.4f}" if isinstance(test[n][k], float) else f"{k}={test[n][k]}"
                                     for k in keys + ["ece"]))
    a, b = test["svm"]["_pred"] == yt, test["logistic_regression"]["_pred"] == yt
    only_lr, only_svm = int((~a & b).sum()), int((a & ~b).sum())
    mc = binomtest(only_lr, only_lr + only_svm, 0.5).pvalue if only_lr + only_svm else 1.0
    print(f"  Discordant test samples: LR right & SVM wrong = {only_lr}, SVM right & LR wrong = {only_svm}; "
          f"exact McNemar p = {mc:.3f}")
    for n in names:
        del test[n]["_pred"]

    out = {"protocol": f"Repeated stratified 5-fold CV x{N_REPEATS} on the 455 training samples; hyper-parameters "
                       "fixed at the values tuned on the training set; Platt calibration refitted inside every "
                       "outer-training fold. Test set reported separately and not used for selection.",
           "cv": summary, "paired_svm_minus_lr": paired, "test_reporting_only": test,
           "test_mcnemar": {"lr_right_svm_wrong": only_lr, "svm_right_lr_wrong": only_svm, "p_value": mc}}
    (MODELS_DIR / "model_comparison.json").write_text(json.dumps(out, indent=2, allow_nan=False))
    np.save(MODELS_DIR.parent / "analysis" / "oof_repeated.npy", {n: oof[n] for n in names}, allow_pickle=True)
    print("\nSaved models/model_comparison.json")


if __name__ == "__main__":
    main()
