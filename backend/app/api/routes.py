"""HTTP endpoints. All heavy objects are loaded once and cached; nothing is retrained per request."""

from fastapi import APIRouter, File, Query, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response, StreamingResponse

from app.config import API_VERSION, CLASS_NAMES, FEATURE_NAMES, TEST_SET_USAGE
from app.schemas import (
    AssistantRequest,
    ChatRequest, ChatResponse, CompareRequest, CompareResponse, ErrorResponse, ExplainRequest,
    ExplainResponse, ModelName, PredictRequest, PredictResponse, ReportRequest,
)
from app.services import assistant, chatbot, image_research
from app.services.education import breast_changes
from app.services.test_samples import test_samples
from app.services.explainability import explain, get_global_importance
from app.services.prediction import (
    DISCLAIMER, VALIDATION_RULES, compare_models, feature_display_name, get_registry, predict,
)
from app.services.report import build_report

router = APIRouter()

ERRORS = {422: {"model": ErrorResponse, "description": "Invalid input"},
          503: {"model": ErrorResponse, "description": "Model artifacts not available"}}


@router.get("/health", tags=["System"], summary="Service health and readiness")
def health():
    try:
        reg = get_registry()
        ready, detail = True, {"primary_model": reg.primary, "models_loaded": list(reg.models),
                               "model_version": reg.model_version}
    except Exception as e:  # report, don't crash
        ready, detail = False, {"error": str(e)}
    return {"status": "ok" if ready else "degraded", "models_ready": ready, "api_version": API_VERSION,
            "chatbot": chatbot.llm_status(), "assistant": assistant.status(), **detail}


@router.get("/model-info", tags=["Models"], responses=ERRORS, summary="Models, features and training setup")
def model_info():
    reg = get_registry()
    m = reg.metadata
    return {
        "project": m["project"], "model_version": reg.model_version,
        "dataset": m["dataset"], "positive_class": m["positive_class"],
        "class_labels": CLASS_NAMES, "primary_model": m["primary_model"],
        "selection_rationale": m["selection_rationale"], "trained_at": m["trained_at"],
        "random_state": m["random_state"], "cv_folds": m["cv_folds"],
        "models": {n: {k: v for k, v in info.items() if k != "file"} for n, info in m["models"].items()},
        "features": [{"name": f, "display_name": feature_display_name(f), "order": i,
                      "train_range": {k: reg.feature_stats[f][k] for k in ("min", "max", "mean", "p01", "p99")}}
                     for i, f in enumerate(FEATURE_NAMES)],
        "validation_rules": VALIDATION_RULES,
        "versions": m["versions"], "disclaimer": DISCLAIMER,
    }


@router.get("/model-performance", tags=["Models"], responses=ERRORS,
            summary="Actual evaluation metrics (training CV + held-out test set)")
def model_performance():
    reg = get_registry()
    return {**reg.metrics, "model_comparison": reg.model_comparison,
            "second_opinion_evaluation": reg.warning_evaluation, "test_set_usage": TEST_SET_USAGE,
            "disclaimer": DISCLAIMER}


@router.get("/feature-importance", tags=["Explainability"], responses=ERRORS,
            summary="Global SHAP feature importance (precomputed on training data)")
def feature_importance(model: ModelName | None = Query(None, description="Defaults to the primary model")):
    return get_global_importance(model)


@router.post("/predict", tags=["Prediction"], response_model=PredictResponse, responses=ERRORS,
             summary="Research classification with calibrated probability, uncertainty and OOD checks")
def predict_endpoint(req: PredictRequest):
    return predict(req.features.model_dump(), req.model)


@router.post("/compare-models", tags=["Prediction"], response_model=CompareResponse, responses=ERRORS,
             summary="Run all three models and report agreement")
def compare_endpoint(req: CompareRequest):
    return compare_models(req.features.model_dump())


@router.post("/explain", tags=["Explainability"], response_model=ExplainResponse, responses=ERRORS,
             summary="SHAP explanation of one prediction")
