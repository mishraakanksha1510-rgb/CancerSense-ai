import { FlaskConical } from "lucide-react";
import { useState } from "react";
import { api } from "../api/client";
import type { Contribution, ModelName } from "../api/types";
import { ImportanceBars } from "../components/charts";
import { ButtonLink, Card, EmptyState, ErrorState, Loading, Notice, PageHeader } from "../components/ui";
import { useAnalysis } from "../context/AnalysisContext";
import { useBackend } from "../context/BackendContext";
import { SHAP_COLORS, SHORT_MODEL } from "../lib/format";
import { useApi } from "../lib/useApi";

const NOTE = "SHAP explains the model’s reasoning, not what causes cancer.";

/** Plain-language names for the 10 WDBC measurements (used for the one-line summary). */
const PLAIN: Record<string, string> = {
  radius: "The size of the cell nuclei (radius)",
  texture: "Uneven shading inside the nuclei (texture)",
  perimeter: "The length of the nucleus outline (perimeter)",
  area: "The area of the nuclei",
  smoothness: "Bumps along the cell outline (smoothness)",
  compactness: "How compact the nucleus shape is (compactness)",
  concavity: "Dents in the cell outline (concavity)",
  concave_points: "The number of dents in the outline (concave points)",
  symmetry: "Lopsided nuclei (symmetry)",
  fractal_dimension: "A rough, irregular outline (fractal dimension)",
};
const STAT: Record<string, string> = { mean: "average value", se: "variation between nuclei", worst: "worst value" };

function plainLine(top: Contribution): string {
  const i = top.feature.lastIndexOf("_");
  const base = PLAIN[top.feature.slice(0, i)] ?? top.display_name;
  const stat = STAT[top.feature.slice(i + 1)] ?? "";
  const dir = top.shap_value >= 0 ? "malignant" : "benign";
  // "Dents in the cell outline (concavity, worst value) pushed hardest towards malignant."
  const subject = base.endsWith(")") ? `${base.slice(0, -1)}, ${stat})` : `${base} (${stat})`;
  return `${subject} pushed hardest towards ${dir}.`;
}

const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;

/** Diverging bars with a centre axis: red to the right (towards malignant), blue to the left (towards benign). */
function DivergingBars({ items }: { items: Contribution[] }) {
  const max = Math.max(...items.map((c) => Math.abs(c.shap_value)), 1e-9);
  return (
    <div>
      <ul className="space-y-2.5" aria-label="SHAP contributions">
        {items.map((c) => {
          const w = (Math.abs(c.shap_value) / max) * 100;
          const pos = c.shap_value >= 0;
          return (
            <li key={c.feature} className="grid grid-cols-[minmax(7rem,12rem)_1fr] items-center gap-3 text-sm">
              <span className="truncate text-right text-ink" title={c.display_name}>{c.display_name}</span>
              <div className="relative grid h-7 grid-cols-2">
                <div className="flex justify-end border-r-2 border-ink/40 pr-0">
                  {!pos && <div className="flex h-7 items-center justify-start rounded-l-md pl-1.5 text-xs font-semibold text-white" style={{ width: `${Math.max(w, 14)}%`, background: SHAP_COLORS.benign }}>{signed(c.shap_value)}</div>}
                </div>
                <div className="flex justify-start">
                  {pos && <div className="flex h-7 items-center justify-end rounded-r-md pr-1.5 text-xs font-semibold text-white" style={{ width: `${Math.max(w, 14)}%`, background: SHAP_COLORS.malignant }}>{signed(c.shap_value)}</div>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap gap-5 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SHAP_COLORS.benign }} aria-hidden /> ← Towards benign</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SHAP_COLORS.malignant }} aria-hidden /> Towards malignant →</span>
      </div>
    </div>
  );
}

function SampleExplanation({ features, model, submittedAt }: { features: Record<string, number>; model: ModelName; submittedAt: string }) {
  const [all, setAll] = useState(false);
  const exp = useApi(() => api.explain(features, model, 30), [submittedAt, model]);
  if (exp.loading) return <Card title="Why this result"><Loading label="Computing SHAP values on the backend…" /></Card>;
  if (exp.error) return <Card title="Why this result"><ErrorState error={exp.error} onRetry={exp.reload} /></Card>;
  const e = exp.data!;
  const items = all ? e.all_contributions : e.all_contributions.slice(0, 5);
  return (
    <Card title="Why this result" subtitle={`${SHORT_MODEL[e.model]} (primary model) · ${e.explainer} · units: ${e.output_space}`}
      actions={<button onClick={() => setAll((s) => !s)} aria-pressed={all} className="focus-ring rounded-btn border border-card-line px-3 py-1.5 text-sm font-medium text-ink hover:border-brand">
        {all ? "Show top 5 only" : "Show all 30 features"}</button>}>
      <p className="mb-5 rounded-btn bg-brand-soft/60 px-4 py-3 font-medium text-brand-deep">{plainLine(e.all_contributions[0])}</p>
      <DivergingBars items={items} />
      <p className="mt-4 text-xs text-ink-muted">Base value {e.base_value.toFixed(3)} + all 30 contributions = model output {e.model_output.toFixed(3)}.</p>
    </Card>
  );
}

export default function Explainability() {
  const { analysis } = useAnalysis();
  const { info } = useBackend();
  const primary: ModelName | undefined = info.data?.primary_model;
  const g = useApi(() => api.featureImportance(primary), [primary], !!primary);
  return (
    <div className="space-y-6">
      <PageHeader title="Explainability" subtitle="Which measurements pushed the primary model's result, and by how much (SHAP)." />
      <Notice tone="info">{NOTE}</Notice>
      {analysis && primary ? (
        <SampleExplanation features={analysis.features} model={primary} submittedAt={analysis.submittedAt} />
      ) : !analysis ? (
        <EmptyState icon={<FlaskConical className="h-8 w-8" aria-hidden />} title="No sample to explain yet" action={<ButtonLink to="/predict">Start a prediction</ButtonLink>}>
          Run a prediction first; its SHAP explanation appears here. The global importance below is always available.
        </EmptyState>
      ) : <Loading />}
      <Card title="Global feature importance" subtitle={g.data ? `${g.data.model_display_name} · mean |SHAP| over ${g.data.n_samples} training samples` : "Mean |SHAP| over training samples"}>
        {g.loading && <Loading />}
        {g.error && <ErrorState error={g.error} onRetry={g.reload} />}
        {g.data && <ImportanceBars items={g.data.features.slice(0, 15)} color="#1C9770" />}
        <p className="mt-2 text-xs text-ink-muted">{NOTE}</p>
      </Card>
    </div>
  );
}
