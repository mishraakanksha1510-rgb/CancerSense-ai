import { CheckCircle2, XCircle } from "lucide-react";
import { Card, Disclaimer, PageHeader } from "../components/ui";
import { EnglishOnlyNote } from "../i18n";

const DOES = [
  "Classifies 30 pre-computed WDBC nuclear measurements as a Benign-like or Malignant-like research pattern.",
  "Reports a calibrated probability, an uncertainty band where it abstains, and every reliability warning.",
  "Withholds the probability for out-of-distribution inputs and rejects definitionally impossible inputs.",
  "Explains each prediction with SHAP values for all 30 features, for the exact model that made it.",
  "Offers general educational information on breast changes and on how the models work.",
];
const DOES_NOT = [
  "Diagnose cancer, assess an individual's health, or replace a doctor, biopsy or clinically validated test.",
  "Analyse medical images: the image research page validates and preprocesses files only, with no model and no prediction.",
  "Score symptoms or calculate a personal risk.",
  "Combine numerical, image or symptom information into an overall result.",
  "Store your inputs or images on the server.",
];
const LIMITATIONS = [
  "Trained on 569 historical samples from one institution; may not generalise to other populations, hospitals or equipment.",
  "Test metrics come from 114 samples (one error ≈ 0.9 percentage points of accuracy). The test set was later inspected to analyse errors, so the metrics are somewhat optimistic and the second-opinion check's test results are not independent evidence.",
  "The models can be wrong with high probability, even when all three agree; a documented example is in the project README.",
  "SVM and Logistic Regression are statistically tied; differences between them are noise.",
  "Calibrated probabilities describe model behaviour on WDBC, not an individual's medical risk.",
  "The out-of-distribution check and input validation cannot catch every unusual or mistyped value.",
  "SHAP explains how a model uses its inputs, not biological causes; correlated features share credit; SVM values are estimates.",
  "Without an LLM API key the assistant is a knowledge-base Help Assistant, not a language model. Hindi text is an unreviewed draft.",
];

export default function ResponsibleAI() {
  return (
    <div className="space-y-6">
      <PageHeader title="Responsible AI and limitations" subtitle="What CancerSense AI does, what it deliberately does not do, and where it can fail." />
      <EnglishOnlyNote />
      <Disclaimer />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="What it does">
          <ul className="space-y-2">{DOES.map((d) => <li key={d} className="flex gap-2 text-sm text-ink-muted"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-status-ok" aria-hidden />{d}</li>)}</ul>
        </Card>
        <Card title="What it does not do">
          <ul className="space-y-2">{DOES_NOT.map((d) => <li key={d} className="flex gap-2 text-sm text-ink-muted"><XCircle className="mt-0.5 h-4 w-4 shrink-0 text-status-danger" aria-hidden />{d}</li>)}</ul>
        </Card>
      </div>
      <Card title="Known limitations">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-muted">{LIMITATIONS.map((l) => <li key={l}>{l}</li>)}</ul>
      </Card>
      <Card title="Three separate modules">
        <div className="grid gap-3 md:grid-cols-3 text-sm text-ink-muted">
          <p className="rounded-xl border border-card-line bg-canvas/40 p-4"><span className="block font-medium text-ink">Numerical WDBC research model</span>Prediction, explanations, model comparison and reports for the 30 WDBC features.</p>
          <p className="rounded-xl border border-card-line bg-canvas/40 p-4"><span className="block font-medium text-ink">Experimental image research</span>File validation and preprocessing preview only. No trained model, no prediction.</p>
          <p className="rounded-xl border border-card-line bg-canvas/40 p-4"><span className="block font-medium text-ink">Education</span>General information on breast changes and on the project. No diagnosis, no scores.</p>
        </div>
      </Card>
    </div>
  );
}
