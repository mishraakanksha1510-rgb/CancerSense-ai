import { CheckCircle2, Download, FlaskConical, Sparkles } from "lucide-react";
import { useState } from "react";
import { ApiError, api } from "../api/client";
import type { CompareResponse, PredictResponse } from "../api/types";
import { ProbabilityMeter } from "../components/charts";
import { NeedsAnalysis } from "../components/NeedsAnalysis";
import { Badge, Button, ButtonLink, Card, ErrorState, Notice, PageHeader, cx } from "../components/ui";
import { useAnalysis, type Analysis } from "../context/AnalysisContext";
import { FEATURE_NAMES, featureLabel } from "../lib/features";
import { SHAP_COLORS, dateTime, num, prob } from "../lib/format";
import { checkCards, modelLabel, overallReliability } from "../lib/reliability";

export async function downloadReport(a: Analysis): Promise<void> {
  const { blob } = await api.report(a.features, a.model);
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: "CancerSense_Report.pdf" });
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function ModelBars({ c, p, showP }: { c: CompareResponse | null; p: PredictResponse; showP: boolean }) {
  const rows = c ? [...c.models].sort((a, b) => Number(b.is_primary_model) - Number(a.is_primary_model))
    : [{ model: p.model, model_display_name: p.model_display_name, probability_malignant: p.probability.malignant, is_primary_model: true }];
  return (
    <ul className="space-y-4">
      {rows.map((m) => {
        const l = modelLabel(m.probability_malignant);
        return (
          <li key={m.model}>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2 font-medium text-ink">{m.model_display_name.replace("Support Vector Machine (RBF kernel)", "SVM")}
                {m.is_primary_model && <Badge tone="ok">primary</Badge>}</span>
              <span className="font-semibold text-ink">{showP ? l.text : "withheld (unfamiliar input)"}</span>
            </div>
            <div className="h-3 rounded-full bg-card-raised" aria-hidden>
              {showP && <div className="h-3 rounded-full" style={{ width: `${Math.max(4, Math.min(100, l.pct))}%`, background: l.malignant ? SHAP_COLORS.malignant : SHAP_COLORS.benign }} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ResultView({ a }: { a: Analysis }) {
  const { setAnalysis } = useAnalysis();
  const p = a.prediction, c = a.comparison;
  const rel = p.reliability ? overallReliability(p, c) : { level: "caution" as const, show_probability: true, reasons: [], summary: "" };
  const cards = p.reliability ? checkCards(p, c) : [];
  const [showRaw, setShowRaw] = useState(false);
  const showP = rel.show_probability || showRaw;
  const [busy, setBusy] = useState(false);
  const [pdfError, setPdfError] = useState<ApiError | null>(null);
  const [retrying, setRetrying] = useState(false);

  const onPdf = async () => {
    setBusy(true); setPdfError(null);
    try { await downloadReport(a); } catch (e) { setPdfError(e as ApiError); } finally { setBusy(false); }
  };
  const retryCompare = async () => {
    setRetrying(true);
    try { setAnalysis({ ...a, comparison: await api.compareModels(a.features) }); } finally { setRetrying(false); }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Result"
        subtitle={a.testSample ? <>Test sample · never seen in training · actual label: <strong className="text-ink">{a.testSample.label}</strong></> : "Your input"}
        actions={<>
          <Button onClick={onPdf} loading={busy}><Download className="h-4 w-4" aria-hidden /> Download PDF report</Button>
          <ButtonLink to="/explain" variant="secondary"><Sparkles className="h-4 w-4" aria-hidden /> Explain</ButtonLink>
          <ButtonLink to="/predict" variant="secondary"><FlaskConical className="h-4 w-4" aria-hidden /> New prediction</ButtonLink>
        </>}
      />
      {pdfError && <ErrorState error={pdfError} />}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="What the models said" subtitle="Research classification from each model — not a diagnosis.">
          <ModelBars c={c} p={p} showP={showP} />
          {!c && <Button variant="secondary" className="mt-4" onClick={retryCompare} loading={retrying}>Load all three models</Button>}
          {!rel.show_probability && (
            <button onClick={() => setShowRaw((s) => !s)} aria-pressed={showRaw} className="focus-ring mt-4 rounded text-xs text-accent hover:underline">
              {showRaw ? "Hide raw model output" : "Show raw model output anyway (not reliable)"}
            </button>
          )}
          {a.testSample && (
            <p className="mt-5 rounded-btn bg-card-raised px-4 py-3 text-sm text-ink">
              Actual label of this test sample: <strong>{a.testSample.label}</strong>.
            </p>
          )}
        </Card>

        {cards.length === 0 ? (
          <section className="card border-2 border-brand bg-brand-soft/40" aria-labelledby="rel-title">
            <h2 id="rel-title" className="flex items-center gap-2 font-display text-2xl font-bold text-brand-deep">
              <CheckCircle2 className="h-6 w-6" aria-hidden /> Looks reliable
            </h2>
            <p className="mt-2 text-ink">No reliability check fired: the input looks familiar, the result is not borderline, the models agree and the second opinion agrees.</p>
            <p className="mt-2 text-sm text-ink-muted">This does not mean the result is correct.</p>
          </section>
        ) : (
          <section className="rounded-card border-2 border-status-warn bg-status-warnbg p-5 shadow-soft motion-safe:animate-warnpulse sm:p-6" aria-labelledby="rel-title">
            <h2 id="rel-title" className="flex items-center gap-2 font-display text-2xl font-bold text-status-warntext">
              ⚠ Needs caution
            </h2>
            <div className="mt-4 space-y-4">
              {cards.map((k) => (
                <div key={k.id} className="rounded-btn border border-status-warn/50 bg-white/70 p-4">
                  <p className="text-sm font-semibold uppercase tracking-wide text-status-warntext">{k.title}</p>
                  <p className="mt-1 font-display text-xl font-bold leading-snug text-status-warntext">{k.big}</p>
                  <p className="mt-1 text-sm text-status-warntext">{k.small}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <details className="card group">
        <summary className="focus-ring cursor-pointer list-none rounded font-display text-base font-semibold text-ink">
          Details: probability, uncertainty band, limitations and inputs <span className="text-xs font-normal text-ink-muted group-open:hidden">— show</span>
        </summary>
        <div className="mt-5 space-y-6">
          <div>
            <div className="flex items-baseline justify-between">
              <p className="label">Calibrated probability of malignant (primary model)</p>
              <p className={cx("font-display text-2xl font-bold tabular-nums", showP ? "text-ink" : "text-ink-muted")}>{showP ? prob(p.probability.malignant) : "Withheld"}</p>
            </div>
            {showP && <div className="mt-3"><ProbabilityMeter p={p.probability.malignant} band={p.uncertainty.band} threshold={p.decision_threshold} /></div>}
            <p className="mt-3 text-xs text-ink-muted">{p.probability.interpretation}</p>
          </div>
          {(p.out_of_distribution.features_outside_training_range.length > 0 || p.out_of_distribution.rare_features.length > 0) && (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Feature</th><th>Value</th><th>Training range</th><th>Status</th></tr></thead>
                <tbody>
                  {[...p.out_of_distribution.features_outside_training_range.map((f) => ({ ...f, s: "outside range" })),
                    ...p.out_of_distribution.rare_features.map((f) => ({ ...f, s: "outer 1% tail" }))].map((f) => (
                    <tr key={f.feature}><td>{featureLabel(f.feature)}</td><td>{String(f.value)}</td>
                      <td className="whitespace-nowrap">{num(f.train_min, 4)} – {num(f.train_max, 4)}</td>
                      <td><Badge tone={f.s === "outside range" ? "danger" : "warn"}>{f.s}</Badge></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div>
            <p className="label mb-2">Limitations</p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-ink-muted">
              {[...p.uncertainty.limitations, p.out_of_distribution.limitations, p.class_consistency.limitations, ...(c ? [c.agreement.note] : [])].map((l) => <li key={l}>{l}</li>)}
            </ul>
          </div>
          <div>
            <p className="label mb-2">Submitted input ({a.source} · {dateTime(a.submittedAt)})</p>
            <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {FEATURE_NAMES.map((f) => (
                <div key={f} className="flex justify-between border-b border-card-line py-1"><span className="text-ink-muted">{featureLabel(f)}</span><span className="tabular-nums text-ink">{a.features[f]}</span></div>
              ))}
            </div>
          </div>
        </div>
      </details>

      <Notice tone="info">{p.disclaimer}</Notice>
    </div>
  );
}

export default function Results() {
  return <NeedsAnalysis what="A result">{(a) => <ResultView a={a} />}</NeedsAnalysis>;
}
