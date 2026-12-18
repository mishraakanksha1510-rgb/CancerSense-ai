"""
CancerSense AI - FastAPI application.

Run (from backend/):  uvicorn app.main:app --reload --port 8000
Docs: http://localhost:8000/docs
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router
from app.config import API_VERSION, CORS_ORIGIN_REGEX, CORS_ORIGINS
from app.services.prediction import ArtifactsMissingError, InputValidationError, get_registry

log = logging.getLogger("cancersense")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        reg = get_registry()  # load artifacts once at startup
        from app.services.explainability import get_explainer
        for name in reg.models:
            get_explainer(name)
        log.info("Loaded models %s (primary: %s)", list(reg.models), reg.primary)
    except ArtifactsMissingError as e:
        log.error("%s", e)  # API still starts; /health reports degraded and model endpoints return 503
    yield


app = FastAPI(
    title="CancerSense AI API",
    version=API_VERSION,
    description=("**Don't Just Predict. Explain.**\n\nEducational research prototype trained on the UCI Wisconsin "
                 "Diagnostic Breast Cancer dataset. **Not a medical device and not for clinical use.**"),
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_origin_regex=CORS_ORIGIN_REGEX,
                   allow_credentials=False,
                   allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["*"],
                   expose_headers=["Content-Disposition", "X-Sample-Id"])


def _clean(errors):
    out = []
    for e in errors:
        loc = [str(p) for p in e.get("loc", []) if p not in ("body",)]
        out.append({"field": ".".join(loc), "type": e.get("type"), "message": e.get("msg")})
    return out


@app.exception_handler(RequestValidationError)
async def request_validation_handler(_: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"error": "validation_error",
                                                  "message": "Invalid request body",
                                                  "details": _clean(exc.errors())})


@app.exception_handler(InputValidationError)
async def input_validation_handler(_: Request, exc: InputValidationError):
    return JSONResponse(status_code=422, content={"error": "validation_error", "message": str(exc),
                                                  "details": exc.errors})


@app.exception_handler(ArtifactsMissingError)
async def artifacts_handler(_: Request, exc: ArtifactsMissingError):
    return JSONResponse(status_code=503, content={"error": "models_unavailable", "message": str(exc),
                                                  "details": []})


@app.exception_handler(Exception)
async def unhandled_handler(_: Request, exc: Exception):
    log.exception("Unhandled error")
    return JSONResponse(status_code=500, content={"error": "internal_error",
                                                  "message": "An unexpected server error occurred.",
                                                  "details": []})


app.include_router(router)


@app.get("/", include_in_schema=False)
def root():
    return {"name": "CancerSense AI API", "docs": "/docs", "health": "/health"}
