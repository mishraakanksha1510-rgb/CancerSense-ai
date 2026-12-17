# API Integration — CancerSense AI Frontend

How the frontend uses the FastAPI backend. The backend's own contract, with real request/response examples, is in
[`../backend/FRONTEND_INTEGRATION.md`](../backend/FRONTEND_INTEGRATION.md). The machine-readable schema is in [`../backend/docs/openapi.json`](../backend/docs/openapi.json).
TypeScript types in `src/api/types.ts` mirror those schemas.

## Client

`src/api/client.ts` creates one axios instance:

- `baseURL` = `import.meta.env.VITE_API_BASE_URL`. This is the only place the backend URL is defined.
  - In `npm run dev` only, it falls back to `http://localhost:8000`.
  - In a production build without it, every call fails immediately with `ApiError.kind = "config"` ("Backend URL not configured"). No request is sent and no URL is guessed.
  - If the URL answers with HTML instead of JSON (for example, it points at the frontend itself), the call fails with a clear error instead of rendering bad data.
- Timeout: 60 s, or 120 s for the PDF.
- JSON requests. `POST /report` uses `responseType: "blob"`, and its JSON error bodies are parsed back out of the blob.
- Every rejection becomes an `ApiError { kind, message, details[], status }` (see the README's error table). Pages never catch raw axios errors.

## Endpoint usage

| Function | HTTP | Used by | Notes |
|---|---|---|---|
| `api.health()` | `GET /health` | `BackendContext` (every page) | Drives the sidebar status. `models_ready` gates model-dependent calls. `chatbot.enabled` / `provider` labels the assistant. |
| `api.modelInfo()` | `GET /model-info` | Dashboard, Predict, Results | Primary model, training ranges for input hints, uncertainty bands, versions, `trained_at` |
| `api.modelPerformance()` | `GET /model-performance` | Dashboard, Model Comparison | `test.<model>` metrics, `roc_curve`, `confusion_matrix`, `notes`, `model_comparison`, `second_opinion_evaluation` |
| `api.featureImportance(model?)` | `GET /feature-importance?model=` | Dashboard, Explainability | Global mean \|SHAP\| (sorted) |
| `api.predict(features, model?)` | `POST /predict` | Predict | Body `{features, model?}` |
| `api.compareModels(features)` | `POST /compare-models` | Predict (in parallel with predict), Results (retry) | If this call fails, the analysis is still shown and the comparison can be retried |
| `api.explain(features, model?, top_k)` | `POST /explain` | Explainability | `top_k` is one of 5, 10, 15 or 30 |
| `api.chat(message, history)` | `POST /chat` | Assistant | `history` = the last 20 turns, each truncated to 4000 characters. `message` ≤ 2000 characters (enforced in the UI). |
| `api.report(features, model?, sample_id?)` | `POST /report` | Reports | Returns `{blob, sampleId}`; the sample ID comes from the `X-Sample-Id` header |
| `api.exampleFeatures()` | `GET /openapi.json` | Predict → "Load public WDBC example" | Reads `components.schemas.Features.example`, the real WDBC sample with ID 842302 that the backend publishes. It is labelled as such wherever it's used. |

## Input contract

- **Keys:** exactly the 30 WDBC feature names, in any order. `src/lib/features.ts` builds them in the official order (10 mean, 10 SE, 10 worst).
- **Client-side validation:** before submission, the frontend checks each value is required, numeric, finite and ≥ 0.
- **Training-range hints:** values outside the training range (from `/model-info`) get a soft warning but are still sent, so the backend's out-of-distribution check can report them.
- **Server errors:** a 422's `details[].field` (for example `features.area_mean`) is mapped back to the matching input.

## How responses are displayed

- `probability.malignant` / `benign`: `prob()`, which shows `>0.999` / `<0.001` at the extremes, plus `probability.interpretation`.
- Test metrics (accuracy, recall, …): `metric()`, exact to 3 decimals. These are empirical rates, not model probabilities.
- `uncertainty.is_uncertain === true`: the headline becomes "Uncertain — model abstains".
- **Badge and headline** come from `reliability.level`, taking the more severe of `/predict` and `/compare-models`; this is `src/lib/reliability.ts`, and the PDF report uses the same rule:
  - `unreliable`: "Not reliable", the headline "No reliable classification", and the probability withheld (`show_probability: false`). Only an explicit "show raw model output" toggle reveals it, marked NOT RELIABLE.
  - `caution`: "Needs caution". Any warning applies.
  - `no_flags`: "No warnings raised", only when there are no warnings at all.
- **Validation:** the form enforces the backend's definitional rules (worst ≥ mean, size > 0) and lists `GET /model-info` → `validation_rules`.
- **Assistant label:** "Help Assistant" unless `/health` → `chatbot.enabled` is true.
- `warnings[]` from `/predict` and `/compare-models` are de-duplicated and all shown verbatim.
- SHAP: orange-red `#D9603F` = toward Malignant and teal `#1E9BA3` = toward Benign. Units come from `output_space`.
- Model colours are fixed per model: LR `#B08E1C` (gold), SVM `#1E9BA3` (teal), RF `#D2483C` (red); validated for the dark-green card surface, always shown with legends/tables.

## Not used by the frontend

Nothing. Every backend endpoint is connected, and no endpoint is invented. The OpenAPI document is used only to read the published example input.
