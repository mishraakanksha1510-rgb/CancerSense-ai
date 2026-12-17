"""HTTP endpoints. All heavy objects are loaded once and cached; nothing is retrained per request."""

from fastapi import APIRouter, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app.config import API_VERSION, CLASS_NAMES, FEATURE_NAMES, TEST_SET_USAGE
from app.schemas import (
    ChatRequest, ChatResponse, CompareRequest, CompareResponse, ErrorResponse, ExplainRequest,
    ExplainResponse, ModelName, PredictRequest, PredictResponse, ReportRequest,
)
from app.services import chatbot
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
        ready, detail = True, {"primary_model": reg.primary, "models_loaded": list(reg.models)}
    except Exception as e:  # report, don't crash
        ready, detail = False, {"error": str(e)}
    return {"status": "ok" if ready else "degraded", "models_ready": ready, "api_version": API_VERSION,
            "chatbot": chatbot.llm_status(), **detail}


@router.get("/model-info", tags=["Models"], responses=ERRORS, summary="Models, features and training setup")
def model_info():
    reg = get_registry()
    m = reg.metadata
    return {
        "project": m["project"], "dataset": m["dataset"], "positive_class": m["positive_class"],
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


@router.post("/report", tags=["Report"], responses={**ERRORS, 200: {"content": {"application/pdf": {}},
                                                                    "description": "PDF report"}},
             response_class=Response, summary="Download a PDF research report for one sample")
def report_endpoint(req: ReportRequest):
    pdf, sample_id = build_report(req.features.model_dump(), req.model, req.sample_id)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="cancersense_report_{sample_id}.pdf"',
                             "X-Sample-Id": sample_id})
