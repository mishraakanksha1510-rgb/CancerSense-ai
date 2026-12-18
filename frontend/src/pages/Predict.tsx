import { CheckCircle2, ClipboardPaste, Database, Eraser, FileUp, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, api } from "../api/client";
import type { Features, TestSample } from "../api/types";
import { Badge, Button, Card, ErrorState, PageHeader, cx } from "../components/ui";
import { useAnalysis } from "../context/AnalysisContext";
import { useBackend } from "../context/BackendContext";
import { FEATURE_NAMES, GROUPS, MEASUREMENTS, type GroupKey } from "../lib/features";
import { num } from "../lib/format";
import { getTestSamples, matchTestSample } from "../lib/testSamples";

type Values = Record<string, string>;
const EMPTY: Values = Object.fromEntries(FEATURE_NAMES.map((f) => [f, ""]));
const SIZE_FEATURES = ["radius", "perimeter", "area"].flatMap((b) => [`${b}_mean`, `${b}_worst`]);
/** UI guard only: values above this multiple of the training maximum are treated as typos and blocked. */
const ABSURD_FACTOR = 10;

function validateOne(raw: string): string | null {
  const s = raw.trim();
  if (s === "") return "Missing value";
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return "Not a number";
  const v = Number(s);
  if (!Number.isFinite(v)) return "Must be a finite number";
  if (v < 0) return "Negative — a physical measurement cannot be below 0";
  return null;
}

/** Read 30 values from CSV text: a header row of feature names, a raw wdbc.data row (id, B/M, 30 values) or 30 numbers. */
function parseCsv(text: string): { values?: number[]; error?: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { error: "The file is empty." };
  const split = (l: string) => l.split(/[,;\t]/).map((t) => t.trim().replace(/^"|"$/g, ""));
  const header = split(lines[0]);
  if (header.some((h) => FEATURE_NAMES.includes(h))) {
    const row = lines[1] ? split(lines[1]) : [];
    const missing = FEATURE_NAMES.filter((f) => !header.includes(f));
    if (missing.length) return { error: `Header is missing: ${missing.slice(0, 4).join(", ")}${missing.length > 4 ? "…" : ""}` };
    return { values: FEATURE_NAMES.map((f) => Number(row[header.indexOf(f)])) };
  }
  for (const l of lines) {
    const t = split(l).filter((x) => x !== "");
    if (t.length === 32 && /^[BM]$/i.test(t[1])) return { values: t.slice(2).map(Number) };
    if (t.length === 30) return { values: t.map(Number) };
  }
  const all = lines.flatMap((l) => split(l)).filter((x) => x !== "");
  if (all.length === 30) return { values: all.map(Number) };
  return { error: `Expected 30 values (or a header row with the 30 feature names); found ${all.length}.` };
}

