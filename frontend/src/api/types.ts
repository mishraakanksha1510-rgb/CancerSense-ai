// Types mirror the FastAPI backend (backend/app/schemas.py, backend/docs/openapi.json).

export type ModelName = "logistic_regression" | "random_forest" | "svm";
export type ClassName = "Benign" | "Malignant";
export type Features = Record<string, number>;

export interface Health {
  status: "ok" | "degraded";
  models_ready: boolean;
  api_version: string;
  chatbot: { provider: string; enabled: boolean; model: string | null; fallback: string };
  assistant?: AssistantStatus;
  primary_model?: ModelName;
  models_loaded?: ModelName[];
  model_version?: string;
  error?: string;
}

export interface TestSample { dataset_row: number; label: "benign" | "malignant"; features: Features }
export interface TestSamples { count: number; note: string; samples: TestSample[] }

export interface AssistantStatus { mode: "llm" | "knowledge_base"; enabled: boolean; provider: string; model: string | null; rate_limit_per_minute: number }

export interface ResultContext {
  primary_model: string | null;
  reliability: string | null;
  model_probabilities: { model: string; label: string; probability_malignant: number | null }[];
  checks_fired: { id: string; title: string; message: string }[];
  top_shap: { feature: string; shap_value: number; direction: "malignant" | "benign" }[];
  test_sample_label: string | null;
}

export interface AssistantMeta {
  mode: "llm" | "knowledge_base";
  sources: { id: string; title: string; url: string }[];
  safety_flags: string[];
  disclaimer: string;
  suggested_questions: string[];
  used_result_context: boolean;
}

/** Only ever filled from a real image model's response (none exists today). */
export interface ImagePrediction {
  label: string;
  probability: number;
  gradcam_png_base64: string;
  warnings: string[];
}

export interface ImageResearchStatus {
  model_available: boolean;
  image_model_enabled?: boolean;
  not_available_message?: string;
  reason: string;
  requirements_before_a_model: string[];
  candidate_public_datasets_to_evaluate: { name: string; note: string }[];
  accepted_formats: string[];
  max_upload_mb: number;
  stores_images: false;
}

export interface ImagePreprocessResult {
  status: string;
  model_available: boolean;
  prediction: null;
  message: string;
  original: { format: string; width: number; height: number; mode: string; size_bytes: number };
  checks?: { signature_verified: boolean; decoded_in_full: boolean; width: number; height: number; under_size_limit: boolean; max_upload_mb: number; stored: boolean };
  preprocessing: { steps: string[]; output_shape: number[]; intensity: { mean: number; std: number; min: number; max: number } };
  preview_png_base64: string;
  metadata_removed: boolean;
  stored: false;
  disclaimer: string;
}

export interface EducationContent {
  language: "en" | "hi";
  translation_status: "reviewed" | "draft_pending_native_review";
  title: string;
  intro: string;
  advice_title: string;
  advice: string;
  same_advice_note: string;
  urgent_title: string;
  urgent: string;
  screening_title: string;
  screening: string;
  disclaimer: string;
  review_note: string | null;
  changes: { id: string; title: string; text: string }[];
  sources: { id: string; title: string; url: string }[];
  provides_diagnosis: false;
  provides_risk_score: false;
}

export interface Band { lower: number; upper: number }

export interface ModelInfo {
  project: string;
  model_version?: string;
  dataset: {
    name: string; file: string; sha256: string; n_train: number; n_test: number; test_size: number;
    train_class_counts: { benign: number; malignant: number };
    test_class_counts: { benign: number; malignant: number };
  };
  positive_class: string;
  class_labels: Record<string, string>;
  primary_model: ModelName;
  selection_rationale: string;
  trained_at: string;
  random_state: number;
  cv_folds: number;
  models: Record<ModelName, {
    display_name: string;
    best_params: Record<string, string | number | null>;
    calibration: string;
    decision_threshold: number;
    uncertainty_band: Band & { half_width: number; validation_error_outside_band: number; validation_coverage: number; max_error_target: number; source: string };
  }>;
  features: { name: string; display_name: string; order: number; train_range: { min: number; max: number; mean: number; p01: number; p99: number } }[];
  validation_rules?: string[];
  versions: Record<string, string>;
  disclaimer: string;
}

export interface MeanStd { mean: number; std: number }

export interface TestMetrics {
  n_samples: number;
  accuracy: number; precision: number; recall: number; specificity: number; f1: number; roc_auc: number;
  confusion_matrix: { labels: string[]; matrix: number[][]; tn: number; fp: number; fn: number; tp: number };
  false_negatives: number;
  false_positives: number;
  roc_curve: { fpr: number[]; tpr: number[]; thresholds: number[] };
  uncertainty: {
    n_flagged_uncertain: number; coverage_confident: number; errors_among_confident: number;
    errors_among_uncertain: number; false_negatives_among_confident: number;
  };
}

