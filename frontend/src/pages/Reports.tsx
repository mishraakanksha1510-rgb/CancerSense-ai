import { CheckCircle2, Download, FileText } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ApiError, api } from "../api/client";
import type { ModelName } from "../api/types";
import { NeedsAnalysis } from "../components/NeedsAnalysis";
import { Button, Card, Disclaimer, ErrorState, Notice, PageHeader, Select } from "../components/ui";
import type { Analysis } from "../context/AnalysisContext";
import { useBackend } from "../context/BackendContext";
import { SHORT_MODEL, dateTime } from "../lib/format";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

const CONTENTS = [
  "Sample analysis ID and generation time",
  "Research classification, calibrated probabilities and decision threshold",
  "Uncertainty status, band and how it was chosen",
  "Out-of-distribution and second-opinion checks, with every warning",
  "Comparison of all three models and the agreement note",
  "SHAP bar chart and top-10 contribution table",
  "Held-out test metrics and model-selection rationale",
  "Research limitations and the educational disclaimer",
];

interface Done { file: string; size: number; at: string }

function ReportForm({ a }: { a: Analysis }) {
  const { info } = useBackend();
  const [sampleId, setSampleId] = useState("");
  const [model, setModel] = useState<ModelName>(a.model ?? a.prediction.model);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [done, setDone] = useState<Done[]>([]);
  const idError = sampleId && !ID_PATTERN.test(sampleId) ? "Use 1–40 letters, digits, “-” or “_” only (no spaces)." : null;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (idError) return;
    setLoading(true);
    setError(null);
    try {
      const { blob, sampleId: sid } = await api.report(a.features, model, sampleId || undefined);
      const file = "CancerSense_Report.pdf";
      void sid;
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement("a"), { href: url, download: file });
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setDone((d) => [{ file, size: blob.size, at: new Date().toISOString() }, ...d]);
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Card className="lg:col-span-3" title="Generate PDF report" subtitle={<>For your latest analysis · input: <span className="text-ink">{a.source}</span> · {dateTime(a.submittedAt)}</>}>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="sample-id" className="label">Analysis label (optional)</label>
            <input
              id="sample-id"
              value={sampleId}
              onChange={(e) => setSampleId(e.target.value)}
              maxLength={40}
              autoComplete="off"
              aria-invalid={!!idError}
              aria-describedby="sample-id-hint"
              placeholder="e.g. DEMO-001 (auto-generated if empty)"
              className="input mt-1"
            />
            <p id="sample-id-hint" className={idError ? "mt-1 text-xs text-status-danger" : "mt-1 text-xs text-ink-faint"}>
              {idError ?? "Never enter a patient name, date of birth or medical record number."}
            </p>
          </div>
          <div className="sm:w-80">
            <Select<ModelName> id="report-model" label="Model" value={model} onChange={setModel} options={[
              { value: "logistic_regression", label: SHORT_MODEL.logistic_regression },
              { value: "random_forest", label: SHORT_MODEL.random_forest },
              { value: "svm", label: `${SHORT_MODEL.svm}${info.data?.primary_model === "svm" ? " (primary)" : ""}` },
            ]} />
          </div>
          <Button type="submit" loading={loading} disabled={!!idError}>
            <Download className="h-4 w-4" aria-hidden /> {loading ? "Generating report…" : "Generate & download PDF"}
          </Button>
          {loading && <p className="text-xs text-ink-muted" role="status">The backend is computing the prediction, comparison and SHAP values (usually under a few seconds).</p>}
          {error && <ErrorState error={error} />}
        </form>

        {done.length > 0 && (
          <div className="mt-6">
            <p className="label mb-2">Downloaded this session</p>
            <ul className="space-y-2">
              {done.map((d) => (
                <li key={d.at} className="flex items-center gap-2 rounded-lg border border-status-ok/30 bg-status-ok/5 px-3 py-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-status-ok" aria-hidden />
                  <span className="truncate text-ink">{d.file}</span>
                  <span className="ml-auto shrink-0 text-xs text-ink-muted">{(d.size / 1024).toFixed(0)} KB · {dateTime(d.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card className="lg:col-span-2" title="What the report contains">
        <ul className="space-y-2 text-sm text-ink-muted">
          {CONTENTS.map((c) => <li key={c} className="flex gap-2"><FileText className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />{c}</li>)}
        </ul>
        <div className="mt-4"><Notice tone="info">The report contains no personal information. It is generated on demand and not stored by the server.</Notice></div>
      </Card>
    </div>
  );
}

export default function Reports() {
  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Download a PDF research report for your latest analysis, generated by the backend." />
      <Disclaimer />
      <NeedsAnalysis what="A report">{(a) => <ReportForm a={a} />}</NeedsAnalysis>
    </div>
  );
}
