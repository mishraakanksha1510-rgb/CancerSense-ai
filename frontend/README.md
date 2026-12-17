# CancerSense AI — Frontend

> **Don't Just Predict. Explain.** React + Vite + TypeScript frontend for the CancerSense AI FastAPI backend.

⚠️ **This is an educational research prototype.** It is not a medical device, is not clinically validated and cannot diagnose cancer.

Every number, prediction, SHAP value and chatbot answer shown in the UI comes from the running backend. The frontend contains no mock data, sample results or hard-coded metrics.

## Stack

React 18 · Vite 5 · TypeScript (strict) · Tailwind CSS 3 · Recharts 2 · Axios · React Router 6 · Lucide icons.

## Setup

Requires Node.js 18+ (tested with Node 24 and npm 11) and the backend from `../backend`.

```bash
# 1. Backend (separate terminal)
cd CancerSense-AI/backend
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
uvicorn app.main:app --port 8000

# 2. Frontend
cd CancerSense-AI/frontend
copy .env.example .env            # macOS/Linux: cp .env.example .env
npm install
npm run dev                       # http://localhost:5173
```

| Command | Purpose |
|---|---|
| `npm run dev` | Development server on port 5173, with hot reload |
| `npm run build` | Type-check (`tsc -b`) and production build into `dist/` |
| `npm run preview` | Serve the production build on port 5173 |
| `npm run typecheck` | Type-check only |

### Environment

| Variable | Default | Meaning |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:8000` in `npm run dev` only; **no default in production builds** | Backend base URL, with no trailing slash. This is read at build time and defined only in `src/api/client.ts`. A deployed build without it shows "Backend URL not configured". |

The backend allows CORS from `http://localhost:5173` and `http://127.0.0.1:5173` by default, so keep the frontend on port 5173 (`strictPort` is set). If you serve it from another origin, add that origin to the backend's `CORS_ORIGINS` in `backend/.env`.

## Deploying to Vercel

The frontend is in the `frontend/` subfolder of the repository, so the Vercel project **must** use:

| Setting | Value |
|---|---|
| Root Directory | `frontend` |
| Framework Preset | Vite |
| Install / Build Command | `npm ci` / `npm run build` (also pinned in `vercel.json`) |
| Output Directory | `dist` |
| Environment variable | `VITE_API_BASE_URL` = the public HTTPS URL of the deployed backend |

`vercel.json` sends every client-side route (`/predict`, `/results`, …) to `index.html`, so direct links and page refreshes work.

**Two config files, one for each possible Root Directory setting** (Vercel reads `vercel.json` only from the configured Root Directory):
- `frontend/vercel.json`: used when Root Directory = `frontend` (recommended).
- `/vercel.json` (repository root): used only if Root Directory is left at the repository root. It builds `frontend/` (`npm ci --prefix frontend`, output `frontend/dist`) and applies the same SPA rewrite.

**Automatic deploys need Vercel's Git integration.** When the project is connected to this GitHub repository, every push to `main` appears in GitHub as a deployment with a status from Vercel. If GitHub shows no Vercel deployments or statuses on your commits, pushes are not reaching Vercel. In that case go to Vercel → Project → Settings → Git, connect `mishraakanksha1510-rgb/CancerSense-ai` with production branch `main`, then deploy `main` once. "Redeploy" on an old deployment rebuilds that same old commit.

The FastAPI backend is **not** deployed by this project. Deploy it separately and add the Vercel domain to the backend's `CORS_ORIGINS`. Until then, the deployed site loads but shows "Backend offline".

## Pages

| Route | Page | Backend calls |
|---|---|---|
| `/` | **Dashboard:** overview, live model info, real test metrics, global SHAP importance, feature glossary | `/health`, `/model-info`, `/model-performance`, `/feature-importance` |
| `/predict` | **Prediction:** 30 validated inputs in Mean / Standard Error / Worst tabs. Values can be pasted (30 numbers), or the public WDBC example can be loaded from the backend's OpenAPI schema. | `/openapi.json` (example only), `/predict`, `/compare-models` |
| `/results` | **Results:** research classification, calibrated probability with the uncertainty band, every warning, four reliability checks, all-model table, model information, limitations | Uses the responses stored from the Prediction page; can retry `/compare-models` |
| `/explain` | **Explainability:** per-sample SHAP (diverging bar chart and a 30-row table), with a model and top-k picker, plus global importance | `/explain`, `/feature-importance` |
| `/models` | **Model Comparison:** test metrics, ROC curves, confusion matrices, the repeated-CV SVM vs. LR study, the second-opinion warning study, and your sample's model agreement | `/model-performance` |
| `/assistant` | **Help Assistant** (labelled **AI Assistant** only when the backend reports an active LLM): chat showing the mode, cited sources, safety flags and suggested questions | `/health`, `/chat` |
| `/reports` | **Reports:** PDF download for the latest analysis, with an optional non-identifying label | `/report` |

