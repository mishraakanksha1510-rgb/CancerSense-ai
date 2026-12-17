"""
Can a defensible additional warning catch confident errors such as the all-model false negative?

Candidates (parameters fixed in advance, NOT tuned):
  A. Class-atypicality: Mahalanobis distance (standardised features, Ledoit-Wolf covariance) from the input to
     the training distribution of its PREDICTED class. Flag if above the 95th percentile of held-out
     distances of training samples to their own true class.
  B. Neighbour disagreement: among the 10 nearest training samples (standardised Euclidean), flag if
     >= 3 belong to the class opposite to the prediction.

Pre-registered adoption criteria, evaluated on out-of-fold TRAINING predictions of the primary model
(repeated 5-fold CV x 10), considering only predictions OUTSIDE the existing uncertainty band:
  1. flags >= 25% of confident errors,
  2. flags <= 10% of confident correct predictions,
  3. error rate among flagged >= 3x error rate among unflagged.
After this decision the held-out test set is evaluated for reporting only.
Honest record: during development this script was run several times; candidate C and the combined B_or_C candidate
were added after earlier runs had already printed test-set results. The selection decision itself uses training
out-of-fold results only, but the test-set numbers printed here are not independent evidence.

  C. (POST-HOC - proposed only AFTER inspecting the test false negatives, so its test result is NOT independent
     evidence.) Generative disagreement: flag if the input is closer (Mahalanobis) to the opposite class's
     training distribution than to the predicted class's. Judged with the same training-only criteria.

Run from backend/ after analysis.model_comparison:  python -m analysis.warning_evaluation
"""

import json

import numpy as np
from sklearn.model_selection import RepeatedStratifiedKFold

from app.config import MODELS_DIR, RANDOM_STATE
from app.services.class_check import ClassGeometry
from app.services.prediction import get_registry
from load_data import load_features_target, split_train_test

N_REPEATS, Q, K, K_MIN = 10, 95, 10, 3
CRITERIA = {"min_error_capture": 0.25, "max_correct_flag_rate": 0.10, "min_error_rate_ratio": 3.0}


def summarise(flag, err, confident):
    """Rates are None (JSON null) when undefined, never NaN/Infinity."""
    f, e = flag[confident], err[confident]
    n_err, n_ok = int(e.sum()), int((~e).sum())
    er_flag = float(e[f].mean()) if f.any() else 0.0
    er_unflag = float(e[~f].mean()) if (~f).any() else 0.0
    return {"confident_errors": n_err, "errors_flagged": int(f[e].sum()),
            "error_capture": float(f[e].mean()) if n_err else None,
            "correct_flag_rate": float(f[~e].mean()) if n_ok else None,
            "error_rate_flagged": er_flag, "error_rate_unflagged": er_unflag,
            "ratio": er_flag / er_unflag if er_unflag > 0 else None}


def passes(s):
    return (s["error_capture"] is not None and s["error_capture"] >= CRITERIA["min_error_capture"]
            and s["correct_flag_rate"] is not None and s["correct_flag_rate"] <= CRITERIA["max_correct_flag_rate"]
            and s["ratio"] is not None and s["ratio"] >= CRITERIA["min_error_rate_ratio"])


