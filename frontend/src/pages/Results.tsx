import { AlertTriangle, CheckCircle2, FileText, FlaskConical, HelpCircle, ShieldAlert, Sparkles } from "lucide-react";
import { useState } from "react";
import { ApiError, api } from "../api/client";
import type { CompareResponse, PredictResponse } from "../api/types";
import { ProbabilityMeter } from "../components/charts";
import { NeedsAnalysis } from "../components/NeedsAnalysis";
import { Badge, Button, ButtonLink, Card, Disclaimer, ErrorState, Notice, PageHeader, cx } from "../components/ui";
import { useAnalysis, type Analysis } from "../context/AnalysisContext";
import { useBackend } from "../context/BackendContext";
import { FEATURE_NAMES, featureLabel } from "../lib/features";
import { MODEL_COLORS, dateTime, num, prob } from "../lib/format";
import { RELIABILITY_LABEL, overallReliability } from "../lib/reliability";

type CheckState = "ok" | "caution" | "unknown";

function Check({ title, state, children }: { title: string; state: CheckState; children: React.ReactNode }) {
  const Icon = state === "ok" ? CheckCircle2 : state === "caution" ? AlertTriangle : HelpCircle;
  return (
    <div className={cx("rounded-xl border p-4", state === "caution" ? "border-status-warn/50 bg-status-warn/5" : "border-card-line bg-canvas/40")}>
      <div className="flex items-center gap-2">
        <Icon className={cx("h-4 w-4", state === "ok" ? "text-status-ok" : state === "caution" ? "text-status-warn" : "text-ink-faint")} aria-hidden />
        <p className="text-sm font-medium text-ink">{title}</p>
        <span className="sr-only">{state === "ok" ? "no issue detected" : state === "caution" ? "needs caution" : "not available"}</span>
      </div>
      <div className="mt-1.5 text-xs leading-relaxed text-ink-muted">{children}</div>
    </div>
  );
}

