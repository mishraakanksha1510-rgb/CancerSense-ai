import { api } from "../api/client";
import type { ModelName, TestMetrics } from "../api/types";
import { MetricBars, RocChart } from "../components/charts";
import { Badge, ButtonLink, Card, ErrorState, Loading, Notice, PageHeader } from "../components/ui";
import { useAnalysis } from "../context/AnalysisContext";
import { useBackend } from "../context/BackendContext";
import { MODEL_COLORS, MODEL_ORDER, SHORT_MODEL, metric, num, pct, prob, signed } from "../lib/format";
import { useApi } from "../lib/useApi";

function Swatch({ m }: { m: string }) {
  return <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: MODEL_COLORS[m] }} aria-hidden />;
}

function Confusion({ m, t }: { m: ModelName; t: TestMetrics }) {
  const cm = t.confusion_matrix;
  const cell = (v: number, label: string, bad: boolean) => (
    <div className={`rounded-lg border p-3 text-center ${bad && v > 0 ? "border-status-warn/50 bg-status-warn/10" : "border-card-line bg-canvas/40"}`}>
      <p className="font-display text-xl font-semibold tabular-nums text-ink">{v}</p>
      <p className="text-[11px] text-ink-muted">{label}</p>
    </div>
  );
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-ink"><Swatch m={m} />{SHORT_MODEL[m]}</p>
      <div className="grid grid-cols-[auto,1fr,1fr] gap-1.5 text-xs">
        <span />
        <span className="text-center text-ink-faint">Pred. Benign</span>
        <span className="text-center text-ink-faint">Pred. Malignant</span>
        <span className="self-center pr-1 text-right text-ink-faint">True Benign</span>
        {cell(cm.tn, "true negative", false)}
        {cell(cm.fp, "false positive", true)}
        <span className="self-center pr-1 text-right text-ink-faint">True Malignant</span>
        {cell(cm.fn, "missed malignant", true)}
        {cell(cm.tp, "true positive", false)}
      </div>
    </div>
  );
}

