"""Pydantic request/response models (also drive the Swagger docs at /docs)."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, create_model

from app.config import FEATURE_NAMES

ModelName = Literal["logistic_regression", "random_forest", "svm"]

# A real malignant sample from the WDBC dataset (first row, ID 842302) - used only as a Swagger example.
EXAMPLE_FEATURES = dict(zip(FEATURE_NAMES, [
    17.99, 10.38, 122.8, 1001.0, 0.1184, 0.2776, 0.3001, 0.1471, 0.2419, 0.07871,
    1.095, 0.9053, 8.589, 153.4, 0.006399, 0.04904, 0.05373, 0.01587, 0.03003, 0.006193,
    25.38, 17.33, 184.6, 2019.0, 0.1622, 0.6656, 0.7119, 0.2654, 0.4601, 0.1189,
]))


def _feature_field(name: str):
    base, stat = name.rsplit("_", 1)
    desc = f"{base.replace('_', ' ')} ({ {'mean': 'mean', 'se': 'standard error', 'worst': 'worst'}[stat] })"
    return (float, Field(..., ge=0, allow_inf_nan=False, strict=True, description=desc,
                         examples=[EXAMPLE_FEATURES[name]]))


# Exactly the 30 WDBC features, in official order; unknown keys are rejected.
Features = create_model(
    "Features",
    __config__=ConfigDict(extra="forbid", json_schema_extra={"example": EXAMPLE_FEATURES}),
    **{f: _feature_field(f) for f in FEATURE_NAMES},
)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", protected_namespaces=())


class PredictRequest(_Strict):
    features: Features  # type: ignore[valid-type]
    model: ModelName | None = Field(None, description="Model to use; defaults to the primary model.")


class CompareRequest(_Strict):
    features: Features  # type: ignore[valid-type]


class ExplainRequest(PredictRequest):
    top_k: int = Field(10, ge=1, le=30, description="Number of top contributions to return.")


class ReportRequest(PredictRequest):
    sample_id: str | None = Field(
        None, pattern=r"^[A-Za-z0-9_-]{1,40}$",
        description="Optional NON-identifying analysis label (letters, digits, - and _). "
                    "Do not enter patient names or medical record numbers. Auto-generated if omitted.")


class ChatTurn(_Strict):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class ChatRequest(_Strict):
    message: str = Field(..., min_length=1, max_length=2000, examples=["What does a SHAP value mean?"])
    history: list[ChatTurn] = Field(default_factory=list, max_length=20,
                                    description="Previous turns (optional; the server is stateless).")


class ContextModelProb(_Strict):
    model: str = Field(..., max_length=60)
    label: str = Field(..., max_length=60, description='e.g. "97% benign-like"')
    probability_malignant: float | None = Field(None, ge=0, le=1)


class ContextCheck(_Strict):
    id: str = Field(..., max_length=20)
    title: str = Field(..., max_length=80)
    message: str = Field(..., max_length=300)


class ContextShap(_Strict):
    feature: str = Field(..., max_length=80)
    shap_value: float
    direction: Literal["malignant", "benign"]


class ResultContext(_Strict):
    """The user's current result, sent by the browser from its session (never stored on the server)."""
    primary_model: str | None = Field(None, max_length=60)
    reliability: str | None = Field(None, max_length=40)
    model_probabilities: list[ContextModelProb] = Field(default_factory=list, max_length=3)
    checks_fired: list[ContextCheck] = Field(default_factory=list, max_length=6)
    top_shap: list[ContextShap] = Field(default_factory=list, max_length=5)
    test_sample_label: str | None = Field(None, max_length=20)


class AssistantRequest(ChatRequest):
    context: ResultContext | None = None


# ----------------------------------------------------------------------------- responses
class _Out(BaseModel):
    model_config = ConfigDict(protected_namespaces=())


class Probability(_Out):
    malignant: float
    benign: float
    calibrated: bool
    calibration_method: str
    interpretation: str


class Uncertainty(_Out):
    is_uncertain: bool
    status: Literal["uncertain_abstain", "outside_uncertainty_band"]
    band: dict[str, float]
    distance_from_threshold: float
    message: str
    how_band_was_chosen: str
    limitations: list[str]


class OODFeature(_Out):
    feature: str
    value: float
    train_min: float
    train_max: float
    z_score: float


class OODResult(_Out):
    is_out_of_distribution: bool
    features_outside_training_range: list[OODFeature]
    rare_features: list[OODFeature]
    mahalanobis_distance: float
    mahalanobis_threshold: float
    unusual_feature_combination: bool
    message: str
    limitations: str


class ClassConsistency(_Out):
    available: bool
    agrees_with_prediction: bool | None
    distance_to_benign: float | None
    distance_to_malignant: float | None
    closer_class: Literal["Benign", "Malignant"] | None
    message: str
    evidence: str | None
    limitations: str


class Reliability(_Out):
    level: Literal["unreliable", "caution", "no_flags"]
    show_probability: bool
    reasons: list[str]
    summary: str


class PredictResponse(_Out):
    model: str
    model_display_name: str
    is_primary_model: bool
    predicted_label: int
    predicted_class: Literal["Benign", "Malignant"]
    probability: Probability
    decision_threshold: float
    uncertainty: Uncertainty
    out_of_distribution: OODResult
    class_consistency: ClassConsistency
    reliability: Reliability
    warnings: list[str]
    disclaimer: str


class ModelVote(_Out):
    model: str
    model_display_name: str
    predicted_label: int
    predicted_class: Literal["Benign", "Malignant"]
    probability_malignant: float
    probability_benign: float
    is_uncertain: bool
    is_primary_model: bool
    uncertainty_band: dict[str, float]


class Agreement(_Out):
    all_agree: bool
    status: Literal["all_agree", "disagree"]
    consensus_class: str | None
    probability_malignant_range: dict[str, float]
    note: str


class CompareResponse(_Out):
    models: list[ModelVote]
    agreement: Agreement
    primary_model: str
    out_of_distribution: OODResult
    class_consistency: ClassConsistency
    reliability: Reliability
    warnings: list[str]
    disclaimer: str


class Contribution(_Out):
    feature: str
    display_name: str
    value: float
    shap_value: float
    abs_shap_value: float
    direction: Literal["toward_malignant", "toward_benign", "neutral"]


class ExplainResponse(_Out):
    model: str
    model_display_name: str
    explainer: str
    output_space: str
    base_value: float
    model_output: float
    additivity_check: dict[str, Any]
    prediction: dict[str, Any]
    top_contributions: list[Contribution]
    other_features_sum: float
    all_contributions: list[Contribution]
    chart: dict[str, Any]
    interpretation_notes: list[str]
    disclaimer: str


class Source(_Out):
    id: str
    title: str
    url: str


class ChatResponse(_Out):
    answer: str
    mode: Literal["knowledge_base", "llm"]
    sources: list[Source]
    matched_topics: list[str]
    safety_flags: list[str]
    suggested_questions: list[str]
    disclaimer: str


class ErrorResponse(_Out):
    error: str
    message: str
    details: list[dict[str, Any]] = []
