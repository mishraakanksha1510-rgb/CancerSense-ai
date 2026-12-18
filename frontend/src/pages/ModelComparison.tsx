import { api } from "../api/client";
import type { ModelName, TestMetrics } from "../api/types";
import { RocChart } from "../components/charts";
import { Card, ErrorState, Loading, Notice, PageHeader, Stat } from "../components/ui";
import { useBackend } from "../context/BackendContext";
import { MODEL_COLORS, MODEL_ORDER, SHORT_MODEL, metric, signed } from "../lib/format";
import { useApi } from "../lib/useApi";

/** 95% Wilson score interval for a proportion k/n (computed from the API's confusion-matrix counts). */
function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

function Confusion({ t }: { t: TestMetrics }) {
  const cm = t.confusion_matrix;
  const cell = (v: number, label: string, good: boolean) => (
    <div className={`rounded-btn border p-4 text-center ${good ? "border-brand/40 bg-brand-soft/60" : "border-status-warn/50 bg-status-warnbg"}`}>
      <p className="font-display text-3xl font-bold tabular-nums text-ink">{v}</p>
      <p className={`text-sm font-medium ${good ? "text-brand-deep" : "text-status-warntext"}`}>{label}</p>
    </div>
  );
  return (
    <div className="grid grid-cols-[auto,1fr,1fr] gap-2 text-sm">
      <span />
      <span className="text-center text-ink-muted">Predicted benign-like</span>
      <span className="text-center text-ink-muted">Predicted malignant-like</span>
      <span className="self-center pr-2 text-right text-ink-muted">Actually benign</span>
      {cell(cm.tn, "Correct", true)}
      {cell(cm.fp, "False alarms", false)}
      <span className="self-center pr-2 text-right text-ink-muted">Actually malignant</span>
      {cell(cm.fn, "Missed", false)}
      {cell(cm.tp, "Correct", true)}
    </div>
  );
}

export default function ModelComparison() {
  const { health } = useBackend();
  const ready = !!health.data?.models_ready;
  const perf = useApi(api.modelPerformance, [ready], ready);

  if (health.error) return <><PageHeader title="Models" /><ErrorState error={health.error} onRetry={health.reload} /></>;
  if (perf.loading || health.loading) return <><PageHeader title="Models" /><Loading /></>;
  if (perf.error) return <><PageHeader title="Models" /><ErrorState error={perf.error} onRetry={perf.reload} /></>;
  if (!perf.data) return <><PageHeader title="Models" /><Notice tone="warn">The backend has no trained models loaded.</Notice></>;

  const d = perf.data;
  const primary = d.primary_model as ModelName;
  const t = d.test[primary];
  const models = MODEL_ORDER.filter((m) => d.test[m]);
  const [lo, hi] = wilson(t.confusion_matrix.tp, t.confusion_matrix.tp + t.confusion_matrix.fn);
  const paired = d.model_comparison?.paired_svm_minus_lr;
  // CV recall: repeated cross-validation when the backend provides it, else the single 5-fold tuning CV.
  const rep = d.model_comparison?.cv;
  const design = d.model_comparison?.design;
  // Values and method text always come from the same source.
  const cvRecall = (m: ModelName) => rep?.[m]?.recall && design
    ? `${metric(rep[m].recall.mean)} ± ${rep[m].recall.std.toFixed(3)}`
    : metric(d.cross_validation_train[m].recall.mean);
  const cvNote = rep && design
    ? `CV recall: mean ± SD over ${design.repeats} repeats of ${design.folds}-fold cross-validation on the ${design.n_train_samples} training samples.`
    : "CV recall: mean of the 5-fold cross-validation used for tuning on the training samples.";
  const tied = paired?.recall && paired?.roc_auc
    && Math.abs(paired.recall.mean_diff) < paired.recall.std_diff && Math.abs(paired.roc_auc.mean_diff) < paired.roc_auc.std_diff;

  return (
    <div className="space-y-6">
      <PageHeader title="Models" subtitle={`How the primary model (${SHORT_MODEL[primary]}) did on the held-out test set, and how the three models compare.`} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Accuracy" value={metric(t.accuracy)} />
        <Stat label="Recall (malignant caught)" value={metric(t.recall)} />
        <Stat label="Specificity (benign correct)" value={metric(t.specificity)} />
        <Stat label="ROC-AUC" value={metric(t.roc_auc)} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Confusion matrix" subtitle={`${SHORT_MODEL[primary]} · ${t.n_samples} test samples`}>
          <Confusion t={t} />
        </Card>
        <Card title="Model comparison" subtitle="Missed and false alarms on the test set; recall from cross-validation on training data">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Model</th><th>Missed</th><th>False alarms</th><th>CV recall</th></tr></thead>
              <tbody>
                {models.map((m) => (
                  <tr key={m} className={m === primary ? "bg-brand-soft/60" : ""}>
                    <td className="font-medium text-ink">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: MODEL_COLORS[m] }} aria-hidden />
                      {SHORT_MODEL[m]}{m === primary && <span className="ml-2 text-xs font-semibold text-brand-deep">primary</span>}
                    </td>
                    <td>{d.test[m].false_negatives}</td>
                    <td>{d.test[m].false_positives}</td>
                    <td>{cvRecall(m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-ink-muted">{cvNote}</p>
        </Card>
      </div>

      <Notice tone="info" title="How to read these numbers">
        <ul className="list-disc space-y-1 pl-5">
          <li>The test set has {t.n_samples} samples. The 95% interval for recall is {metric(lo)}–{metric(hi)} (Wilson), so small differences are within noise.</li>
          {tied && <li>SVM and Logistic Regression are nearly tied: in repeated cross-validation their differences are smaller than the fold-to-fold variation.</li>}
          <li>The primary model was chosen by cross-validation on training data, not by the test set.</li>
        </ul>
      </Notice>

      {d.test_set_usage && (
        <Notice tone="warn" title="How the held-out test set has been used">
          <ul className="list-disc space-y-1 pl-5">{d.test_set_usage.map((s) => <li key={s}>{s}</li>)}</ul>
        </Notice>
      )}

      <details className="card group">
        <summary className="focus-ring cursor-pointer list-none rounded font-display text-base font-semibold text-ink">
          More detail: ROC curves and the cross-validation study <span className="text-xs font-normal text-ink-muted group-open:hidden">— show</span>
        </summary>
        <div className="mt-5 space-y-6">
          <RocChart test={d.test} />
          {d.model_comparison && (
            <div className="overflow-x-auto">
              <p className="mb-2 text-sm text-ink-muted">{d.model_comparison.protocol}</p>
              <table className="table-base">
                <thead><tr><th>Metric</th><th>SVM − LR (mean)</th><th>SD across folds</th></tr></thead>
                <tbody>
                  {["recall", "specificity", "roc_auc", "pr_auc", "brier"].filter((k) => d.model_comparison!.paired_svm_minus_lr[k]).map((k) => (
                    <tr key={k}><td>{k.replace("_", "-").toUpperCase()}</td><td>{signed(d.model_comparison!.paired_svm_minus_lr[k].mean_diff, 4)}</td><td>{d.model_comparison!.paired_svm_minus_lr[k].std_diff.toFixed(4)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ul className="list-disc space-y-1 pl-5 text-xs text-ink-muted">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      </details>
    </div>
  );
}