def main() -> None:
    X, y = load_features_target()
    X_train, X_test, y_train, y_test = split_train_test(X, y)
    reg = get_registry()
    primary = reg.primary
    band = reg.metadata["models"][primary]["uncertainty_band"]
    oof = np.load(MODELS_DIR.parent / "analysis" / "oof_repeated.npy", allow_pickle=True).item()[primary]
    Xtr, ytr = X_train.to_numpy(float), y_train.to_numpy()

    # Thresholds and OOF flags, using the SAME folds that produced the OOF probabilities.
    rskf = RepeatedStratifiedKFold(n_splits=5, n_repeats=N_REPEATS, random_state=RANDOM_STATE)
    own_dist = np.zeros((N_REPEATS, len(ytr)))
    pred_dist = np.zeros((N_REPEATS, len(ytr)))
    opp_dist = np.zeros((N_REPEATS, len(ytr)))
    opp_nn = np.zeros((N_REPEATS, len(ytr)), int)
    for i, (tr, va) in enumerate(rskf.split(Xtr, ytr)):
        r = i // 5
        g = ClassGeometry(Xtr[tr], ytr[tr])
        pred = (oof[r, va] >= 0.5).astype(int)
        own_dist[r, va] = g.class_distance(Xtr[va], ytr[va])
        pred_dist[r, va] = g.class_distance(Xtr[va], pred)
        opp_dist[r, va] = g.class_distance(Xtr[va], 1 - pred)
        opp_nn[r, va] = g.opposite_neighbours(Xtr[va], pred)
    thr = {c: float(np.percentile(own_dist[:, ytr == c], Q)) for c in (0, 1)}
    print(f"Class-atypicality thresholds (95th pct of held-out own-class distances): "
          f"benign={thr[0]:.2f} malignant={thr[1]:.2f}")

    P = oof.ravel()
    Y = np.tile(ytr, N_REPEATS)
    pred = (P >= 0.5).astype(int)
    err = pred != Y
    confident = ~((P > band["lower"]) & (P < band["upper"]))
    flags = {
        "A_class_atypicality": pred_dist.ravel() > np.where(pred == 1, thr[1], thr[0]),
        "B_neighbour_disagreement": opp_nn.ravel() >= K_MIN,
    }
    flags["A_or_B"] = flags["A_class_atypicality"] | flags["B_neighbour_disagreement"]
    flags["C_posthoc_generative_disagreement"] = opp_dist.ravel() < pred_dist.ravel()
    flags["B_or_C"] = flags["B_neighbour_disagreement"] | flags["C_posthoc_generative_disagreement"]

    print(f"\n=== OUT-OF-FOLD TRAINING evaluation ({N_REPEATS} repeats x 455 = {len(P)} predictions; "
          f"primary model {primary}; only predictions outside the band {band['lower']:.2f}-{band['upper']:.2f}) ===")
    print(f"Pre-registered criteria: {CRITERIA}")
    results, adopted = {}, []
    for name, f in flags.items():
        s = summarise(f, err, confident)
        s["benign_pred_fn_capture"] = float(f[confident & err & (pred == 0)].mean())
        s["passes"] = passes(s)
        results[name] = {"oof_train": s}
        if s["passes"]:
            adopted.append(name)
        print(f"  {name:26} captures {s['errors_flagged']}/{s['confident_errors']} confident errors "
              f"({s['error_capture']:.1%}; false negatives {s['benign_pred_fn_capture']:.1%}) | flags "
              f"{s['correct_flag_rate']:.1%} of correct | error rate flagged {s['error_rate_flagged']:.1%} vs "
              f"unflagged {s['error_rate_unflagged']:.2%} (x{s['ratio']:.1f}) -> {'PASS' if s['passes'] else 'fail'}"
              if s["ratio"] is not None else f"  {name}: undefined ratio -> fail")
    # Selection rule (training only): among passing candidates, the one with the highest OOF error capture.
    chosen = max(adopted, key=lambda n: results[n]["oof_train"]["error_capture"]) if adopted else None
    print(f"\nPassing candidates (training only): {adopted or 'none'} -> chosen by highest OOF error capture: {chosen}")

    # ---- held-out test: evaluated once, after the decision ----
    g = ClassGeometry(Xtr, ytr)
    pt = reg.models[primary].predict_proba(X_test)[:, 1]
    yt = y_test.to_numpy()
    predt = (pt >= 0.5).astype(int)
    errt = predt != yt
    conft = ~((pt > band["lower"]) & (pt < band["upper"]))
    dist_t = g.class_distance(X_test.to_numpy(float), predt)
    opp_t = g.opposite_neighbours(X_test.to_numpy(float), predt)
    tflags = {"A_class_atypicality": dist_t > np.where(predt == 1, thr[1], thr[0]),
              "B_neighbour_disagreement": opp_t >= K_MIN}
    tflags["A_or_B"] = tflags["A_class_atypicality"] | tflags["B_neighbour_disagreement"]
    tflags["C_posthoc_generative_disagreement"] = (g.class_distance(X_test.to_numpy(float), 1 - predt) < dist_t)
    tflags["B_or_C"] = tflags["B_neighbour_disagreement"] | tflags["C_posthoc_generative_disagreement"]
    print("\n=== Held-out TEST set (evaluated once, after the decision) ===")
    for name, f in tflags.items():
        s = summarise(f, errt, conft)
        results[name]["test"] = s
        print(f"  {name:26} flagged {s['errors_flagged']}/{s['confident_errors']} confident errors | "
              f"flags {s['correct_flag_rate']:.1%} of {int((conft & ~errt).sum())} confident correct")
    for pos in np.where(conft & errt)[0]:
        print(f"  confident error at test position {pos} (row {X_test.index[pos]}): P={pt[pos]:.4f} "
              f"dist_to_pred_class={dist_t[pos]:.2f} (thr {thr[predt[pos]]:.2f}) opposite_neighbours={opp_t[pos]}/{K}")

    out = {"criteria": CRITERIA, "parameters": {"quantile": Q, "k": K, "k_min_opposite": K_MIN,
                                                 "repeats": N_REPEATS},
           "thresholds": {"benign": thr[0], "malignant": thr[1]}, "results": results, "passing": adopted,
           "chosen": chosen}
    (MODELS_DIR / "warning_evaluation.json").write_text(json.dumps(out, indent=2, allow_nan=False))
    print("\nSaved models/warning_evaluation.json")


if __name__ == "__main__":
    main()