def explain_endpoint(req: ExplainRequest):
    return explain(req.features.model_dump(), req.model, req.top_k)


@router.post("/chat", tags=["Assistant"], response_model=ChatResponse, responses={422: ERRORS[422]},
             summary="CancerSense Assistant (educational; cannot alter predictions)")
async def chat_endpoint(req: ChatRequest):
    return await run_in_threadpool(chatbot.chat, req.message, [t.model_dump() for t in req.history])


@router.get("/test-samples", tags=["Models"],
            summary="Held-out WDBC test samples with their real labels (public dataset; not used for training)")
def list_test_samples():
    samples = test_samples()
    return {"count": len(samples),
            "note": ("Held-out test split of the public UCI WDBC dataset. These samples were not used to train, tune or "
                     "select the models; the test set was later inspected to analyse errors (see /model-performance)."),
            "samples": samples}


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "unknown")


@router.get("/assistant/status", tags=["Assistant"], summary="Which mode the assistant is in (no secrets)")
def assistant_status():
    return assistant.status()


@router.post("/assistant/chat", tags=["Assistant"], responses={422: ERRORS[422], 429: {"model": ErrorResponse}},
             summary="Streaming assistant (server-sent events). Uses an LLM when LLM_API_KEY is set, else the knowledge base")
def assistant_chat(req: AssistantRequest, request: Request):
    ok, retry = assistant.limiter.allow(_client_ip(request))
    if not ok:
        return JSONResponse(status_code=429, headers={"Retry-After": str(retry)},
                            content={"error": "rate_limited", "details": [],
                                     "message": f"Too many questions. Please wait {retry} seconds and try again."})
    ctx = req.context.model_dump() if req.context else None
    return StreamingResponse(assistant.stream_chat(req.message, [t.model_dump() for t in req.history], ctx),
                             media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/image-research/status", tags=["Image research (experimental)"],
            summary="Status of the experimental image module (no model is available)")
def image_research_status():
    return image_research.status()


@router.post("/image-research/preprocess", tags=["Image research (experimental)"],
             summary="Validate and preprocess an image in memory (no prediction, nothing stored)",
             responses={422: ERRORS[422], 413: {"model": ErrorResponse, "description": "File too large"}})
async def image_research_preprocess(file: UploadFile = File(...)):
    data = await file.read(image_research.MAX_BYTES + 1)     # bounded read
    await file.close()
    try:
        return await run_in_threadpool(image_research.analyse_upload, data, file.filename)
    except image_research.ImageValidationError as e:
        status = 413 if e.code == "too_large" else 422
        return JSONResponse(status_code=status, content={"error": "image_validation_error", "message": str(e),
                                                         "details": [{"field": "file", "type": e.code, "message": str(e)}]})


@router.post("/image-research/predict", tags=["Image research (experimental)"],
             summary="Image prediction (only when IMAGE_MODEL_ENABLED and a real image model is loaded)",
             responses={503: {"model": ErrorResponse, "description": "No image model available"}})
async def image_research_predict(file: UploadFile = File(...)):
    await file.close()
    # No image model exists in this project: never fabricate a label, probability or heatmap.
    return JSONResponse(status_code=503, content={"error": "image_model_unavailable",
                                                  "message": image_research.NOT_AVAILABLE_MESSAGE, "details": []})


@router.get("/education/breast-changes", tags=["Education"],
            summary="Educational information on breast changes (no diagnosis, no risk score)")
def education_breast_changes(lang: str = Query("en", pattern="^(en|hi)$")):
    return breast_changes(lang)


@router.post("/report", tags=["Report"], responses={**ERRORS, 200: {"content": {"application/pdf": {}},
                                                                    "description": "PDF report"}},
             response_class=Response, summary="Download a PDF research report for one sample")
def report_endpoint(req: ReportRequest):
    pdf, sample_id = build_report(req.features.model_dump(), req.model, req.sample_id)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": 'attachment; filename="CancerSense_Report.pdf"',
                             "X-Sample-Id": sample_id})
