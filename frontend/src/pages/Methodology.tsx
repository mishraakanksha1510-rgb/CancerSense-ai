import { api } from "../api/client";
import { Card, ErrorState, Loading, Notice, PageHeader } from "../components/ui";
import { useBackend } from "../context/BackendContext";
import { EnglishOnlyNote } from "../i18n";
import { MODEL_ORDER, SHORT_MODEL, dateTime, num, pct } from "../lib/format";
import { useApi } from "../lib/useApi";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand/20 font-display text-sm font-semibold text-brand-soft" aria-hidden>{n}</span>
      <div className="min-w-0">
        <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
        <div className="mt-1 text-sm leading-relaxed text-ink-muted">{children}</div>
      </div>
    </li>
  );
}

/** Research methodology: every number on this page comes from the backend's saved training artifacts. */
export default function Methodology() {
  const { info, health } = useBackend();
  const ready = !!health.data?.models_ready;
  const perf = useApi(api.modelPerformance, [ready], ready);
  const d = info.data;

  return (
    <div className="space-y-6">
      <PageHeader title="Research methodology" subtitle="How the numerical WDBC models were built, evaluated and checked. Values below are read live from the backend." />
      <EnglishOnlyNote />
      {(info.loading || health.loading) && <Loading />}
      {health.error && <ErrorState error={health.error} onRetry={health.reload} />}

      {d && (
        <Card title="Pipeline" subtitle={`Model version ${d.model_version ?? "—"} · trained ${dateTime(d.trained_at)} · scikit-learn ${d.versions["scikit-learn"]}`}>
          <ol className="space-y-5">
            <Step n={1} title="Load and validate the data">
              569 samples × 30 features from the UCI file; ID removed; labels Benign = 0, Malignant = 1; checks for missing values,
              duplicates and non-numeric columns.
            </Step>
            <Step n={2} title="Stratified train / test split">
              {d.dataset.n_train} training and {d.dataset.n_test} held-out test samples ({pct(d.dataset.test_size, 0)}), stratified by class,
              random seed {d.random_state}.
            </Step>
            <Step n={3} title="Tuning and selection on training data only">
              Hyper-parameters tuned with stratified {d.cv_folds}-fold cross-validation inside scikit-learn Pipelines (scaling is fitted
              within each fold, so no leakage). {d.selection_rationale}
            </Step>
            <Step n={4} title="Probability calibration">
              Platt scaling fitted on out-of-fold training predictions (never on the test set). The reported probability means:
              among training cases with a similar model score, roughly this fraction were malignant.
            </Step>
            <Step n={5} title="Uncertainty band (abstention)">
              The smallest band around 0.5 where out-of-fold training predictions outside it had ≤ 2% error. Inside the band the model
              abstains. Bands:{" "}
              {MODEL_ORDER.filter((m) => d.models[m]).map((m) => `${SHORT_MODEL[m]} ${d.models[m].uncertainty_band.lower.toFixed(2)}–${d.models[m].uncertainty_band.upper.toFixed(2)}`).join(" · ")}.
            </Step>
            <Step n={6} title="Reliability checks at prediction time">
              Out-of-distribution check (training ranges + multivariate distance), agreement between the three models, and a
              second-opinion class check. Out-of-distribution inputs get no reliable classification; the probability is withheld.
            </Step>
            <Step n={7} title="Explanations">
              SHAP values for the exact model that predicts: LinearExplainer (Logistic Regression, exact), TreeExplainer (Random Forest,
              exact) and KernelExplainer (SVM, sampling estimate over all 30 features, feature selection disabled).
            </Step>
          </ol>
        </Card>
      )}

      {d?.validation_rules && (
        <Card title="Input validation rules" subtitle="Definitional rules from the WDBC feature definitions; each holds for all 569 dataset samples.">
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">{d.validation_rules.map((r) => <li key={r}>{r}</li>)}</ul>
        </Card>
      )}

      {perf.loading && <Loading />}
      {perf.error && <ErrorState error={perf.error} onRetry={perf.reload} />}
      {perf.data && (
        <>
          {perf.data.test_set_usage && (
            <Notice tone="warn" title="How the held-out test set has been used">
              <ul className="list-disc space-y-1 pl-5">{perf.data.test_set_usage.map((t) => <li key={t}>{t}</li>)}</ul>
            </Notice>
          )}
          {perf.data.model_comparison && (
            <Card title="Model comparison protocol">
              <p className="text-sm text-ink-muted">{perf.data.model_comparison.protocol}</p>
            </Card>
          )}
          {perf.data.second_opinion_evaluation && (
            <Card title="Second-opinion check: pre-registered adoption criteria (training data only)">
              <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
                {Object.entries(perf.data.second_opinion_evaluation.criteria).map(([k, v]) => <li key={k}>{k.replace(/_/g, " ")}: {num(v, 3)}</li>)}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
