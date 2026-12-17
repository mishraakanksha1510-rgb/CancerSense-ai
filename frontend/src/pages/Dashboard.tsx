import { ArrowRight, Brain, Database, FlaskConical, Gauge, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "../api/client";
import { ImportanceBars, MetricBars } from "../components/charts";
import { Button, ButtonLink, Card, Disclaimer, ErrorState, Loading, Notice, Stat } from "../components/ui";
import { useBackend } from "../context/BackendContext";
import { GROUPS, MEASUREMENTS } from "../lib/features";
import { MODEL_ORDER, SHORT_MODEL, dateTime, metric, pct } from "../lib/format";
import { useApi } from "../lib/useApi";

export default function Dashboard() {
  const { health, info } = useBackend();
  const ready = !!health.data?.models_ready;
  const perf = useApi(api.modelPerformance, [ready], ready);
  const imp = useApi(() => api.featureImportance(), [ready], ready);
  // Model data is only requested once /health reports ready models. Until then the cards must say why they are empty.
  const waiting = health.loading;
  const blocked = !health.loading && !ready;
  const Unavailable = () => (
    <div className="space-y-3">
      <Notice tone="warn" title="Model data unavailable">
        {health.error?.kind === "config"
          ? "This deployment is not connected to a backend (VITE_API_BASE_URL is not set). Metrics are only shown when they come from the live backend — none are stored in the frontend."
          : health.error
            ? "The backend could not be reached, so no model information can be shown. Metrics are only shown when they come from the live backend."
            : "The backend is running but has no trained models loaded."}
      </Notice>
      <Button variant="secondary" onClick={health.reload}>Retry</Button>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-card-line bg-gradient-to-br from-card via-card to-brand-deep/30 p-6 sm:p-10">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand/20 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-24 right-40 h-56 w-56 rounded-full bg-accent/10 blur-3xl" aria-hidden />
        <p className="label text-accent">Explainable · Uncertainty-aware · Research prototype</p>
        <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-ink sm:text-5xl">
          CancerSense <span className="bg-gradient-to-r from-brand-soft to-accent bg-clip-text text-transparent">AI</span>
        </h1>
        <p className="mt-2 font-display text-lg text-ink sm:text-xl">Don't Just Predict. Explain.</p>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
          An explainable, uncertainty-aware breast cancer screening <em>research</em> platform. Enter the 30 nuclear
          measurements from the UCI Wisconsin Diagnostic Breast Cancer (WDBC) dataset and see a calibrated research
          classification, its uncertainty, the warnings behind it, and the SHAP evidence for how the model reached it.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink to="/predict"><FlaskConical className="h-4 w-4" aria-hidden /> Start an analysis</ButtonLink>
          <ButtonLink to="/models" variant="secondary">Model evaluation <ArrowRight className="h-4 w-4" aria-hidden /></ButtonLink>
        </div>
      </section>

      <Disclaimer text={info.data?.disclaimer} />

      {health.error && <ErrorState error={health.error} onRetry={health.reload} />}
      {health.data && !health.data.models_ready && (
        <Notice tone="danger" title="Models are not loaded">
          The backend is running but has no trained models. Run <code className="text-ink">python train.py</code> in the backend folder, then retry.
        </Notice>
      )}

      {/* Pipeline overview */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { icon: Database, title: "Validated input", text: "Exactly 30 numeric WDBC features, checked for type, range and finiteness." },
          { icon: Gauge, title: "Calibrated probability", text: "Platt-calibrated on training data, with an uncertainty band where the model abstains." },
          { icon: ShieldCheck, title: "Reliability warnings", text: "Out-of-distribution check, model disagreement and a second-opinion class check." },
          { icon: Sparkles, title: "SHAP explanations", text: "Per-feature contributions that add up exactly to the model's raw output." },
        ].map(({ icon: Icon, title, text }) => (
          <div key={title} className="card">
            <Icon className="h-5 w-5 text-brand-soft" aria-hidden />
            <h2 className="mt-3 font-display text-sm font-semibold text-ink">{title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">{text}</p>
          </div>
        ))}
      </div>

      {/* Model info */}
      <Card title="Trained models" subtitle="Live from GET /model-info">
        {(waiting || info.loading) && <Loading />}
        {blocked && <Unavailable />}
        {info.error && <ErrorState error={info.error} onRetry={info.reload} />}
        {info.data && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Primary model" value={SHORT_MODEL[info.data.primary_model]} hint="Selected on training cross-validation" />
              <Stat label="Training samples" value={info.data.dataset.n_train}
                hint={`${info.data.dataset.train_class_counts.benign} benign · ${info.data.dataset.train_class_counts.malignant} malignant`} />
              <Stat label="Held-out test samples" value={info.data.dataset.n_test}
                hint={`${info.data.dataset.test_class_counts.benign} benign · ${info.data.dataset.test_class_counts.malignant} malignant`} />
              <Stat label="Trained" value={<span className="text-base">{dateTime(info.data.trained_at)}</span>} hint={`${info.data.cv_folds}-fold CV · seed ${info.data.random_state}`} />
            </div>
            <p className="text-sm text-ink-muted"><span className="text-ink">Selection: </span>{info.data.selection_rationale}</p>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Model</th><th>Calibration</th><th>Uncertainty band</th><th>Hyper-parameters</th></tr></thead>
                <tbody>
                  {MODEL_ORDER.map((m) => info.data!.models[m] && (
                    <tr key={m}>
                      <td className="whitespace-nowrap text-ink">{info.data!.models[m].display_name}{m === info.data!.primary_model && <span className="ml-2 text-xs text-accent">primary</span>}</td>
                      <td className="text-ink-muted">{info.data!.models[m].calibration}</td>
                      <td className="whitespace-nowrap">{info.data!.models[m].uncertainty_band.lower.toFixed(2)} – {info.data!.models[m].uncertainty_band.upper.toFixed(2)}</td>
                      <td className="text-xs text-ink-muted">{Object.entries(info.data!.models[m].best_params).map(([k, v]) => `${k}=${v ?? "None"}`).join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      {/* Metrics */}
      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3" title="Held-out test performance" subtitle="Live from GET /model-performance · 114 samples not used to train, tune or select the models (see Model Comparison for how the test set was later used)">
          {(waiting || perf.loading) && <Loading />}
          {blocked && <Unavailable />}
          {perf.error && <ErrorState error={perf.error} onRetry={perf.reload} />}
          {perf.data && (
            <>
              <MetricBars test={perf.data.test} />
              <div className="mt-4 overflow-x-auto">
                <table className="table-base">
                  <thead><tr><th>Model</th><th>Accuracy</th><th>Recall</th><th>Specificity</th><th>ROC-AUC</th><th>Missed malignant</th></tr></thead>
                  <tbody>
                    {MODEL_ORDER.map((m) => perf.data!.test[m] && (
                      <tr key={m}>
                        <td className="whitespace-nowrap text-ink">{SHORT_MODEL[m]}</td>
                        <td>{metric(perf.data!.test[m].accuracy)}</td>
                        <td>{metric(perf.data!.test[m].recall)}</td>
                        <td>{metric(perf.data!.test[m].specificity)}</td>
                        <td>{metric(perf.data!.test[m].roc_auc)}</td>
                        <td>{perf.data!.test[m].false_negatives} of {perf.data!.test[m].confusion_matrix.fn + perf.data!.test[m].confusion_matrix.tp}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-ink-muted">
                {perf.data.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            </>
          )}
        </Card>

        <Card className="xl:col-span-2" title="What the primary model relies on" subtitle={imp.data ? `Global SHAP importance · ${imp.data.method} (${imp.data.n_samples} samples)` : "Global SHAP importance"}>
          {(waiting || imp.loading) && <Loading />}
          {blocked && <Unavailable />}
          {imp.error && <ErrorState error={imp.error} onRetry={imp.reload} />}
          {imp.data && (
            <>
              <ImportanceBars items={imp.data.features.slice(0, 10)} />
              <p className="mt-2 text-xs text-ink-faint">Top 10 of 30 · {imp.data.explainer} · units: {imp.data.output_space}. Importance is not causation.</p>
            </>
          )}
        </Card>
      </div>

      {/* Feature overview */}
      <Card title="The 30 input features" subtitle="10 nuclear measurements from digitised fine-needle aspirate images × 3 statistics">
        <div className="grid gap-4 lg:grid-cols-3">
          {GROUPS.map((g) => (
            <div key={g.key} className="rounded-xl border border-card-line bg-canvas/40 p-4">
              <p className="font-display text-sm font-semibold text-ink">{g.label}</p>
              <p className="mt-0.5 text-xs text-ink-muted">{g.description}</p>
            </div>
          ))}
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {MEASUREMENTS.map((m) => (
            <div key={m.key}>
              <dt className="text-sm font-medium text-ink">{m.label}</dt>
              <dd className="text-xs text-ink-muted">{m.description}</dd>
            </div>
          ))}
        </dl>
        {info.data && (
          <p className="mt-4 text-xs text-ink-faint">
            Dataset: {info.data.dataset.name} · {info.data.dataset.n_train + info.data.dataset.n_test} samples ·
            test fraction {pct(info.data.dataset.test_size, 0)}.
          </p>
        )}
      </Card>

      <Card title="Explore">
        <div className="grid gap-3 sm:grid-cols-3">
          <ButtonLink to="/explain" variant="secondary"><Sparkles className="h-4 w-4" aria-hidden /> Explainability</ButtonLink>
          <ButtonLink to="/assistant" variant="secondary"><Brain className="h-4 w-4" aria-hidden /> Ask the assistant</ButtonLink>
          <ButtonLink to="/reports" variant="secondary">Download a report</ButtonLink>
        </div>
      </Card>
    </div>
  );
}
