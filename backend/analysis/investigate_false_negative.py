"""
Investigate held-out test samples that are malignant but predicted Benign by ALL models
without any warning. Read-only: does not modify data, split, models or metrics.

Run from backend/:  python -m analysis.investigate_false_negative
"""

import numpy as np
import pandas as pd

from app.config import FEATURE_NAMES
from app.services.explainability import explain
from app.services.prediction import compare_models, get_registry, predict
from load_data import load_features_target, split_train_test


def main() -> None:
    X, y = load_features_target()
    X_train, X_test, y_train, y_test = split_train_test(X, y)
    reg = get_registry()
    yt = y_test.to_numpy()

    probs = {n: m.predict_proba(X_test)[:, 1] for n, m in reg.models.items()}
    all_benign = np.all(np.vstack([p < 0.5 for p in probs.values()]), axis=0)
    targets = np.where(all_benign & (yt == 1))[0]
    print(f"Malignant test samples predicted Benign by all 3 models: {len(targets)}")

    # Class-conditional training statistics for context
    Xb, Xm = X_train[y_train == 0], X_train[y_train == 1]
    Z_train = (X_train - X_train.mean()) / X_train.std()

    for pos in targets:
        row = X_test.iloc[pos]
        feats = row.to_dict()
        print("\n" + "=" * 100)
        print(f"Test position {pos} | dataset row index {X_test.index[pos]} | true label: Malignant")

        print("\n-- Model outputs (raw score -> calibrated probability) --")
        for n, m in reg.models.items():
            raw = float(m.raw_score(row.to_frame().T)[0])
            band = reg.metadata["models"][n]["uncertainty_band"]
            print(f"  {n:20} raw={raw:+.3f}  P(malignant)={probs[n][pos]:.4f}  "
                  f"band=({band['lower']:.2f},{band['upper']:.2f})  inside_band={band['lower'] < probs[n][pos] < band['upper']}")

        p = predict(feats)
        c = compare_models(feats)
        ood = p["out_of_distribution"]
        print(f"\n-- Warnings produced by the API -- predict: {p['warnings']} | compare: {c['warnings']}")
        print(f"-- OOD -- outside_range={[o['feature'] for o in ood['features_outside_training_range']]} "
              f"rare={[o['feature'] for o in ood['rare_features']]} mahalanobis={ood['mahalanobis_distance']:.2f} "
              f"(threshold {ood['mahalanobis_threshold']:.2f})")

        print("\n-- Feature values vs. training class medians (percentile within benign / malignant training samples) --")
        rows = []
        for f in FEATURE_NAMES:
            v = row[f]
            rows.append({"feature": f, "value": v, "benign_median": Xb[f].median(), "malignant_median": Xm[f].median(),
                         "pct_in_benign": (Xb[f] <= v).mean() * 100, "pct_in_malignant": (Xm[f] <= v).mean() * 100})
        df = pd.DataFrame(rows)
        closer_to = np.where((df.value - df.benign_median).abs() < (df.value - df.malignant_median).abs(), "benign", "malignant")
        df["closer_to"] = closer_to
        print(df.to_string(index=False, float_format=lambda v: f"{v:.4g}"))
        print(f"\nFeatures closer to the benign median: {(closer_to == 'benign').sum()}/30")

        print("\n-- Nearest training neighbours (standardised Euclidean) --")
        z = (row - X_train.mean()) / X_train.std()
        d = np.sqrt(((Z_train - z) ** 2).sum(axis=1))
        nn = d.nsmallest(15)
        labels = y_train.loc[nn.index].to_numpy()
        for k in (5, 10, 15):
            print(f"  k={k:2}: malignant neighbours = {labels[:k].sum()}/{k}")
        print(f"  nearest distances: {np.round(nn.to_numpy()[:5], 2).tolist()}")

        print("\n-- SHAP (top 6 per model) --")
        for n in reg.models:
            e = explain(feats, n, top_k=6)
            print(f"  {n:20} ({e['explainer']}): " + ", ".join(
                f"{t['feature']} {t['shap_value']:+.3f}" for t in e["top_contributions"]))

    # How unusual is a malignant sample scoring this low? Out-of-fold TRAINING view only.
    print("\n" + "=" * 100)
    print("Context from training data only (out-of-fold calibrated probabilities are recomputed in analysis/model_comparison.py)")


if __name__ == "__main__":
    main()