export default function ModelComparison() {
  const { health } = useBackend();
  const { analysis } = useAnalysis();
  const ready = !!health.data?.models_ready;
  const perf = useApi(api.modelPerformance, [ready], ready);

  if (health.error) return <><PageHeader title="Model comparison" /><ErrorState error={health.error} onRetry={health.reload} /></>;
  if (perf.loading || health.loading) return <><PageHeader title="Model comparison" /><Loading /></>;
  if (perf.error) return <><PageHeader title="Model comparison" /><ErrorState error={perf.error} onRetry={perf.reload} /></>;
  if (!perf.data) return <><PageHeader title="Model comparison" /><Notice tone="warn">The backend has no trained models loaded.</Notice></>;

  const d = perf.data;
  const models = MODEL_ORDER.filter((m) => d.test[m]);
  const mc = d.model_comparison;
  const so = d.second_opinion_evaluation;
  const chosen = so?.chosen ? so.results[so.chosen] : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Model comparison"
        subtitle="Real evaluation results for Logistic Regression, Random Forest and SVM, from GET /model-performance. Model training, tuning and selection used training data only."
      />

      {d.test_set_usage && (
        <Notice tone="warn" title="How the held-out test set has been used">
          <ul className="list-disc space-y-1 pl-5">{d.test_set_usage.map((t) => <li key={t}>{t}</li>)}</ul>
        </Notice>
      )}

      <Notice tone="info" title="Agreement is not correctness">
        All three models were trained on the same training samples and can make the same mistake with high
        probability. Use the confusion matrices below to see each model's missed malignant cases.
      </Notice>

      <Card title="Held-out test set" subtitle={`${d.test[models[0]].n_samples} samples · calibrated probabilities · threshold 0.5 · primary model: ${SHORT_MODEL[d.primary_model]}`}>
        <MetricBars test={d.test} />
        <div className="mt-4 overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Model</th><th>Accuracy</th><th>Precision</th><th>Recall</th><th>Specificity</th><th>F1</th><th>ROC-AUC</th><th>Missed malignant</th><th>False alarms</th></tr></thead>
            <tbody>
              {models.map((m) => {
                const t = d.test[m];
                return (
                  <tr key={m}>
                    <td className="whitespace-nowrap text-ink"><Swatch m={m} />{SHORT_MODEL[m]}{m === d.primary_model && <span className="ml-2 text-xs text-accent">primary</span>}</td>
                    <td>{metric(t.accuracy)}</td><td>{metric(t.precision)}</td><td>{metric(t.recall)}</td><td>{metric(t.specificity)}</td>
                    <td>{metric(t.f1)}</td><td>{metric(t.roc_auc)}</td><td>{t.false_negatives}</td><td>{t.false_positives}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-ink-muted">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="ROC curves (test set)">
          <RocChart test={d.test} />
        </Card>
        <Card title="Confusion matrices (test set)" subtitle="Missed malignant cases (false negatives) are the costliest error">
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            {models.map((m) => <Confusion key={m} m={m} t={d.test[m]} />)}
          </div>
        </Card>
      </div>

      {mc && (
        <Card title="Is SVM really better than Logistic Regression?" subtitle="Repeated stratified cross-validation on training data only (10 × 5 folds, calibration refitted in every fold)">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Model</th><th>Recall</th><th>Specificity</th><th>ROC-AUC</th><th>PR-AUC</th><th>Brier ↓</th><th>ECE ↓</th><th>Missed malignant / pass (of 170)</th></tr></thead>
              <tbody>
                {models.map((m) => {
                  const c = mc.cv[m];
                  const ms = (k: string) => `${c[k].mean.toFixed(3)} ± ${c[k].std.toFixed(3)}`;
                  return (
                    <tr key={m}>
                      <td className="whitespace-nowrap text-ink"><Swatch m={m} />{SHORT_MODEL[m]}</td>
                      <td>{ms("recall")}</td><td>{ms("specificity")}</td><td>{ms("roc_auc")}</td><td>{ms("pr_auc")}</td>
                      <td>{c.brier.mean.toFixed(4)}</td><td>{c.ece_per_repeat.mean.toFixed(3)}</td>
                      <td>{c.oof_false_negatives_per_repeat.mean.toFixed(1)} ({c.oof_false_negatives_per_repeat.min}–{c.oof_false_negatives_per_repeat.max})</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h3 className="mt-6 text-sm font-medium text-ink">Paired differences, SVM − Logistic Regression (same 50 folds)</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Metric</th><th>Mean difference</th><th>SD across folds</th><th>SVM better</th><th>LR better</th><th>Ties</th></tr></thead>
              <tbody>
                {["recall", "specificity", "roc_auc", "pr_auc", "brier"].filter((k) => mc.paired_svm_minus_lr[k]).map((k) => {
                  const p = mc.paired_svm_minus_lr[k];
                  return (
                    <tr key={k}>
                      <td className="text-ink">{k.replace("_", "-").toUpperCase()}</td>
                      <td>{signed(p.mean_diff, 4)}</td><td>{p.std_diff.toFixed(4)}</td>
                      <td>{p.svm_better_folds}</td><td>{p.lr_better_folds}</td><td>{p.ties}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <Notice tone="info" title="Conclusion: a statistical tie">
              Compare each mean difference with its fold-to-fold SD above. On the test set, Logistic Regression was right
              where the SVM was wrong on {mc.test_mcnemar.lr_right_svm_wrong} sample(s), and the SVM was right where Logistic
              Regression was wrong on {mc.test_mcnemar.svm_right_lr_wrong} (exact McNemar p = {mc.test_mcnemar.p_value.toFixed(2)}).
              The primary model was chosen by a pre-specified training-only rule; differences this small should not be read as one model being better.
            </Notice>
          </div>
        </Card>
      )}

      {so && chosen && (
        <Card title="Second-opinion warning study" subtitle="Why some results show “second opinion disagrees”">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-card-line bg-canvas/40 p-4">
              <p className="label">Confident errors flagged (training, out-of-fold)</p>
              <p className="mt-1 font-display text-2xl font-semibold text-ink">{pct(chosen.oof_train.error_capture, 0)}</p>
              <p className="text-xs text-ink-muted">{chosen.oof_train.errors_flagged} of {chosen.oof_train.confident_errors}</p>
            </div>
            <div className="rounded-xl border border-card-line bg-canvas/40 p-4">
              <p className="label">Correct results also flagged (training)</p>
              <p className="mt-1 font-display text-2xl font-semibold text-ink">{pct(chosen.oof_train.correct_flag_rate, 0)}</p>
              <p className="text-xs text-ink-muted">False-alarm rate</p>
            </div>
            <div className="rounded-xl border border-card-line bg-canvas/40 p-4">
              <p className="label">Test set (not independent evidence)</p>
              <p className="mt-1 font-display text-2xl font-semibold text-ink">{chosen.test.errors_flagged}/{chosen.test.confident_errors}</p>
              <p className="text-xs text-ink-muted">errors flagged · {pct(chosen.test.correct_flag_rate, 0)} of correct flagged</p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-ink-muted">
            The check compares each input with the benign and malignant training distributions. It was proposed after inspecting a
            test-set false negative and adopted because it met pre-registered criteria on training data
            ({Object.entries(so.criteria).map(([k, v]) => `${k.replace(/_/g, " ")} ${num(v, 3)}`).join(", ")}).
            About 1 in 10 correct results also carry this warning, and it never changes the prediction.
          </p>
        </Card>
      )}

      <Card title="Your sample" subtitle="From POST /compare-models for your latest analysis">
        {analysis?.comparison ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge tone={analysis.comparison.agreement.all_agree ? "neutral" : "warn"}>{analysis.comparison.agreement.all_agree ? "All three models agree" : "Models disagree"}</Badge>
              {analysis.prediction.reliability?.show_probability === false
                ? <span className="text-xs text-status-danger">Input is out of distribution — probabilities withheld (not reliable)</span>
                : <span className="text-xs text-ink-muted">P(malignant) range {prob(analysis.comparison.agreement.probability_malignant_range.min)} – {prob(analysis.comparison.agreement.probability_malignant_range.max)}</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead><tr><th>Model</th><th>Classification</th><th>P(malignant)</th><th>Uncertain?</th></tr></thead>
                <tbody>
                  {analysis.comparison.models.map((m) => (
                    <tr key={m.model}>
                      <td className="text-ink"><Swatch m={m.model} />{m.model_display_name}</td>
                      <td>{m.predicted_class}-like</td><td>{analysis.prediction.reliability?.show_probability === false ? "withheld" : prob(m.probability_malignant)}</td>
                      <td>{m.is_uncertain ? <Badge tone="warn">yes</Badge> : "no"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-ink-muted">{analysis.comparison.agreement.note}</p>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
            No analysed sample with a model comparison yet. <ButtonLink to="/predict" variant="secondary">Run an analysis</ButtonLink>
          </div>
        )}
      </Card>
    </div>
  );
}
