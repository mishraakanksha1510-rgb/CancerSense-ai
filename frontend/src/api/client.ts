import axios, { AxiosError } from "axios";
import type {
  ApiErrorDetail, ChatResponse, ChatTurn, CompareResponse, EducationContent, ExplainResponse, Features, GlobalImportance,
  AssistantMeta, ImagePrediction, ImagePreprocessResult, ImageResearchStatus, ResultContext, TestSamples,
  Health, ModelInfo, ModelName, ModelPerformance, PredictResponse,
} from "./types";

/**
 * The ONLY place the backend URL is defined.
 * - Set VITE_API_BASE_URL (build-time) for every deployed build, e.g. https://your-backend.onrender.com
 * - Local `npm run dev` falls back to http://localhost:8000 for convenience.
 * - A production build without VITE_API_BASE_URL never guesses a URL: every call fails with kind "config".
 */
const DEV_FALLBACK = "http://localhost:8000";
const configured = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
export const API_BASE_URL: string = (configured || (import.meta.env.DEV ? DEV_FALLBACK : "")).replace(/\/+$/, "");
export const API_CONFIGURED = API_BASE_URL !== "";

const http = axios.create({ baseURL: API_BASE_URL || undefined, timeout: 60_000, headers: { "Content-Type": "application/json" } });

/**
 * Global "slow request" tracking: any request still pending after SLOW_MS marks the app as slow, so the layout
 * can show "Waking up the server…" (the free backend sleeps when idle).
 */
const SLOW_MS = 5000;
let pending = 0;
let slowCount = 0;
const listeners = new Set<(slow: boolean) => void>();
const emit = () => listeners.forEach((l) => l(slowCount > 0));
export function onSlowChange(fn: (slow: boolean) => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }
export async function trackSlow<T>(p: Promise<T>): Promise<T> {
  pending++;
  let slow = false;
  const timer = setTimeout(() => { slow = true; slowCount++; emit(); }, SLOW_MS);
  try { return await p; } finally {
    clearTimeout(timer); pending--;
    if (slow) { slowCount--; emit(); }
  }
}
export const pendingRequests = () => pending;

export type ApiErrorKind = "config" | "network" | "validation" | "unavailable" | "server" | "timeout" | "unknown";

const notConfigured = () => new ApiError("config",
  "This deployment has no backend URL. Set the VITE_API_BASE_URL environment variable to the public HTTPS URL " +
  "of the CancerSense AI backend and redeploy.");

/** Normalised error for every API call. */
export class ApiError extends Error {
  constructor(public kind: ApiErrorKind, message: string, public details: ApiErrorDetail[] = [], public status?: number) {
    super(message);
  }
}

async function readBody(data: unknown): Promise<unknown> {
  // Blob responses (PDF endpoint) carry JSON errors as Blob
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    try { return JSON.parse(await data.text()); } catch { return null; }
  }
  return data;
}

async function toApiError(err: unknown): Promise<ApiError> {
  if (!axios.isAxiosError(err)) return new ApiError("unknown", (err as Error)?.message || "Unexpected error");
  const e = err as AxiosError;
  if (e.code === "ECONNABORTED") return new ApiError("timeout", "The backend took too long to respond. Please try again.");
  if (!e.response) {
    return new ApiError("network",
      `Cannot reach the CancerSense AI backend at ${API_BASE_URL}. Make sure it is running ` +
      "(uvicorn app.main:app --port 8000) and that this site's origin is allowed by the backend's CORS_ORIGINS.");
  }
  const status = e.response.status;
  const body = (await readBody(e.response.data)) as { error?: string; message?: string; details?: ApiErrorDetail[] } | null;
  const message = body?.message || e.message;
  if (status === 422) return new ApiError("validation", message || "Invalid input", body?.details || [], status);
  if (status === 503) return new ApiError("unavailable", message || "Models are not available. Run `python train.py` in the backend.", [], status);
  if (status >= 500) return new ApiError("server", "The backend reported an internal error. Please try again.", [], status);
  return new ApiError("unknown", message || `Request failed (${status})`, body?.details || [], status);
}

async function call<T>(request: () => Promise<{ data: T; headers?: unknown }>): Promise<T> {
  if (!API_CONFIGURED) throw notConfigured();
  let res: { data: T; headers?: unknown };
  try { res = await trackSlow(request()); } catch (err) { throw await toApiError(err); }
  // Guard against a mis-pointed base URL (e.g. the frontend's own host) answering with HTML instead of JSON.
  if (typeof res.data === "string") {
    throw new ApiError("network", `The server at ${API_BASE_URL} did not return CancerSense API data. Check VITE_API_BASE_URL.`);
  }
  return res.data;
}

