import { CheckCircle2, ImageIcon, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ApiError, api } from "../api/client";
import type { ImagePrediction, ImagePreprocessResult } from "../api/types";
import { useApi } from "../lib/useApi";
import { Badge, Button, Card, ErrorState, cx } from "./ui";

const ACCEPT = ["image/png", "image/jpeg"];

/**
 * Shared image flow (Predict → Image tab and the Research (Images) page).
 * Upload → server-side validation in memory → checklist → "Analyse image".
 * "Analyse image" only calls a model when the backend reports model_available (IMAGE_MODEL_ENABLED and a loaded
 * model). No image model exists today, so it shows the NEXT VERSION card and never a label, probability or heatmap.
 */
export function ImageFlow() {
  const status = useApi(api.imageStatus, []);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<ImagePreprocessResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [analysed, setAnalysed] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [prediction, setPrediction] = useState<ImagePrediction | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const maxMb = status.data?.max_upload_mb ?? 10;
  const modelAvailable = status.data?.model_available === true;

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const handle = async (f: File | undefined) => {
    setResult(null); setError(null); setClientError(null); setAnalysed(false); setPrediction(null); setProgress(null);
    if (inputRef.current) inputRef.current.value = "";
    if (!f) return;
    if (!ACCEPT.includes(f.type)) { setClientError("Only PNG and JPEG images are accepted."); return; }
    if (f.size > maxMb * 1024 * 1024) { setClientError(`The file is larger than ${maxMb} MB.`); return; }
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setProgress(0);
    try { setResult(await api.imagePreprocess(f, setProgress)); setProgress(1); }
    catch (e) { setError(e as ApiError); setProgress(null); }
  };

  const analyse = async () => {
    setAnalysed(true); setPrediction(null); setError(null);
    if (!modelAvailable || !file) return;           // NEXT VERSION card, no request
    setAnalysing(true);
    try { setPrediction(await api.imagePredict(file)); } catch (e) { setError(e as ApiError); } finally { setAnalysing(false); }
  };

  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); void handle(e.dataTransfer.files?.[0]); };
  const uploading = progress !== null && !result && !error;
  const c = result?.checks;
  const checklist = result ? [
    { ok: c?.signature_verified ?? true, text: `File signature verified (${result.original.format})` },
    { ok: c?.decoded_in_full ?? true, text: `Decoded in full · ${result.original.width} × ${result.original.height}` },
    { ok: (c?.under_size_limit ?? true) && !(c?.stored ?? result.stored), text: `Under ${c?.max_upload_mb ?? maxMb} MB · not stored` },
  ] : [];

  return (
    <div className="space-y-6">
      <Card title="Upload an image" subtitle={`PNG or JPEG, up to ${maxMb} MB. Processed in memory on the server and not stored.`}>
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
          className={cx("flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
            drag ? "border-brand bg-brand-soft/50" : "border-card-line bg-canvas")}>
          <Upload className="h-8 w-8 text-brand" aria-hidden />
          <p className="mt-2 text-sm text-ink">Drag and drop an image here, or</p>
          <input ref={inputRef} type="file" accept="image/png,image/jpeg" className="sr-only" tabIndex={-1}
            aria-label="Choose an image file" onChange={(e: ChangeEvent<HTMLInputElement>) => void handle(e.target.files?.[0])} />
          <Button type="button" variant="secondary" className="mt-2" onClick={() => inputRef.current?.click()}>Choose a file</Button>
        </div>

        {progress !== null && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-ink-muted">
              <span>{uploading ? (progress < 1 ? "Uploading…" : "Checking the file on the server…") : "Upload complete"}</span>
              <span className="tabular-nums">{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-card-raised" role="progressbar" aria-label="Upload progress"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <div className="h-2 rounded-full bg-brand transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        )}
        {clientError && <p role="alert" className="mt-3 text-sm text-status-danger">{clientError}</p>}
        {error && <div className="mt-4"><ErrorState error={error} /></div>}

        {previewUrl && (result || uploading) && (
          <div className="mt-5 grid gap-6 md:grid-cols-[auto,1fr]">
            <figure>
              <img src={previewUrl} alt={`Preview of ${file?.name ?? "the uploaded image"}`}
                className="max-h-56 max-w-[16rem] rounded-lg border border-card-line object-contain" />
              <figcaption className="mt-1 max-w-[16rem] truncate text-[11px] text-ink-faint">{file?.name}</figcaption>
            </figure>
            <div>
              {result && (
                <ul className="space-y-2 text-sm" aria-label="File checks">
                  {checklist.map((k) => (
                    <li key={k.text} className="flex items-center gap-2 text-ink">
                      <CheckCircle2 className={cx("h-4 w-4", k.ok ? "text-brand" : "text-status-danger")} aria-hidden />
                      <span>{k.ok ? "✅" : "❌"} {k.text}</span>
                    </li>
                  ))}
                </ul>
              )}
              {result && (
                <Button type="button" className="mt-5" onClick={analyse} loading={analysing}>
                  <ImageIcon className="h-4 w-4" aria-hidden /> Analyse image
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>

      {analysed && !modelAvailable && (
        <section className="card border-2 border-accent/40" aria-labelledby="next-version">
          <Badge tone="accent">NEXT VERSION</Badge>
          <p id="next-version" className="mt-3 font-display text-xl font-bold text-ink">
            {status.data?.not_available_message ?? "Image prediction is planned for the next version. Today the AI prediction uses the 30 cell measurements."}
          </p>
        </section>
      )}

      {analysed && modelAvailable && prediction && (
        <Card title="Image result" subtitle="Research output of the image model — not a diagnosis.">
          <div className="grid gap-6 md:grid-cols-[auto,1fr]">
            <img src={`data:image/png;base64,${prediction.gradcam_png_base64}`} alt="Grad-CAM overlay from the image model"
              className="max-h-56 rounded-lg border border-card-line" />
            <div className="space-y-2 text-sm">
              <p className="font-display text-xl font-bold text-ink">{prediction.label} · {Math.round(prediction.probability * 100)}%</p>
              {prediction.warnings.map((w) => <p key={w} className="rounded-btn bg-status-warnbg px-3 py-2 text-status-warntext">⚠ {w}</p>)}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
