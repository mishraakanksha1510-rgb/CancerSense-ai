"""
train.py - Train, select, calibrate and evaluate all CancerSense AI models.

Run once (from backend/):  python train.py
Artifacts written to models/: *.joblib, metadata.json, metrics.json, feature_stats.json
"""

from load_data import load_features_target, split_train_test
from app.services.model_training import train_all


def main() -> None:
    X, y = load_features_target()
    X_train, X_test, y_train, y_test = split_train_test(X, y)
    print(f"Train: {len(y_train)} rows | Test: {len(y_test)} rows (test set held out until final evaluation)\n")

    out = train_all(X_train, X_test, y_train, y_test)
    meta, metrics = out["metadata"], out["metrics"]

    print("\n=== Training cross-validation (mean ± std, 5-fold, training data only) ===")
    cols = ["accuracy", "precision", "recall", "specificity", "f1", "roc_auc"]
    print(f"{'model':22}" + "".join(f"{c:>18}" for c in cols))
    for name, r in metrics["cross_validation_train"].items():
        print(f"{name:22}" + "".join(f"{r[c]['mean']:>11.4f}±{r[c]['std']:.4f}" for c in cols))

    print(f"\nPrimary model: {meta['primary_model']}\n{meta['selection_rationale']}")

    print("\n=== Held-out TEST set (114 samples, calibrated probabilities, threshold 0.5) ===")
    print(f"{'model':22}" + "".join(f"{c:>12}" for c in cols) + f"{'FN':>5}{'FP':>5}")
    for name, r in metrics["test"].items():
        print(f"{name:22}" + "".join(f"{r[c]:>12.4f}" for c in cols)
              + f"{r['false_negatives']:>5}{r['false_positives']:>5}")

    print("\n=== Uncertainty band (chosen on out-of-fold TRAINING predictions) and its TEST behaviour ===")
    for name, m in meta["models"].items():
        b, u = m["uncertainty_band"], metrics["test"][name]["uncertainty"]
        print(f"{name:22} band=({b['lower']:.2f}, {b['upper']:.2f}) "
              f"val_err_outside={b['validation_error_outside_band']:.4f} val_cov={b['validation_coverage']:.3f} | "
              f"test flagged={u['n_flagged_uncertain']} confident_cov={u['coverage_confident']:.3f} "
              f"errors confident/uncertain={u['errors_among_confident']}/{u['errors_among_uncertain']} "
              f"FN_confident={u['false_negatives_among_confident']}")
    print("\nBest hyper-parameters:")
    for name, m in meta["models"].items():
        print(f"  {name}: {m['best_params']}")

    # Global SHAP importance is precomputed so the API never does heavy work per request.
    from app.services import prediction
    from app.services.explainability import build_global_importance, get_explainer
    prediction.get_registry.cache_clear()
    get_explainer.cache_clear()
    print()
    build_global_importance()
    print("Saved models/global_importance.json")

    # Training-only model comparison and second-opinion warning evaluation (see analysis/).
    from analysis import model_comparison, warning_evaluation
    print("\n" + "=" * 80 + "\nModel comparison (repeated CV on training data)")
    model_comparison.main()
    print("\n" + "=" * 80 + "\nSecond-opinion warning evaluation")
    warning_evaluation.main()
    prediction.get_registry.cache_clear()


if __name__ == "__main__":
    main()
