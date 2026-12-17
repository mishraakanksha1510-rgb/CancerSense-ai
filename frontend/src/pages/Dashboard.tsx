import {
  Activity, ArrowRight, Atom, BarChart3, Brain, CheckCircle2, CircleDashed, Crosshair, Database, FlaskConical, Lightbulb,
  ShieldCheck, Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { HeroArt, NucleiArt, Wave } from "../components/art";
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

  // Real values only (never the reference image's illustrative 98%).
  const primary = info.data?.primary_model;
  const acc = primary && perf.data ? perf.data.test[primary]?.accuracy : undefined;
  const band = primary && info.data ? info.data.models[primary].uncertainty_band : undefined;
  const samples = info.data ? info.data.dataset.n_train + info.data.dataset.n_test : undefined;
  const status = health.loading ? { text: "Checking backend…", tone: "text-ink-muted", ok: false }
    : ready ? { text: "Analysis Ready", tone: "text-brand", ok: true }
    : health.error?.kind === "config" ? { text: "Backend not configured", tone: "text-status-warn", ok: false }
    : { text: health.error ? "Backend offline" : "Models not loaded", tone: "text-status-danger", ok: false };

  const metricCards = [
    { icon: BarChart3, value: acc !== undefined ? `${(acc * 100).toFixed(1)}%` : "—", label: "Model Accuracy",
      hint: primary && perf.data ? `${SHORT_MODEL[primary]} · held-out test (${perf.data.test[primary].n_samples} samples)` : "from the live backend" },
    { icon: Lightbulb, value: "SHAP", label: "Explainability", hint: "All 30 features explained" },
    { icon: ShieldCheck, value: "Uncertainty-Aware", label: "Predictions", hint: band ? `Abstains between ${band.lower.toFixed(2)} and ${band.upper.toFixed(2)}` : "Calibrated probabilities", small: true },
    { icon: Database, value: samples !== undefined ? String(samples) : "—", label: "Samples in Dataset", hint: "UCI WDBC (public)" },
  ];

  return (
    <div className="space-y-6">
      {/* Hero (reference layout) */}
      <section className="relative -mx-4 -mt-6 overflow-hidden px-4 pb-4 pt-6 sm:-mx-6 sm:px-6 lg:-mx-10 lg:-mt-10 lg:px-10 lg:pt-10">
        <HeroArt className="pointer-events-none absolute -right-10 top-0 h-[115%] w-[62%] max-w-[760px] opacity-90 max-md:opacity-25 max-md:w-full" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-canvas from-25% via-canvas/50 via-45% to-transparent to-60% max-md:to-canvas/60" aria-hidden />
        <div className="relative max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-brand/30 bg-card/70 px-4 py-1.5 text-sm font-semibold text-brand shadow-glow-soft">
            <Activity className="h-4 w-4" aria-hidden /> AI-Powered • Explainable • Reliable
          </p>
          <h1 className="mt-5 font-display text-5xl font-bold tracking-tight text-ink sm:text-6xl lg:text-7xl">
            CancerSense <span className="text-brand drop-shadow-[0_0_18px_rgba(46,229,157,0.45)]">AI</span>
          </h1>
          <p className="mt-3 font-display text-lg font-semibold uppercase tracking-[0.3em] text-brand sm:text-2xl">Don't just predict. Explain.</p>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-muted">
            Explainable machine learning for breast cancer screening research, with SHAP explanations, uncertainty awareness and research insights.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3 md:flex md:flex-nowrap">
            {[
              { icon: ShieldCheck, text: "Explainable\nPredictions", to: "/predict" },
              { icon: BarChart3, text: "SHAP Insights", to: "/explain" },
              { icon: Brain, text: "Uncertainty\nAnalysis", to: "/methodology" },
              { icon: FlaskConical, text: "Research Module", to: "/image-research" },
            ].map(({ icon: Icon, text, to }) => (
              <Link key={text} to={to} className="focus-ring flex items-center gap-2.5 whitespace-pre-line rounded-xl border border-card-line bg-card/70 px-3.5 py-2.5 text-sm font-medium leading-tight text-ink transition hover:border-brand/50">
                <Icon className="h-6 w-6 shrink-0 text-brand" aria-hidden />{text}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Prediction overview card */}
      <section className="overflow-hidden rounded-2xl border border-brand/30 bg-card/90 shadow-glow-soft" aria-labelledby="po-title">
        <div className="flex items-center justify-between gap-3 border-b border-card-line px-5 py-4 sm:px-7">
          <h2 id="po-title" className="flex items-center gap-3 font-display text-xl font-semibold text-ink">
            <Crosshair className="h-6 w-6 text-brand" aria-hidden /> Prediction Overview
          </h2>
          <span role="status" className={`inline-flex items-center gap-2 rounded-full border border-card-line bg-canvas/60 px-3 py-1 text-sm font-medium ${status.tone}`}>
            {status.ok ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <CircleDashed className="h-4 w-4" aria-hidden />} {status.text}
          </span>
        </div>
        <div className="grid items-center gap-6 px-5 py-6 sm:px-7 lg:grid-cols-[1.1fr_1fr_auto]">
          <div>
            <h3 className="font-display text-2xl font-semibold text-ink">Cell Nucleus Analysis</h3>
            <p className="mt-2 max-w-md text-base text-ink-muted">Enter 30 cell-nucleus measurements — radius, texture, concavity and more — to get a research classification with a detailed explanation.</p>
            <Link to="/predict" className="focus-ring mt-5 inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 font-semibold text-canvas shadow-glow transition hover:brightness-110">
              Go to Prediction <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <NucleiArt className="mx-auto h-44 w-full max-w-sm" />
          <ul className="space-y-4 border-card-line lg:border-l lg:pl-7">
            {[{ icon: CheckCircle2, t: "Transparent Results" }, { icon: ShieldCheck, t: "Safety First" }, { icon: Atom, t: "Powered by ML" }].map(({ icon: Icon, t }) => (
              <li key={t} className="flex items-center gap-3 text-base text-ink"><Icon className="h-6 w-6 text-brand" aria-hidden />{t}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* Metric cards (live values) */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metricCards.map(({ icon: Icon, value, label, hint, small }, i) => (
          <div key={label} className="relative overflow-hidden rounded-2xl border border-card-line bg-card/90 p-5">
            <div className="flex items-start gap-4">
              <Icon className="h-9 w-9 shrink-0 text-brand" aria-hidden />
              <div className="min-w-0">
                <p className={`font-display font-semibold text-ink ${small ? "whitespace-nowrap text-lg" : "text-2xl"}`}>{value}</p>
                <p className="text-sm text-ink-muted">{label}</p>
                <p className="mt-1 text-[11px] text-ink-faint">{hint}</p>
              </div>
            </div>
            <Wave className="mt-3 h-8 w-full" phase={i * 1.3} />
          </div>
        ))}
      </div>

      <Disclaimer text={info.data?.disclaimer} />

      {health.error && <ErrorState error={health.error} onRetry={health.reload} />}
      {health.data && !health.data.models_ready && (
        <Notice tone="danger" title="Models are not loaded">
          The backend is running but has no trained models. Run <code className="text-ink">python train.py</code> in the backend folder, then retry.
        </Notice>
      )}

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
