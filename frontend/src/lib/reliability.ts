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
  no_flags: "No warnings raised",
};