function ComparisonTable({ c, showP }: { c: CompareResponse; showP: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="table-base">
        <thead><tr><th>Model</th><th>Research classification</th><th>P(malignant)</th><th>Uncertainty band</th><th>Uncertain?</th></tr></thead>
        <tbody>
          {c.models.map((m) => (
            <tr key={m.model}>
              <td className="whitespace-nowrap text-ink">
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: MODEL_COLORS[m.model] }} aria-hidden />
                {m.model_display_name}{m.is_primary_model && <span className="ml-2 text-xs text-accent">primary</span>}
              </td>
              <td>{m.predicted_class}-like</td>
              <td>{showP ? prob(m.probability_malignant) : "withheld"}</td>
              <td className="whitespace-nowrap">{m.uncertainty_band.lower.toFixed(2)}–{m.uncertainty_band.upper.toFixed(2)}</td>
              <td>{m.is_uncertain ? <Badge tone="warn">yes</Badge> : "no"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResultView({ a }: { a: Analysis }) {
  const { setAnalysis } = useAnalysis();
  const { health, info } = useBackend();
  const p: PredictResponse = a.prediction;
  const c = a.comparison;
  const [retrying, setRetrying] = useState(false);
  const [cmpError, setCmpError] = useState<ApiError | null>(null);

  const uncertain = p.uncertainty.is_uncertain;
  const ood = p.out_of_distribution.is_out_of_distribution;
  const secondOpinion = p.class_consistency.available ? p.class_consistency.agrees_with_prediction === false : null;
  const disagree = c ? !c.agreement.all_agree : null;
  // Older stored analyses (before the reliability field existed) fall back to a conservative status.
  const rel = p.reliability ? overallReliability(p, c)
    : { level: "caution" as const, show_probability: !ood, reasons: [], summary: "Re-run this analysis for the full reliability status." };
  const caution = rel.level !== "no_flags";
  const [showRaw, setShowRaw] = useState(false);
  const showP = rel.show_probability || showRaw;

  const retryCompare = async () => {
    setRetrying(true);
    setCmpError(null);
    try { setAnalysis({ ...a, comparison: await api.compareModels(a.features) }); }
    catch (e) { setCmpError(e as ApiError); }
    finally { setRetrying(false); }
  };

  const limitations = [
    ...p.uncertainty.limitations,
    p.out_of_distribution.limitations,
    p.class_consistency.limitations,
    ...(c ? [c.agreement.note] : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analysis result"
        subtitle={<>Input: <span className="text-ink">{a.source}</span> · submitted {dateTime(a.submittedAt)}</>}
        actions={<>
          <ButtonLink to="/explain" variant="secondary"><Sparkles className="h-4 w-4" aria-hidden /> Explain</ButtonLink>
          <ButtonLink to="/reports" variant="secondary"><FileText className="h-4 w-4" aria-hidden /> Report</ButtonLink>
          <ButtonLink to="/predict"><FlaskConical className="h-4 w-4" aria-hidden /> New analysis</ButtonLink>
        </>}
      />

      <Disclaimer text={p.disclaimer} />

      {/* Headline */}
      <section className={cx("card relative overflow-hidden", caution ? "border-status-warn/50" : "")} aria-labelledby="headline">
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <p className="label">Research classification</p>
            {rel.level === "unreliable" ? (
              <>
                <h2 id="headline" className="mt-2 font-display text-3xl font-semibold text-status-danger">No reliable classification</h2>
                <p className="mt-1 text-sm text-ink-muted">The input is outside the data the model was trained on, so its output cannot be trusted.</p>
              </>
            ) : uncertain ? (
              <>
                <h2 id="headline" className="mt-2 font-display text-3xl font-semibold text-status-warn">Uncertain — model abstains</h2>
                <p className="mt-1 text-sm text-ink-muted">Leaning {p.predicted_class.toLowerCase()} ({p.predicted_class}-like pattern), but inside the uncertainty band.</p>
              </>
            ) : (
              <>
                <h2 id="headline" className="mt-2 font-display text-3xl font-semibold text-ink">{p.predicted_class}-like pattern</h2>
                <p className="mt-1 text-sm text-ink-muted">Research output of the model — not a diagnosis.</p>
              </>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone={rel.level === "unreliable" ? "danger" : rel.level === "caution" ? "warn" : "neutral"}>
                {caution && <ShieldAlert className="h-3 w-3" aria-hidden />} {RELIABILITY_LABEL[rel.level]}
              </Badge>
              <Badge tone="brand">{p.model_display_name}{p.is_primary_model ? " · primary" : ""}</Badge>
            </div>
          </div>
          <div className="lg:col-span-3">
            <p className="mb-3 text-sm text-ink-muted">{rel.summary}</p>
            {showP ? (
              <>
                <div className="flex items-baseline justify-between">
                  <p className="label">Calibrated probability of malignant{!rel.show_probability && " — NOT RELIABLE"}</p>
                  <p className={cx("font-display text-3xl font-semibold tabular-nums", rel.show_probability ? "text-ink" : "text-ink-faint line-through")}>{prob(p.probability.malignant)}</p>
                </div>
                <div className="mt-4"><ProbabilityMeter p={p.probability.malignant} band={p.uncertainty.band} threshold={p.decision_threshold} /></div>
                <p className="mt-3 text-xs leading-relaxed text-ink-muted">{p.probability.interpretation}</p>
                <p className="mt-1 text-xs text-ink-faint">P(benign) {prob(p.probability.benign)} · {p.probability.calibration_method}</p>
              </>
            ) : (
              <div className="rounded-xl border border-status-danger/40 bg-status-danger/5 p-4">
                <p className="label">Calibrated probability of malignant</p>
                <p className="mt-1 font-display text-2xl font-semibold text-status-danger">Withheld</p>
                <p className="mt-1 text-xs text-ink-muted">Probabilities are only meaningful for inputs similar to the training data.</p>
              </div>
            )}
            {!rel.show_probability && (
              <button onClick={() => setShowRaw((s) => !s)} aria-pressed={showRaw}
                className="focus-ring mt-3 rounded text-xs text-accent hover:underline">
                {showRaw ? "Hide raw model output" : "Show raw model output anyway (not reliable)"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Warnings */}
      <Card title="Warnings" subtitle="Every warning returned by the backend for this input">
        {p.warnings.length === 0 && (!c || c.warnings.length === 0) ? (
          <p className="text-sm text-ink-muted">No warnings were raised. This does <strong className="text-ink">not</strong> mean the result is correct — see limitations below.</p>
        ) : (
          <ul className="space-y-2">
            {[...new Set([...p.warnings, ...(c?.warnings ?? [])])].map((w) => (
              <li key={w} className="flex gap-2 rounded-lg border border-status-warn/30 bg-status-warn/5 p-3 text-sm text-ink">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warn" aria-hidden /> {w}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Reliability checks */}
      <Card title="Reliability checks">
        <div className="grid gap-3 md:grid-cols-2">
          <Check title="Uncertainty band" state={uncertain ? "caution" : "ok"}>
            {p.uncertainty.message} <span className="text-ink-faint">{p.uncertainty.how_band_was_chosen}</span>
          </Check>
          <Check title="Out-of-distribution check" state={ood ? "caution" : "ok"}>
            {p.out_of_distribution.message} Distance {num(p.out_of_distribution.mahalanobis_distance, 3)} (threshold {num(p.out_of_distribution.mahalanobis_threshold, 3)}).
          </Check>
          <Check title="Second-opinion class check" state={secondOpinion === null ? "unknown" : secondOpinion ? "caution" : "ok"}>
            {p.class_consistency.message} {p.class_consistency.evidence}
          </Check>
          <Check title="Model agreement" state={disagree === null ? "unknown" : disagree ? "caution" : "ok"}>
            {c ? <>{c.agreement.all_agree ? `All three models: ${c.agreement.consensus_class}-like.` : "The models disagree."} {c.agreement.note}</>
              : "Model comparison is unavailable for this analysis."}
          </Check>
        </div>
        {(p.out_of_distribution.features_outside_training_range.length > 0 || p.out_of_distribution.rare_features.length > 0) && (
          <div className="mt-4 overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Feature</th><th>Value</th><th>Training range</th><th>z-score</th><th>Status</th></tr></thead>
              <tbody>
                {[...p.out_of_distribution.features_outside_training_range.map((f) => ({ ...f, s: "outside range" })),
                  ...p.out_of_distribution.rare_features.map((f) => ({ ...f, s: "outer 1% tail" }))].map((f) => (
                  <tr key={f.feature}>
                    <td className="text-ink">{featureLabel(f.feature)}</td>
                    <td>{String(f.value)}</td>
                    <td className="whitespace-nowrap">{num(f.train_min, 4)} – {num(f.train_max, 4)}</td>
                    <td>{f.z_score.toFixed(2)}</td>
                    <td><Badge tone={f.s === "outside range" ? "danger" : "warn"}>{f.s}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Comparison */}
      <Card title="All models on this input" subtitle="From POST /compare-models"
        actions={c ? <Badge tone={c.agreement.all_agree ? "neutral" : "warn"}>{c.agreement.all_agree ? "All agree" : "Disagree"}</Badge> : undefined}>
        {c ? (
          <>
            <ComparisonTable c={c} showP={showP} />
            <p className="mt-3 text-xs text-ink-muted">{c.agreement.note}</p>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink-muted">The comparison request did not complete for this analysis.</p>
            {cmpError && <ErrorState error={cmpError} />}
            <Button variant="secondary" onClick={retryCompare} loading={retrying}>Retry comparison</Button>
          </div>
        )}
      </Card>

      {/* Model + limitations */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Model information">
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-ink-muted">Model</dt><dd className="text-ink">{p.model_display_name} <code className="text-xs text-ink-faint">({p.model})</code></dd>
            <dt className="text-ink-muted">Role</dt><dd className="text-ink">{p.is_primary_model ? "Primary model" : "Alternative model"}</dd>
            <dt className="text-ink-muted">Trained</dt><dd className="text-ink">{info.data ? dateTime(info.data.trained_at) : "—"}</dd>
            <dt className="text-ink-muted">API version</dt><dd className="text-ink">{health.data?.api_version ?? "—"}</dd>
            <dt className="text-ink-muted">scikit-learn</dt><dd className="text-ink">{info.data?.versions["scikit-learn"] ?? "—"}</dd>
            <dt className="text-ink-muted">Decision threshold</dt><dd className="text-ink">{p.decision_threshold}</dd>
          </dl>
        </Card>
        <Card title="Limitations of this result">
          <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-ink-muted">
            {limitations.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </Card>
      </div>

      <details className="card group">
        <summary className="focus-ring cursor-pointer list-none rounded font-display text-base font-semibold text-ink">
          Submitted input (30 values) <span className="text-xs font-normal text-ink-muted group-open:hidden">— show</span>
        </summary>
        <div className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_NAMES.map((f) => (
            <div key={f} className="flex justify-between border-b border-card-line/50 py-1">
              <span className="text-ink-muted">{featureLabel(f)}</span><span className="tabular-nums text-ink">{a.features[f]}</span>
            </div>
          ))}
        </div>
      </details>

      <Notice tone="info">Results stay in this browser tab only (session storage) and are never sent anywhere except the CancerSense backend.</Notice>
    </div>
  );
}

export default function Results() {
  return <NeedsAnalysis what="A result">{(a) => <ResultView a={a} />}</NeedsAnalysis>;
}