export const api = {
  health: () => call<Health>(() => http.get("/health")),
  modelInfo: () => call<ModelInfo>(() => http.get("/model-info")),
  modelPerformance: () => call<ModelPerformance>(() => http.get("/model-performance")),
  featureImportance: (model?: ModelName) =>
    call<GlobalImportance>(() => http.get("/feature-importance", { params: model ? { model } : {} })),
  predict: (features: Features, model?: ModelName) =>
    call<PredictResponse>(() => http.post("/predict", { features, ...(model ? { model } : {}) })),
  compareModels: (features: Features) => call<CompareResponse>(() => http.post("/compare-models", { features })),
  explain: (features: Features, model?: ModelName, top_k = 10) =>
    call<ExplainResponse>(() => http.post("/explain", { features, top_k, ...(model ? { model } : {}) })),
  chat: (message: string, history: ChatTurn[]) => call<ChatResponse>(() => http.post("/chat", { message, history })),
  testSamples: () => call<TestSamples>(() => http.get("/test-samples")),
  imageStatus: () => call<ImageResearchStatus>(() => http.get("/image-research/status")),
  imagePreprocess: (file: File, onProgress?: (fraction: number) => void) => {
    const form = new FormData();
    form.append("file", file);
    return call<ImagePreprocessResult>(() => http.post("/image-research/preprocess", form, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (e) => { if (onProgress && e.total) onProgress(e.loaded / e.total); },
    }));
  },
  imagePredict: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return call<ImagePrediction>(() => http.post("/image-research/predict", form, { headers: { "Content-Type": "multipart/form-data" } }));
  },
  education: (lang: "en" | "hi") => call<EducationContent>(() => http.get("/education/breast-changes", { params: { lang } })),
  /** Returns the PDF blob plus the server-assigned sample id. */
  report: async (features: Features, model?: ModelName, sample_id?: string) => {
    if (!API_CONFIGURED) throw notConfigured();
    try {
      const r = await trackSlow(http.post("/report", { features, ...(model ? { model } : {}), ...(sample_id ? { sample_id } : {}) },
        { responseType: "blob", timeout: 120_000 }));
      return { blob: r.data as Blob, sampleId: (r.headers["x-sample-id"] as string) || sample_id || "report" };
    } catch (err) { throw await toApiError(err); }
  },
  /**
   * Streaming assistant (server-sent events over fetch). Calls onMeta once, onDelta per text chunk.
   * If the backend has no /assistant/chat yet (404), falls back to the non-streaming /chat endpoint.
   */
  assistantChat: async (message: string, history: ChatTurn[], context: ResultContext | null,
    onMeta: (m: AssistantMeta) => void, onDelta: (t: string) => void, signal?: AbortSignal): Promise<void> => {
    if (!API_CONFIGURED) throw notConfigured();
    let res: Response;
    try {
      res = await trackSlow(fetch(`${API_BASE_URL}/assistant/chat`, {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ message, history, ...(context ? { context } : {}) }), signal,
      }));
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      throw new ApiError("network", `Cannot reach the CancerSense AI backend at ${API_BASE_URL}.`);
    }
    if (res.status === 404 || res.status === 405) {
      const r = await api.chat(message, history);
      onMeta({ mode: r.mode === "llm" ? "llm" : "knowledge_base", sources: r.sources, safety_flags: r.safety_flags,
        disclaimer: r.disclaimer, suggested_questions: r.suggested_questions, used_result_context: false });
      onDelta(r.answer);
      return;
    }
    if (!res.ok || !res.body) {
      let body: { message?: string; details?: ApiErrorDetail[] } | null = null;
      try { body = await res.json(); } catch { /* not JSON */ }
      const kind = res.status === 422 ? "validation" : res.status >= 500 ? "server" : "unknown";
      throw new ApiError(kind, body?.message || `Request failed (${res.status})`, body?.details || [], res.status);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, idx); buf = buf.slice(idx + 2);
        const event = /^event: (.*)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (!event || data === undefined) continue;
        const parsed = JSON.parse(data);
        if (event === "meta") onMeta(parsed as AssistantMeta);
        else if (event === "delta") onDelta((parsed as { text: string }).text);
      }
    }
  },
  /** The public WDBC example (dataset ID 842302) published in the backend's OpenAPI schema. */
  exampleFeatures: async (): Promise<Features> => {
    const spec = await call<{ components?: { schemas?: { Features?: { example?: Features } } } }>(() => http.get("/openapi.json"));
    const ex = spec.components?.schemas?.Features?.example;
    if (!ex) throw new ApiError("unknown", "The backend did not publish an example input.");
    return ex;
  },
};
