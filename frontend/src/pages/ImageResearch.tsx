import { FlaskRound, ImageOff, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ApiError, api } from "../api/client";
import type { ImagePreprocessResult } from "../api/types";
import { Badge, Button, Card, ErrorState, Loading, Notice, PageHeader, cx } from "../components/ui";
import { EnglishOnlyNote } from "../i18n";
import { num } from "../lib/format";
import { useApi } from "../lib/useApi";

const ACCEPT = ["image/png", "image/jpeg"];

/**
 * Experimental image research page. Validates and preprocesses an image on the backend, in memory.
 * There is NO image model: this page never shows a prediction, score or probability.
 */
export default function ImageResearch() {
  const status = useApi(api.imageStatus, []);
  const [result, setResult] = useState<ImagePreprocessResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const maxMb = status.data?.max_upload_mb ?? 10;

  const handle = async (file: File | undefined) => {
    setResult(null); setError(null); setClientError(null);
    if (!file) return;
    if (!ACCEPT.includes(file.type)) { setClientError("Only PNG and JPEG images are accepted."); return; }
    if (file.size > maxMb * 1024 * 1024) { setClientError(`The file is larger than ${maxMb} MB.`); return; }
    setBusy(true);
    try { setResult(await api.imagePreprocess(file)); }
    catch (e) { setError(e as ApiError); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ""; }
  };

  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); void handle(e.dataTransfer.files?.[0]); };

  return (
    <div className="space-y-6">
      <PageHeader title="Image research (experimental)"
        subtitle="A research pipeline skeleton: file validation and preprocessing only. It is separate from the numerical WDBC model." />
      <EnglishOnlyNote />

      <Notice tone="danger" title="No image model — no prediction">
        There is no trained image model in this project, so this page never produces a prediction, score or probability.
        It is not a medical device and is not clinically validated. Do not upload identifiable patient images. Uploaded files are
        processed in memory and are not stored.
      </Notice>

      <Card title="Try the preprocessing pipeline" subtitle={`PNG or JPEG, up to ${maxMb} MB. Checked by file signature, decoded in full, size-limited.`}>
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          className={cx("flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
            drag ? "border-brand bg-brand/10" : "border-card-line bg-canvas/40")}
        >
          <Upload className="h-8 w-8 text-brand-soft" aria-hidden />
          <p className="mt-2 text-sm text-ink">Drag an image here, or</p>
          <input id="image-file" ref={inputRef} type="file" accept="image/png,image/jpeg" className="sr-only" tabIndex={-1}
            aria-label="Choose an image file" onChange={(e: ChangeEvent<HTMLInputElement>) => void handle(e.target.files?.[0])} />
          <Button type="button" variant="secondary" className="mt-2" onClick={() => inputRef.current?.click()} loading={busy}>Choose a file</Button>
        </div>
        {busy && <Loading label="Validating and preprocessing on the backend…" />}
        {clientError && <p role="alert" className="mt-3 text-sm text-status-danger">{clientError}</p>}
        {error && <div className="mt-4"><ErrorState error={error} /></div>}
      </Card>

      {result && (
        <Card title="Preprocessing result" actions={<Badge tone="neutral"><ImageOff className="h-3 w-3" aria-hidden /> no prediction</Badge>}>
          <div className="grid gap-6 md:grid-cols-[auto,1fr]">
            <figure>
              <img src={`data:image/png;base64,${result.preview_png_base64}`} width={224} height={224}
                alt="Preprocessed 224 by 224 grayscale preview of the uploaded image" className="rounded-lg border border-card-line" />
              <figcaption className="mt-1 text-[11px] text-ink-faint">Preprocessed preview (metadata removed)</figcaption>
            </figure>
            <div className="space-y-4 text-sm">
              <p className="text-ink">{result.message}</p>
              <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 text-ink-muted">
                <dt>Original</dt><dd className="text-ink">{result.original.format} · {result.original.width}×{result.original.height} · {result.original.mode} · {(result.original.size_bytes / 1024).toFixed(0)} KB</dd>
                <dt>Output</dt><dd className="text-ink">{result.preprocessing.output_shape.join("×")} grayscale, values in [0, 1]</dd>
                <dt>Intensity</dt><dd className="text-ink">mean {num(result.preprocessing.intensity.mean, 3)} · SD {num(result.preprocessing.intensity.std, 3)}</dd>
                <dt>Stored</dt><dd className="text-ink">{result.stored ? "yes" : "no — processed in memory only"}</dd>
              </dl>
              <ol className="list-decimal space-y-1 pl-5 text-ink-muted">{result.preprocessing.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
          </div>
        </Card>
      )}

      {status.loading && <Loading />}
      {status.error && <ErrorState error={status.error} onRetry={status.reload} />}
      {status.data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Why there is no image model">
            <p className="text-sm text-ink-muted">{status.data.reason}</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-muted">{status.data.requirements_before_a_model.map((r) => <li key={r}>{r}</li>)}</ul>
          </Card>
          <Card title="Candidate public datasets to evaluate" subtitle="Not downloaded or used. Licenses and terms must be verified by the team first.">
            <ul className="space-y-2 text-sm">
              {status.data.candidate_public_datasets_to_evaluate.map((d) => (
                <li key={d.name} className="flex gap-2"><FlaskRound className="mt-0.5 h-4 w-4 shrink-0 text-brand-soft" aria-hidden />
                  <span><span className="text-ink">{d.name}</span> — <span className="text-ink-muted">{d.note}</span></span></li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
