import type { CompareResponse, PredictResponse, Reliability, ReliabilityLevel } from "../api/types";

const SEVERITY: Record<ReliabilityLevel, number> = { no_flags: 0, caution: 1, unreliable: 2 };

/**
 * Overall status for one analysis: the more severe of the backend's /predict and /compare-models summaries.
 * The PDF report uses the same rule, so the web page and the report never disagree.
 */
export function overallReliability(p: PredictResponse, c: CompareResponse | null): Reliability {
  if (!c || SEVERITY[p.reliability.level] >= SEVERITY[c.reliability.level]) return p.reliability;
  return { ...c.reliability, show_probability: p.reliability.show_probability };
}

export const RELIABILITY_LABEL: Record<ReliabilityLevel, string> = {
  unreliable: "Not reliable",
  caution: "Needs caution",
  no_flags: "Looks reliable",
};

/** "NN% malignant-like" / "NN% benign-like" (never 100%). Same rule as backend report.model_label. */
export function modelLabel(pMalignant: number): { text: string; pct: number; malignant: boolean } {
  const malignant = pMalignant >= 0.5;
  const pct = (malignant ? pMalignant : 1 - pMalignant) * 100;
  return { text: `${pct >= 99.5 ? ">99" : Math.round(pct)}% ${malignant ? "malignant-like" : "benign-like"}`, pct, malignant };
}

export interface CheckCard { id: string; title: string; big: string; small: string }

/** Warning cards on the result screen. Keep wording in sync with backend app/services/report.py::check_cards. */
export function checkCards(p: PredictResponse, c: CompareResponse | null): CheckCard[] {
  const cards: CheckCard[] = [];
  const ood = p.out_of_distribution;
  if (ood.is_out_of_distribution) {
    cards.push({ id: "ood", title: "Unfamiliar input", big: "This input is outside the data the models were trained on.",
      small: "The probability is withheld because it would not be reliable." });
  }
  const u = p.uncertainty;
  if (u.is_uncertain) {
    cards.push({ id: "borderline", title: "Borderline result", big: "The primary model is unsure.",
      small: `Its probability is inside the uncertainty band (${u.band.lower.toFixed(2)}-${u.band.upper.toFixed(2)}), where the model abstains.` });
  }
  if (c && !c.agreement.all_agree) {
    const votes = c.models.map((m) => `${m.model_display_name}: ${m.predicted_class.toLowerCase()}-like`).join(", ");
    cards.push({ id: "disagree", title: "Models disagree", big: "The three models do not agree.", small: `${votes}.` });
  }
  const cc = p.class_consistency;
  if (cc?.available && cc.agrees_with_prediction === false) {
    cards.push({ id: "second", title: "Second opinion disagrees", big: "“Treat this result as unreliable.”",
      small: `Its measurements look closer to ${(cc.closer_class ?? "").toLowerCase()} samples than the models suggest.` });
  }
  if (!ood.is_out_of_distribution && ood.rare_features.length) {
    cards.push({ id: "rare", title: "Unusual values", big: "Some values are at the edge of the training data.", small: ood.message });
  }
  return cards;
}
