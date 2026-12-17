import { ClipboardPaste, Database, Eraser, FlaskConical, Info } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "../api/client";
import type { Features, ModelName } from "../api/types";
import { Badge, Button, Card, Disclaimer, ErrorState, Notice, PageHeader, Select, cx } from "../components/ui";
import { useAnalysis } from "../context/AnalysisContext";
import { useBackend } from "../context/BackendContext";
import { FEATURE_NAMES, GROUPS, MEASUREMENTS, type GroupKey } from "../lib/features";
import { SHORT_MODEL, num } from "../lib/format";

type Values = Record<string, string>;
const EMPTY: Values = Object.fromEntries(FEATURE_NAMES.map((f) => [f, ""]));
const SIZE_FEATURES = ["radius", "perimeter", "area"].flatMap((b) => [`${b}_mean`, `${b}_worst`]);

function validate(raw: string): string | null {
  const s = raw.trim();
  if (s === "") return "Required";
  if (!/^[+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) {
    return s.startsWith("-") ? "Must be ≥ 0 (physical measurement)" : "Enter a number";
  }
  const v = Number(s);
  if (!Number.isFinite(v)) return "Must be a finite number";
  if (v < 0) return "Must be ≥ 0";
  return null;
}

export default function Predict() {
  const navigate = useNavigate();
  const { health, info } = useBackend();
  const { setAnalysis } = useAnalysis();
  const [values, setValues] = useState<Values>(EMPTY);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<GroupKey>("mean");
  const [model, setModel] = useState<ModelName | "">("");
  const [source, setSource] = useState("manual entry");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [loadingExample, setLoadingExample] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const ranges = useMemo(() => Object.fromEntries((info.data?.features ?? []).map((f) => [f.name, f.train_range])), [info.data]);
  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    for (const f of FEATURE_NAMES) {
      const msg = validate(values[f]) ?? serverErrors[f];
      if (msg) e[f] = msg;
    }
    // Same definitional rules as the backend (see GET /model-info -> validation_rules).
    for (const f of SIZE_FEATURES) {
      if (!e[f] && Number(values[f]) <= 0) e[f] = "Must be greater than 0 — a traced cell nucleus has a positive size.";
    }
    for (const m of MEASUREMENTS) {
      const mf = `${m.key}_mean`, wf = `${m.key}_worst`;
      if (!e[mf] && !e[wf] && Number(values[wf]) < Number(values[mf])) {
        const msg = `Worst (${values[wf]}) is below mean (${values[mf]}). WDBC “worst” is the mean of the 3 largest values, so it cannot be smaller than the mean — check for a typo.`;
        e[mf] = msg;
        e[wf] = msg;
      }
    }
    return e;
  }, [values, serverErrors]);
  const filled = FEATURE_NAMES.filter((f) => values[f].trim() !== "").length;
  const errorsByGroup = (g: GroupKey) => MEASUREMENTS.filter((m) => errors[`${m.key}_${g}`]).length;
  const ready = !!health.data?.models_ready;

  const setValue = (f: string, v: string) => {
    setValues((s) => ({ ...s, [f]: v }));
    setServerErrors((s) => { const n = { ...s }; delete n[f]; return n; });
    if (source !== "manual entry" && !source.startsWith("edited")) setSource(`edited ${source}`);
  };

  const fill = (feats: Features, src: string) => {
    setValues(Object.fromEntries(FEATURE_NAMES.map((f) => [f, String(feats[f])])));
    setTouched({});
    setServerErrors({});
    setSubmitAttempted(false);
    setSource(src);
  };

  const clearAll = () => {
    setValues(EMPTY);
    setTouched({});
    setServerErrors({});
    setSubmitAttempted(false);
    setSource("manual entry");
    setError(null);
  };

  const loadExample = async () => {
    setLoadingExample(true);
    setError(null);
    try {
      fill(await api.exampleFeatures(), "public WDBC example (dataset ID 842302)");
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setLoadingExample(false);
    }
  };

  const applyPaste = () => {
    const parts = pasteText.split(/[\s,;\t]+/).filter(Boolean);
    if (parts.length !== 30) { setPasteError(`Expected 30 values in the official order, found ${parts.length}.`); return; }
    const bad = parts.findIndex((p) => validate(p));
    if (bad >= 0) { setPasteError(`Value ${bad + 1} (${FEATURE_NAMES[bad]}) is invalid: "${parts[bad]}".`); return; }
    fill(Object.fromEntries(FEATURE_NAMES.map((f, i) => [f, Number(parts[i])])), "pasted values");
    setPasteError(null);
    setPasteOpen(false);
    setPasteText("");
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    setError(null);
    if (Object.keys(errors).length) {
      const firstBad = GROUPS.find((g) => errorsByGroup(g.key) > 0);
      if (firstBad) setTab(firstBad.key);
      return;
    }
    const features: Features = Object.fromEntries(FEATURE_NAMES.map((f) => [f, Number(values[f])]));
    setSubmitting(true);
    try {
      const [prediction, comparison] = await Promise.all([
        api.predict(features, model || undefined),
        api.compareModels(features).catch(() => null),
      ]);
      setAnalysis({ features, model: model || undefined, source, submittedAt: new Date().toISOString(), prediction, comparison });
      navigate("/results");
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr);
      if (apiErr.kind === "validation") {
        const map: Record<string, string> = {};
        apiErr.details.forEach((d) => { const f = d.field.replace(/^features\./, ""); if (FEATURE_NAMES.includes(f)) map[f] = d.message; });
        setServerErrors(map);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onTabKey = (e: KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next = GROUPS[(i + (e.key === "ArrowRight" ? 1 : GROUPS.length - 1)) % GROUPS.length].key;
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="New analysis"
        subtitle="Enter the 30 WDBC nuclear measurements computed from a digitised fine-needle aspirate image. This platform uses numeric features only — no image upload."
      />
      <Disclaimer />

      {health.error && <ErrorState error={health.error} onRetry={health.reload} />}

      <form onSubmit={onSubmit} noValidate className="space-y-6">
        <Card
          title="Input source"
          subtitle={<>Current source: <span className="text-ink">{source}</span> · {filled}/30 values entered</>}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={loadExample} loading={loadingExample} disabled={!health.data}>
                <Database className="h-4 w-4" aria-hidden /> Load public WDBC example
              </Button>
              <Button type="button" variant="secondary" onClick={() => setPasteOpen((o) => !o)} aria-expanded={pasteOpen} aria-controls="paste-panel">
                <ClipboardPaste className="h-4 w-4" aria-hidden /> Paste 30 values
              </Button>
              <Button type="button" variant="ghost" onClick={clearAll}>
                <Eraser className="h-4 w-4" aria-hidden /> Clear
              </Button>
            </div>
          }
        >
          <p className="text-xs text-ink-muted">
            The example is a real sample from the public UCI dataset, fetched from the backend's API schema. It is clearly
            labelled as such in your results and report — use your own measurements for any other purpose.
          </p>
          {info.data?.validation_rules && (
            <details className="mt-3 text-xs text-ink-muted">
              <summary className="focus-ring cursor-pointer rounded text-ink">Input validation rules (enforced by the backend)</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">{info.data.validation_rules.map((r) => <li key={r}>{r}</li>)}</ul>
            </details>
          )}
          {pasteOpen && (
            <div id="paste-panel" className="mt-4 space-y-2">
              <label htmlFor="paste" className="label">30 values in official order (mean ×10, SE ×10, worst ×10), separated by commas, spaces or tabs</label>
              <textarea id="paste" rows={3} value={pasteText} onChange={(e) => setPasteText(e.target.value)} className="input font-mono text-xs"
                placeholder="radius_mean, texture_mean, …, fractal_dimension_worst" />
              {pasteError && <p className="text-sm text-status-danger" role="alert">{pasteError}</p>}
              <Button type="button" variant="secondary" onClick={applyPaste} disabled={!pasteText.trim()}>Apply values</Button>
            </div>
          )}
        </Card>

        <Card title="Measurements">
          <div role="tablist" aria-label="Feature groups" className="mb-5 flex flex-wrap gap-2">
            {GROUPS.map((g, i) => {
              const n = submitAttempted ? errorsByGroup(g.key) : 0;
              return (
                <button
                  key={g.key}
                  ref={(el) => { tabRefs.current[g.key] = el; }}
                  role="tab"
                  type="button"
                  id={`tab-${g.key}`}
                  aria-selected={tab === g.key}
                  aria-controls={`panel-${g.key}`}
                  tabIndex={tab === g.key ? 0 : -1}
                  onClick={() => setTab(g.key)}
                  onKeyDown={(e) => onTabKey(e, i)}
                  className={cx("focus-ring flex items-center gap-2 rounded-lg border px-4 py-2 text-sm transition",
                    tab === g.key ? "border-brand/60 bg-brand/15 text-ink" : "border-card-line text-ink-muted hover:text-ink")}
                >
                  {g.label}
                  {n > 0 && <Badge tone="danger">{n} to fix</Badge>}
                </button>
              );
            })}
          </div>

          {GROUPS.map((g) => (
            <div key={g.key} role="tabpanel" id={`panel-${g.key}`} aria-labelledby={`tab-${g.key}`} hidden={tab !== g.key}>
              <p className="mb-4 flex items-start gap-2 text-xs text-ink-muted"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />{g.description}</p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {MEASUREMENTS.map((m) => {
                  const f = `${m.key}_${g.key}`;
                  const err = (touched[f] || submitAttempted || serverErrors[f]) ? errors[f] : undefined;
                  const r = ranges[f];
                  const v = Number(values[f]);
                  const outside = !err && r && values[f].trim() !== "" && (v < r.min || v > r.max);
                  return (
                    <div key={f}>
                      <label htmlFor={f} className="mb-1 block text-sm font-medium text-ink">{m.label} <span className="text-ink-faint">({g.label.toLowerCase()})</span></label>
                      <input
                        id={f}
                        name={f}
                        inputMode="decimal"
                        autoComplete="off"
                        value={values[f]}
                        onChange={(e) => setValue(f, e.target.value)}
                        onBlur={() => setTouched((t) => ({ ...t, [f]: true }))}
                        aria-invalid={!!err}
                        aria-describedby={`${f}-hint`}
                        className={cx("input", err && "border-status-danger focus:border-status-danger focus:ring-status-danger/40")}
                        placeholder={r ? `typical ${num(r.p01, 3)} – ${num(r.p99, 3)}` : "value ≥ 0"}
                      />
                      <p id={`${f}-hint`} className={cx("mt-1 text-xs", err ? "text-status-danger" : outside ? "text-status-warn" : "text-ink-faint")}>
                        {err ? err
                          : outside ? `Outside the training range (${num(r!.min, 4)}–${num(r!.max, 4)}); the result will carry an out-of-distribution warning.`
                          : m.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </Card>

        <Card title="Run">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="sm:w-80">
              <Select<ModelName | "">
                id="model"
                label="Model"
                value={model}
                onChange={setModel}
                options={[
                  { value: "", label: `Primary model${info.data ? ` (${SHORT_MODEL[info.data.primary_model]})` : ""}` },
                  { value: "logistic_regression", label: SHORT_MODEL.logistic_regression },
                  { value: "random_forest", label: SHORT_MODEL.random_forest },
                  { value: "svm", label: SHORT_MODEL.svm },
                ]}
              />
            </div>
            <Button type="submit" loading={submitting} disabled={!ready} className="sm:ml-auto sm:px-6">
              <FlaskConical className="h-4 w-4" aria-hidden /> Analyse sample
            </Button>
          </div>
          {!ready && health.data && <p className="mt-3 text-sm text-status-warn">The backend has no trained models loaded.</p>}
          {submitAttempted && Object.keys(errors).length > 0 && (
            <p className="mt-3 text-sm text-status-danger" role="alert">{Object.keys(errors).length} field(s) need attention before submitting.</p>
          )}
          {error && <div className="mt-4"><ErrorState error={error} /></div>}
          <div className="mt-4">
            <Notice tone="info">The analysis runs the selected model (/predict) and all three models (/compare-models) on your input. Nothing is stored on the server.</Notice>
          </div>
        </Card>
      </form>
    </div>
  );
}