| `/image-research` | **Image research (experimental)**: upload → backend validation and preprocessing preview. **No model, no prediction, nothing stored.** | `/image-research/status`, `/image-research/preprocess` |
| `/learn` | **Breast changes**: educational guidance; same advice for every change, no scores | `/education/breast-changes?lang=` |
| `/dataset` | Dataset provenance, split counts, checksum, training ranges for all 30 features | `/model-info` |
| `/methodology` | Live pipeline, validation rules, test-set usage record, adoption criteria | `/model-info`, `/model-performance` |
| `/responsible-ai` | What the system does and doesn't do, and its limitations | none (static) |

**Language:** an English/हिंदी switch in the sidebar (`src/i18n`). Navigation, disclaimers, the footer and the education page are translated; long technical pages show an "English only" note. **All Hindi text is a draft pending native-speaker review.**

The latest analysis (your input plus the backend's responses) is kept in `sessionStorage` for the current tab only, so a page refresh doesn't lose it. Chat history is kept the same way. Nothing else is persisted.

## Responsible-AI behaviour built into the UI

- **Wording:** results are called a *research classification* ("Malignant-like pattern"), never a diagnosis. A disclaimer appears on every results page and in the footer.
- **Probability display:** probabilities are labelled *calibrated probability*, show the backend's interpretation text, and display as `>0.999` / `<0.001` instead of 100% or 0%.
- **Uncertain results:** if the result falls inside the uncertainty band, the headline becomes **"Uncertain — model abstains"**.
- **Reliability status:** the backend's `reliability` field (the more severe of `/predict` and `/compare-models`, the same rule the PDF uses) drives the badge:
  - **Not reliable** for out-of-distribution input. The headline becomes "No reliable classification", and the probability is withheld unless the user explicitly reveals the raw output.
  - **Needs caution** whenever any warning exists.
  - **No warnings raised** only when there are none.

  Every backend warning is shown verbatim.
- **Input validation:** the form enforces the same definitional rules as the backend: worst ≥ mean, and size > 0.
- **Agreement:** the "agreement does not prove correctness" note is always shown with model comparisons.
- **SHAP:** explanations show the units, whether the explainer is exact or approximate, and the "not causation" notes.
- **Model comparison:** the page presents SVM vs. Logistic Regression as a statistical tie and explains the second-opinion check's roughly 10% false-alarm rate.
- **No personal data:** the report's analysis label rejects anything but `[A-Za-z0-9_-]` and warns against entering names or record numbers.

## Error handling

A single API client (`src/api/client.ts`) turns every failure into one of these types:

| Kind | When | What the UI shows |
|---|---|---|
| `network` | No response, because the backend is down or CORS blocked it | "Backend unreachable", with the base URL and how to fix it. The sidebar status shows *Backend offline* with a Retry button. |
| `validation` | HTTP 422 | Field-level messages; server errors are also mapped onto the matching form inputs |
| `unavailable` | HTTP 503 (models not trained) | "Models unavailable — run `python train.py`" |
| `server` | HTTP 5xx | Generic message; no internals are shown |
| `timeout` | More than 60 s (120 s for PDFs) | "Request timed out", with Retry |

Every data panel has loading, error-with-retry and empty states.

## Accessibility and responsiveness

- **Keyboard and screen readers:** a skip-to-content link, labelled inputs with `aria-invalid` and `aria-describedby`, arrow-key tab switching, visible focus rings and `aria-live` status regions. Chart information is also provided as tables.
- **Mobile:** below 1024 px the sidebar becomes a slide-in drawer (Escape closes it). Verified with no horizontal page scroll at a 390 px width.
- **Reduced motion:** the `prefers-reduced-motion` setting is respected.
- **Chart colours:** chosen to stay distinguishable for colour-blind users, with legends and labels on every chart.

## Project structure

```
src/
├── api/            client.ts (axios + error normalisation), types.ts (mirrors backend schemas)
├── components/     Layout (sidebar/drawer/status), ui (cards, buttons, states), charts (Recharts), NeedsAnalysis
├── context/        BackendContext (health + model-info), AnalysisContext (latest analysis)
├── lib/            features.ts (30-feature order + WDBC descriptions), format.ts, useApi.ts
└── pages/          Dashboard, Predict, Results, Explainability, ModelComparison, Assistant, Reports, NotFound
```

See [API_INTEGRATION.md](API_INTEGRATION.md) for the endpoint-by-endpoint contract.

## Troubleshooting

- **"Backend unreachable":**
  - Start the backend on the port in `VITE_API_BASE_URL`.
  - Check http://localhost:8000/health in a browser.
  - Make sure the frontend runs on port 5173 (CORS).
- **Requests hang:** a backend started with `--reload` long ago can stop responding. Restart it.
- **"Models unavailable":** run `python train.py` in `backend/`.