export interface ModelComparisonStudy {
  protocol: string;
  design?: { repeats: number; folds: number; n_train_samples: number };
  cv: Record<ModelName, Record<string, MeanStd> & {
    ece_per_repeat: MeanStd;
    oof_false_negatives_per_repeat: { mean: number; min: number; max: number };
  }>;
  paired_svm_minus_lr: Record<string, { mean_diff: number; std_diff: number; svm_better_folds: number; lr_better_folds: number; ties: number }>;
  test_mcnemar: { lr_right_svm_wrong: number; svm_right_lr_wrong: number; p_value: number };
}

export interface WarningStudyStats {
  confident_errors: number; errors_flagged: number; error_capture: number | null;
  correct_flag_rate: number | null; error_rate_flagged: number; error_rate_unflagged: number;
  ratio: number | null; benign_pred_fn_capture?: number; passes?: boolean;
}

export interface ModelPerformance {
  primary_model: ModelName;
  cross_validation_train: Record<ModelName, Record<string, MeanStd>>;
  test: Record<ModelName, TestMetrics>;
  notes: string[];
  model_comparison: ModelComparisonStudy | null;
  second_opinion_evaluation: {
    criteria: Record<string, number>;
    results: Record<string, { oof_train: WarningStudyStats; test: WarningStudyStats }>;
    chosen: string | null;
  } | null;
  test_set_usage?: string[];
  disclaimer: string;
}

export interface GlobalImportance {
  model: ModelName;
  model_display_name: string;
  explainer: string;
  output_space: string;
  n_samples: number;
  method: string;
  features: { feature: string; display_name: string; mean_abs_shap: number; mean_shap: number }[];
  notes: string[];
}

export interface OODFeature { feature: string; value: number; train_min: number; train_max: number; z_score: number }

export interface OODResult {
  is_out_of_distribution: boolean;
  features_outside_training_range: OODFeature[];
  rare_features: OODFeature[];
  mahalanobis_distance: number;
  mahalanobis_threshold: number;
  unusual_feature_combination: boolean;
  message: string;
  limitations: string;
}

export interface ClassConsistency {
  available: boolean;
  agrees_with_prediction: boolean | null;
  distance_to_benign: number | null;
  distance_to_malignant: number | null;
  closer_class: ClassName | null;
  message: string;
  evidence: string | null;
  limitations: string;
}

export type ReliabilityLevel = "unreliable" | "caution" | "no_flags";

/** Overall status computed by the backend; shared by the UI and the PDF report. */
export interface Reliability {
  level: ReliabilityLevel;
  show_probability: boolean;
  reasons: string[];
  summary: string;
}

export interface PredictResponse {
  model: ModelName;
  model_display_name: string;
  is_primary_model: boolean;
  predicted_label: 0 | 1;
  predicted_class: ClassName;
  probability: { malignant: number; benign: number; calibrated: boolean; calibration_method: string; interpretation: string };
  decision_threshold: number;
  uncertainty: {
    is_uncertain: boolean;
    status: "uncertain_abstain" | "outside_uncertainty_band";
    band: Band;
    distance_from_threshold: number;
    message: string;
    how_band_was_chosen: string;
    limitations: string[];
  };
  out_of_distribution: OODResult;
  class_consistency: ClassConsistency;
  reliability: Reliability;
  warnings: string[];
  disclaimer: string;
}

export interface ModelVote {
  model: ModelName;
  model_display_name: string;
  predicted_label: 0 | 1;
  predicted_class: ClassName;
  probability_malignant: number;
  probability_benign: number;
  is_uncertain: boolean;
  is_primary_model: boolean;
  uncertainty_band: Band;
}

export interface CompareResponse {
  models: ModelVote[];
  agreement: {
    all_agree: boolean;
    status: "all_agree" | "disagree";
    consensus_class: ClassName | null;
    probability_malignant_range: { min: number; max: number };
    note: string;
  };
  primary_model: ModelName;
  out_of_distribution: OODResult;
  class_consistency: ClassConsistency;
  reliability: Reliability;
  warnings: string[];
  disclaimer: string;
}

export interface Contribution {
  feature: string;
  display_name: string;
  value: number;
  shap_value: number;
  abs_shap_value: number;
  direction: "toward_malignant" | "toward_benign" | "neutral";
}

export interface ExplainResponse {
  model: ModelName;
  model_display_name: string;
  explainer: string;
  output_space: string;
  base_value: number;
  model_output: number;
  additivity_check: { base_plus_sum: number; model_output: number; abs_error: number; exact: boolean };
  prediction: { predicted_class: ClassName; probability_malignant: number };
  top_contributions: Contribution[];
  other_features_sum: number;
  all_contributions: Contribution[];
  chart: { labels: string[]; features: string[]; values: number[]; colors: ("malignant" | "benign")[] };
  interpretation_notes: string[];
  disclaimer: string;
}

export interface ChatTurn { role: "user" | "assistant"; content: string }

export interface ChatResponse {
  answer: string;
  mode: "knowledge_base" | "llm";
  sources: { id: string; title: string; url: string }[];
  matched_topics: string[];
  safety_flags: string[];
  suggested_questions: string[];
  disclaimer: string;
}

export interface ApiErrorDetail { field: string; type: string; message: string }
