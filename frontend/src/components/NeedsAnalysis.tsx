import { FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { useAnalysis, type Analysis } from "../context/AnalysisContext";
import { ButtonLink, EmptyState } from "./ui";

/** Renders children only when the user has submitted a real analysis; otherwise an empty state. */
export function NeedsAnalysis({ children, what }: { children: (a: Analysis) => ReactNode; what: string }) {
  const { analysis } = useAnalysis();
  if (!analysis) {
    return (
      <EmptyState
        icon={<FlaskConical className="h-8 w-8" aria-hidden />}
        title="No analysis yet"
        action={<ButtonLink to="/predict">Enter the 30 features</ButtonLink>}
      >
        {what} is computed by the backend for a sample you submit. Submit measurements on the Prediction page first.
      </EmptyState>
    );
  }
  return <>{children(analysis)}</>;
}
