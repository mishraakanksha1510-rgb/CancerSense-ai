/** Never show 1.000 / 100% for a model probability; it would read as certainty. */
export function prob(p: number | null | undefined, digits = 3): string {
  if (p === null || p === undefined || Number.isNaN(p)) return "—";
  if (p > 0.999) return ">0.999";
  if (p < 0.001) return "<0.001";
  return p.toFixed(digits);
}

/** Empirical evaluation metrics (accuracy, recall, …) are exact counts-based values: show them as-is. */
export function metric(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toFixed(digits);
}

export function pct(p: number | null | undefined, digits = 1): string {
  if (p === null || p === undefined || Number.isNaN(p)) return "—";
  return `${(p * 100).toFixed(digits)}%`;
}

export function num(v: number | null | undefined, digits = 4): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return Number(v.toPrecision(digits)).toString();
}

export function signed(v: number, digits = 3): string {
  return `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(digits)}`;
}

export function dateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export const MODEL_ORDER = ["logistic_regression", "random_forest", "svm"] as const;

/** Fixed categorical colours (validated for the dark card surface; colour follows the model, never its rank). */
export const MODEL_COLORS: Record<string, string> = {
  logistic_regression: "#2A78D6",
  svm: "#1C9770",
  random_forest: "#B7791F",
};

export const SHAP_COLORS = { malignant: "#C8553D", benign: "#2A78D6" } as const;

export const SHORT_MODEL: Record<string, string> = {
  logistic_regression: "Logistic Regression",
  random_forest: "Random Forest",
  svm: "SVM (RBF)",
};