export default function Predict() {
  const navigate = useNavigate();
  const { health, info } = useBackend();
  const { setAnalysis } = useAnalysis();
  const [values, setValues] = useState<Values>(EMPTY);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<GroupKey>("mean");
  const [source, setSource] = useState("manual entry");
  const [chip, setChip] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [loadingExample, setLoadingExample] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const slowTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(slowTimer.current), []);

  const ranges = useMemo(() => Object.fromEntries((info.data?.features ?? []).map((f) => [f.name, f.train_range])), [info.data]);
  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    for (const f of FEATURE_NAMES) {
      const msg = validateOne(values[f]) ?? serverErrors[f];
      if (msg) e[f] = msg;
    }
    for (const f of SIZE_FEATURES) if (!e[f] && Number(values[f]) <= 0) e[f] = "Must be greater than 0 — a cell nucleus has a positive size";
    for (const f of FEATURE_NAMES) {
      const r = ranges[f];
      if (!e[f] && r && r.max > 0 && Number(values[f]) > r.max * ABSURD_FACTOR) {
        e[f] = `Implausible: more than ${ABSURD_FACTOR}× the largest value in the training data (${num(r.max, 4)}). Check for a typo.`;
      }
    }
    for (const m of MEASUREMENTS) {
      const mf = `${m.key}_mean`, wf = `${m.key}_worst`;
      if (!e[mf] && !e[wf] && Number(values[wf]) < Number(values[mf])) {
        const msg = `Worst (${values[wf]}) is below mean (${values[mf]}) — “worst” is the mean of the 3 largest values, so it cannot be smaller`;
        e[mf] = msg; e[wf] = msg;
      }
    }
    return e;
  }, [values, serverErrors, ranges]);
  const validCount = FEATURE_NAMES.length - Object.keys(errors).length;
  const errorsByGroup = (g: GroupKey) => MEASUREMENTS.filter((m) => errors[`${m.key}_${g}`]).length;
  const ready = !!health.data?.models_ready;

  const fill = (vals: number[] | Features, src: string, chipText?: string) => {
    const arr = Array.isArray(vals) ? vals : FEATURE_NAMES.map((f) => vals[f]);
    setValues(Object.fromEntries(FEATURE_NAMES.map((f, i) => [f, Number.isNaN(arr[i]) ? "" : String(arr[i])])));
    setTouched({}); setServerErrors({}); setSubmitAttempted(true); setSource(src); setChip(chipText ?? null); setInputError(null); setError(null);
  };
  const setValue = (f: string, v: string) => {
    setValues((s) => ({ ...s, [f]: v }));
    setServerErrors((s) => { const n = { ...s }; delete n[f]; return n; });
    if (!source.startsWith("edited") && source !== "manual entry") setSource(`edited ${source}`);
  };

  const loadExample = async () => {
    setLoadingExample(true); setError(null);
    try {
      const samples = await getTestSamples();
      const s: TestSample = samples[Math.floor(Math.random() * samples.length)];
      fill(s.features, `held-out test sample (dataset row ${s.dataset_row})`);
    } catch (e) { setError(e as ApiError); } finally { setLoadingExample(false); }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) { setInputError("Please choose a .csv file."); return; }
    if (file.size > 1024 * 1024) { setInputError("The CSV file is larger than 1 MB."); return; }
    const parsed = parseCsv(await file.text());
    if (parsed.error) { setInputError(`${file.name}: ${parsed.error}`); setChip(null); return; }
    fill(parsed.values!, `CSV file ${file.name}`, `📄 ${file.name} · ${parsed.values!.length} values loaded`);
  };

  const applyPaste = () => {
    const parts = pasteText.split(/[\s,;\t]+/).filter(Boolean);
    if (parts.length !== 30) { setInputError(`Expected 30 values in the standard order, found ${parts.length}.`); return; }
    fill(parts.map(Number), "pasted values");
    setPasteText("");
  };

  const clearAll = () => { setValues(EMPTY); setTouched({}); setServerErrors({}); setSubmitAttempted(false); setSource("manual entry"); setChip(null); setError(null); setInputError(null); };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true); setError(null);
    if (Object.keys(errors).length) {
      const firstBad = GROUPS.find((g) => errorsByGroup(g.key) > 0);
      if (firstBad) setTab(firstBad.key);
      return;
    }
    const features: Features = Object.fromEntries(FEATURE_NAMES.map((f) => [f, Number(values[f])]));
    setSubmitting(true); setSlow(false);
    slowTimer.current = window.setTimeout(() => setSlow(true), 5000);
    try {
      const [prediction, comparison, samples] = await Promise.all([
        api.predict(features), api.compareModels(features).catch(() => null), getTestSamples().catch(() => [] as TestSample[]),
      ]);
      const match = matchTestSample(features, samples);
      setAnalysis({ features, source, submittedAt: new Date().toISOString(), prediction, comparison,
        testSample: match ? { dataset_row: match.dataset_row, label: match.label } : null });
      navigate("/results");
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr);
      if (apiErr.kind === "validation") {
        const map: Record<string, string> = {};
        apiErr.details.forEach((d) => { const f = d.field.replace(/^features\./, ""); if (FEATURE_NAMES.includes(f)) map[f] = d.message; });
        setServerErrors(map);
      }
    } finally { window.clearTimeout(slowTimer.current); setSubmitting(false); setSlow(false); }
  };

  const onTabKey = (e: KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next = GROUPS[(i + (e.key === "ArrowRight" ? 1 : GROUPS.length - 1)) % GROUPS.length].key;
    setTab(next); tabRefs.current[next]?.focus();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Predict" subtitle="Enter the 30 WDBC cell measurements. The result is a research classification, not a diagnosis." />

      <div className="inline-flex rounded-btn border border-card-line bg-card p-1 shadow-soft" role="tablist" aria-label="Input type">
        <span role="tab" aria-selected="true" className="rounded-[10px] bg-brand px-4 py-2 text-sm font-semibold text-white">Numbers (30 values)</span>
        <Link role="tab" aria-selected="false" to="/image-research" className="focus-ring rounded-[10px] px-4 py-2 text-sm font-medium text-ink-muted hover:text-ink">Image</Link>
      </div>

      {health.error && <ErrorState error={health.error} onRetry={health.reload} />}

      <form onSubmit={onSubmit} noValidate className="space-y-6">
        <Card title="Enter the 30 values" subtitle={<>Source: <span className="text-ink">{source}</span></>}>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-btn border border-card-line p-4">
              <p className="flex items-center gap-2 font-medium text-ink"><FileUp className="h-4 w-4 text-brand" aria-hidden /> Upload CSV</p>
              <p className="mt-1 text-xs text-ink-muted">30 values, a header row with the feature names, or a wdbc.data row.</p>
              <input ref={fileRef} id="csv-file" type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" aria-label="Upload a CSV file with 30 values" />
              <Button type="button" variant="secondary" className="mt-3" onClick={() => fileRef.current?.click()}>Choose CSV file</Button>
              {chip && <p className="mt-3"><Badge tone="ok">{chip}</Badge></p>}
            </div>
            <div className="rounded-btn border border-card-line p-4">
              <label htmlFor="paste" className="flex items-center gap-2 font-medium text-ink"><ClipboardPaste className="h-4 w-4 text-brand" aria-hidden /> Paste</label>
              <textarea id="paste" rows={2} value={pasteText} onChange={(e) => setPasteText(e.target.value)} className="input mt-2 font-mono text-xs"
                placeholder="30 values separated by commas, spaces or new lines" />
              <Button type="button" variant="secondary" className="mt-2" onClick={applyPaste} disabled={!pasteText.trim()}>Apply values</Button>
            </div>
            <div className="rounded-btn border border-card-line p-4">
              <p className="flex items-center gap-2 font-medium text-ink"><Database className="h-4 w-4 text-brand" aria-hidden /> Load example</p>
              <p className="mt-1 text-xs text-ink-muted">A real sample from the held-out test set (not used for training).</p>
              <Button type="button" variant="secondary" className="mt-3" onClick={loadExample} loading={loadingExample} disabled={!health.data}>Load example</Button>
            </div>
          </div>
          {inputError && <p className="mt-3 text-sm text-status-danger" role="alert">{inputError}</p>}
        </Card>

        <Card title="Measurements"
          actions={<p role="status" className={cx("inline-flex items-center gap-1.5 text-sm font-semibold", validCount === 30 ? "text-brand-deep" : "text-ink-muted")}>
            {validCount === 30 && <CheckCircle2 className="h-4 w-4" aria-hidden />}{validCount === 30 ? "✓ " : ""}{validCount} of 30 values valid</p>}>
          <div role="tablist" aria-label="Feature groups" className="mb-5 flex flex-wrap gap-2">
            {GROUPS.map((g, i) => {
              const n = submitAttempted ? errorsByGroup(g.key) : 0;
              return (
                <button key={g.key} ref={(el) => { tabRefs.current[g.key] = el; }} role="tab" type="button" id={`tab-${g.key}`}
                  aria-selected={tab === g.key} aria-controls={`panel-${g.key}`} tabIndex={tab === g.key ? 0 : -1}
                  onClick={() => setTab(g.key)} onKeyDown={(e) => onTabKey(e, i)}
                  className={cx("focus-ring flex items-center gap-2 rounded-btn border px-4 py-2 text-sm font-medium transition",
                    tab === g.key ? "border-brand bg-brand-soft text-brand-deep" : "border-card-line text-ink-muted hover:text-ink")}>
                  {g.label}{n > 0 && <Badge tone="danger">{n} to fix</Badge>}
                </button>
              );
            })}
          </div>
          {GROUPS.map((g) => (
            <div key={g.key} role="tabpanel" id={`panel-${g.key}`} aria-labelledby={`tab-${g.key}`} hidden={tab !== g.key}>
              <p className="mb-4 text-xs text-ink-muted">{g.description}</p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {MEASUREMENTS.map((m) => {
                  const f = `${m.key}_${g.key}`;
                  const err = (touched[f] || submitAttempted || serverErrors[f]) ? errors[f] : undefined;
                  const r = ranges[f];
                  const v = Number(values[f]);
                  const outside = !err && r && values[f].trim() !== "" && (v < r.min || v > r.max);
                  return (
                    <div key={f}>
                      <label htmlFor={f} className="mb-1 block text-sm font-medium text-ink">{m.label} <span className="text-ink-muted">({g.label.toLowerCase()})</span></label>
                      <input id={f} name={f} inputMode="decimal" autoComplete="off" value={values[f]}
                        onChange={(e) => setValue(f, e.target.value)} onBlur={() => setTouched((t) => ({ ...t, [f]: true }))}
                        aria-invalid={!!err} aria-describedby={`${f}-hint`}
                        className={cx("input", err && "border-status-danger focus:border-status-danger focus:ring-status-danger/30")}
                        placeholder={r ? `typical ${num(r.p01, 3)} – ${num(r.p99, 3)}` : "value ≥ 0"} />
                      <p id={`${f}-hint`} className={cx("mt-1 text-xs", err ? "text-status-danger" : outside ? "text-status-warntext" : "text-ink-muted")}>
                        {err ? err : outside ? `Outside the training range (${num(r!.min, 4)}–${num(r!.max, 4)}); the result will flag an unfamiliar input.` : m.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </Card>

        <div className="flex flex-col items-start gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!ready || submitting} className="px-6 py-3 text-base">
              {submitting ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Running 3 models, SHAP and reliability checks…</> : "Analyse"}
            </Button>
            <Button type="button" variant="ghost" onClick={clearAll}><Eraser className="h-4 w-4" aria-hidden /> Clear</Button>
          </div>
          {slow && <p role="status" className="text-sm text-status-warntext">Waking up the server, this can take up to 50 seconds</p>}
          {!ready && health.data && <p className="text-sm text-status-warntext">The backend has no trained models loaded.</p>}
          {submitAttempted && Object.keys(errors).length > 0 && (
            <p className="text-sm text-status-danger" role="alert">{Object.keys(errors).length} field(s) need attention before submitting.</p>
          )}
          {error && <div className="w-full"><ErrorState error={error} /></div>}
        </div>
      </form>
    </div>
  );
}
