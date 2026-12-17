import { FlaskConical, Info } from "lucide-react";
import { useState } from "react";
import { api } from "../api/client";
import type { ModelName } from "../api/types";
import { ImportanceBars, ShapBars } from "../components/charts";
import { Badge, ButtonLink, Card, EmptyState, ErrorState, Loading, Notice, PageHeader, Select, Stat } from "../components/ui";
import { useAnalysis, type Analysis } from "../context/AnalysisContext";
import { useBackend } from "../context/BackendContext";
import { MODEL_COLORS, SHAP_COLORS, SHORT_MODEL, num, prob, signed } from "../lib/format";
import { useApi } from "../lib/useApi";

const MODEL_OPTIONS = [
  { value: "logistic_regression" as const, label: SHORT_MODEL.logistic_regression },
  { value: "random_forest" as const, label: SHORT_MODEL.random_forest },
  { value: "svm" as const, label: SHORT_MODEL.svm },
];

function SampleExplanation({ a, model, topK }: { a: Analysis; model: ModelName; topK: number }) {
  const exp = useApi(() => api.explain(a.features, model, topK), [a.submittedAt, model, topK]);
  if (exp.loading) return <Card title="Explanation for your sample"><Loading label="Computing SHAP values on the backend…" /></Card>;
  if (exp.error) return <Card title="Explanation for your sample"><ErrorState error={exp.error} onRetry={exp.reload} /></Card>;
  const e = exp.data!;
  const shown = e.top_contributions.reduce((s, c) => s + c.shap_value, 0);
  const unreliable = a.prediction.reliability?.show_probability === false;
  return (
    <>
      {unreliable && (
        <Notice tone="danger" title="Input is out of distribution">
          These SHAP values faithfully describe what the model computed for this input, but the input lies outside the
          training data, so the model output they explain is not reliable. Do not read them as evidence about this sample.
        </Notice>
      )}
      <Card
        title="Explanation for your sample"
        subtitle={<>Input: {a.source} · {e.model_display_name} · {e.explainer}</>}
        actions={<Badge tone={e.additivity_check.exact ? "ok" : "accent"}>{e.additivity_check.exact ? "Exact explainer" : "Sampling approximation"}</Badge>}
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Research classification" value={unreliable ? "Not reliable" : `${e.prediction.predicted_class}-like`}
            hint={unreliable ? "Input out of distribution — probability withheld" : `P(malignant) ${prob(e.prediction.probability_malignant)}`} />
          <Stat label="Base value" value={num(e.base_value, 4)} hint="Average model output over background data" />
          <Stat label="Model output" value={num(e.model_output, 4)} hint={e.output_space} />
          <Stat label="Additivity error" value={e.additivity_check.abs_error.toExponential(1)} hint="base + Σ SHAP − output" />
        </div>
        <div className="mt-6">
          <ShapBars items={e.top_contributions} outputSpace={e.output_space} />
        </div>
        <p className="mt-3 text-xs text-ink-muted">
          Top {e.top_contributions.length} features sum to {signed(shown, 4)}; the other {30 - e.top_contributions.length} features
          contribute {signed(e.other_features_sum, 4)}. Base {num(e.base_value, 4)} + all contributions = {num(e.model_output, 4)}.
        </p>
      </Card>

      <Card title="All 30 contributions" subtitle="Sorted by absolute SHAP value (table view of the chart)">
        <div className="max-h-[28rem] overflow-auto">
          <table className="table-base">
            <thead className="sticky top-0 bg-card"><tr><th>#</th><th>Feature</th><th>Input value</th><th>SHAP</th><th>Pushes toward</th></tr></thead>
            <tbody>
              {e.all_contributions.map((c, i) => (
                <tr key={c.feature}>
                  <td className="text-ink-faint">{i + 1}</td>
                  <td className="text-ink">{c.display_name}</td>
                  <td>{num(c.value, 5)}</td>
                  <td className="whitespace-nowrap">{signed(c.shap_value, 4)}</td>
                  <td>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-sm" style={{ background: c.shap_value >= 0 ? SHAP_COLORS.malignant : SHAP_COLORS.benign }} aria-hidden />
                      {c.direction === "toward_malignant" ? "Malignant" : c.direction === "toward_benign" ? "Benign" : "Neutral"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Notice tone="info" title="How to read SHAP">
        <ul className="list-disc space-y-1 pl-5">{e.interpretation_notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </Notice>
    </>
  );
}

function GlobalImportance({ model }: { model: ModelName }) {
  const g = useApi(() => api.featureImportance(model), [model]);
  return (
    <Card title="Global feature importance" subtitle={g.data ? `${g.data.model_display_name} · ${g.data.method} · ${g.data.n_samples} training samples` : "Mean |SHAP| over training samples"}>
      {g.loading && <Loading />}
      {g.error && <ErrorState error={g.error} onRetry={g.reload} />}
      {g.data && (
        <>
          <ImportanceBars items={g.data.features.slice(0, 15)} color={MODEL_COLORS[model]} />
          <p className="mt-2 text-xs text-ink-faint">Top 15 of 30 · {g.data.explainer} · units: {g.data.output_space}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink-muted">{g.data.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </>
      )}
    </Card>
  );
}

export default function Explainability() {
  const { analysis } = useAnalysis();
  const { info } = useBackend();
  const [model, setModel] = useState<ModelName | null>(analysis?.model ?? null);
  const [topK, setTopK] = useState("10");
  const effective: ModelName = model ?? analysis?.prediction.model ?? info.data?.primary_model ?? "svm";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Explainability"
        subtitle="SHAP values computed by the backend for the exact model that makes the prediction. They show how the model used each input — not what causes cancer."
      />
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="sm:w-72"><Select<ModelName> id="exp-model" label="Model" value={effective} onChange={setModel} options={MODEL_OPTIONS} /></div>
          <div className="sm:w-48">
            <Select id="exp-topk" label="Features in chart" value={topK} onChange={setTopK}
              options={["5", "10", "15", "30"].map((v) => ({ value: v, label: `Top ${v}` }))} />
          </div>
          <p className="flex items-start gap-2 text-xs text-ink-muted sm:ml-auto sm:max-w-sm">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
            Logistic Regression and Random Forest explanations are exact; SVM uses KernelExplainer (an approximation).
          </p>
        </div>
      </Card>

      {analysis ? (
        <SampleExplanation a={analysis} model={effective} topK={Number(topK)} />
      ) : (
        <EmptyState icon={<FlaskConical className="h-8 w-8" aria-hidden />} title="No sample to explain yet"
          action={<ButtonLink to="/predict">Enter the 30 features</ButtonLink>}>
          Per-sample SHAP explanations are computed for a sample you submit. Global importance for the trained model is shown below.
        </EmptyState>
      )}

      <GlobalImportance model={effective} />
    </div>
  );
}
