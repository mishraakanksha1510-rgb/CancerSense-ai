import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { CompareResponse, Features, ModelName, PredictResponse } from "../api/types";

/**
 * Holds the user's most recent submitted input and the REAL backend responses for it.
 * Persisted to sessionStorage (per tab) so a page refresh keeps the analysis; nothing is fabricated.
 */
export interface Analysis {
  features: Features;
  model?: ModelName;
  source: string; // "manual entry", "public WDBC example (ID 842302)", "pasted values"
  submittedAt: string;
  prediction: PredictResponse;
  comparison: CompareResponse | null;
  /** Set when the input exactly matches a held-out test sample (from GET /test-samples). */
  testSample?: { dataset_row: number; label: "benign" | "malignant" } | null;
}

interface Ctx {
  analysis: Analysis | null;
  setAnalysis: (a: Analysis) => void;
  clear: () => void;
}

const KEY = "cancersense.analysis.v1";
const AnalysisContext = createContext<Ctx | null>(null);

function load(): Analysis | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Analysis) : null;
  } catch {
    return null;
  }
}

export function AnalysisProvider({ children }: { children: ReactNode }) {
  const [analysis, setState] = useState<Analysis | null>(load);
  const setAnalysis = useCallback((a: Analysis) => {
    setState(a);
    try { sessionStorage.setItem(KEY, JSON.stringify(a)); } catch { /* storage unavailable: keep in memory */ }
  }, []);
  const clear = useCallback(() => {
    setState(null);
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  }, []);
  const value = useMemo(() => ({ analysis, setAnalysis, clear }), [analysis, setAnalysis, clear]);
  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>;
}

export function useAnalysis(): Ctx {
  const ctx = useContext(AnalysisContext);
  if (!ctx) throw new Error("useAnalysis must be used inside AnalysisProvider");
  return ctx;
}
