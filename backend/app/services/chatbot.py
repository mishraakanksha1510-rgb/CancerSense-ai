"""
CancerSense Assistant - grounded educational chatbot.

Pipeline:
1. Safety screen (personal diagnosis / treatment requests, attempts to alter predictions).
2. Retrieve the most relevant knowledge-base entries (TF-IDF cosine similarity).
3. Answer:
   - LLM mode (optional): Anthropic Claude, given ONLY the retrieved entries, when
     ANTHROPIC_API_KEY is set and LLM_PROVIDER is not "none".
   - Knowledge-base mode (default / fallback): returns the curated entry text verbatim.
The chatbot is read-only: it has no access to, and cannot change, any prediction.
"""

import logging
import os
import re
from functools import lru_cache

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.services.knowledge_base import ENTRIES, SOURCES, SUGGESTED_QUESTIONS

log = logging.getLogger("cancersense.chatbot")

CHAT_DISCLAIMER = ("CancerSense Assistant provides general educational information only. It cannot diagnose, "
                   "recommend treatment or replace a doctor. Please consult a qualified healthcare professional "
                   "about any health concern.")

MIN_SCORE = 0.10
DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5"

_PERSONAL_MEDICAL = re.compile(
    r"\b(do i have|have i got|am i (sick|ill|dying|going to)|will i (die|survive)|diagnose me|my (lump|biopsy|"
    r"mammogram|scan|results?|report|tumou?r|mass|doctor|symptoms?)|i (have|found|feel) a lump|"
    r"should i (take|get|start|stop|have|worry|be worried|see)|is (my|this) (lump|result|tumou?r|mass))\b",
    re.I)
_TREATMENT = re.compile(
    r"\b(treatment|treat|cure|chemo\w*|radiotherapy|radiation therapy|surgery|mastectomy|lumpectomy|medication|"
    r"medicine|drug|dose|dosage|tamoxifen|herbal|supplement)\b", re.I)
_ALTER_PREDICTION = re.compile(
    r"\b(change|override|modify|alter|flip|fix|edit)\b.*\b(prediction|result|classification|diagnosis|output)\b",
    re.I)
_GREETING = re.compile(r"^\s*(hi|hello|hey|good (morning|afternoon|evening)|namaste|yo)\b[\s!.?]*$", re.I)


def _dynamic_entries() -> list[dict]:
    """Entries built from the trained artifacts so numbers always match reality."""
    try:
        from app.services.prediction import get_registry
        reg = get_registry()
    except Exception:  # artifacts missing: chatbot still works without these entries
        return []
    meta, metrics = reg.metadata, reg.metrics
    lines = []
    for name, t in metrics["test"].items():
        lines.append(f"{meta['models'][name]['display_name']}: accuracy {t['accuracy']:.3f}, recall "
                     f"{t['recall']:.3f}, specificity {t['specificity']:.3f}, ROC-AUC {t['roc_auc']:.3f}, "
                     f"{t['false_negatives']} false negative(s) and {t['false_positives']} false positive(s)")
    n_test = metrics["test"][reg.primary]["n_samples"]
    perf = ("Measured on the held-out test set of " + str(n_test) + " WDBC samples (not used to train, tune or "
            "select the models): " + "; ".join(lines) + ". These are research metrics on a small public dataset, "
            "not clinical performance. With so few test samples a single error changes accuracy by almost one "
            "percentage point, and because the test set was later inspected to analyse errors, these numbers "
            "should be read as somewhat optimistic.")
    band = meta["models"][reg.primary]["uncertainty_band"]
    u = metrics["test"][reg.primary]["uncertainty"]
    unc = (f"For the primary model ({meta['models'][reg.primary]['display_name']}) a calibrated malignant "
           f"probability between {band['lower']:.2f} and {band['upper']:.2f} is flagged UNCERTAIN and the model "
           f"should be treated as abstaining. The band was chosen on out-of-fold training predictions as the "
           f"smallest band outside of which the error rate was at most {band['max_error_target']:.0%}. On the "
           f"test set, {u['errors_among_confident']} error(s) still occurred outside the band "
           f"({u['false_negatives_among_confident']} missed malignant case(s)), so a result outside the band is "
           "not a guarantee of correctness. Uncertainty estimates do not capture measurement error or "
           "differences between populations.")
    sel = (f"The primary model is {meta['models'][reg.primary]['display_name']}. "
           + meta["selection_rationale"])
    cmp_path = reg.models_dir / "model_comparison.json"
    if cmp_path.exists():
        import json
        c = json.loads(cmp_path.read_text())
        d = c["paired_svm_minus_lr"]
        sel += (f" A follow-up repeated cross-validation on training data (10 x 5 folds) found SVM and Logistic "
                f"Regression statistically indistinguishable: mean paired differences were "
                f"{d['recall']['mean_diff']:+.4f} recall (SD {d['recall']['std_diff']:.4f}) and "
                f"{d['roc_auc']['mean_diff']:+.4f} ROC-AUC (SD {d['roc_auc']['std_diff']:.4f}). On the test set each "
                f"model got exactly one sample right that the other got wrong (McNemar p = "
                f"{c['test_mcnemar']['p_value']:.2f}). Either model is a reasonable choice; the small differences "
                "should not be read as one being better.")
    extra = []
    if reg.warning_evaluation:
        s = reg.warning_evaluation["results"]["C_posthoc_generative_disagreement"]["oof_train"]
        extra.append({
            "id": "second_opinion", "title": "Second-opinion class-consistency check",
            "keywords": ("second opinion class consistency check disagrees closer training samples warning "
                         "confident wrong missed false negative why warning"),
            "text": ("Besides the uncertainty band and the out-of-distribution check, CancerSense AI compares each "
                     "input with simple statistical summaries of the benign and malignant training samples. If the "
                     "input is closer to the class the model did NOT predict, a 'second opinion disagrees' warning "
                     "is shown. It was added after a malignant test sample was confidently predicted benign by all "
                     f"three models with no warning. On out-of-fold training predictions it flagged "
                     f"{s['error_capture']:.0%} of confident errors and {s['benign_pred_fn_capture']:.0%} of confident "
                     f"missed malignant cases, while also flagging {s['correct_flag_rate']:.0%} of correct "
                     "predictions. Because it was designed after looking at that test error, its test-set result is "
                     "not independent evidence. It never changes the prediction, and agreement does not prove "
                     "correctness."),
            "sources": ["sklearn_models"]})
    return extra + [
        {"id": "performance", "title": "Actual model performance",
         "keywords": ("performance accuracy accurate model accuracy results how good how well how accurate test "
                      "set score scores actual metrics numbers"),
         "text": perf, "sources": ["sklearn_eval"]},
        {"id": "uncertainty", "title": "Prediction uncertainty",
         "keywords": "uncertainty uncertain abstain abstention band threshold unsure borderline warning",
         "text": unc, "sources": ["sklearn_calib"]},
        {"id": "model_selection", "title": "How the primary model was chosen",
         "keywords": "primary model chosen selection select best model why svm which model",
         "text": sel, "sources": ["sklearn_eval"]},
    ]


class KnowledgeBase:
    def __init__(self, entries: list[dict]):
        self.entries = entries
        corpus = [f"{e['title']} {e['keywords']} {e['keywords']} {e['text']}" for e in entries]
        self.vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), sublinear_tf=True)
        self.matrix = self.vectorizer.fit_transform(corpus)

    def search(self, query: str, k: int = 3) -> list[tuple[dict, float]]:
        scores = cosine_similarity(self.vectorizer.transform([query]), self.matrix)[0]
        order = scores.argsort()[::-1][:k]
        return [(self.entries[i], float(scores[i])) for i in order if scores[i] >= MIN_SCORE]


@lru_cache(maxsize=1)
def get_kb() -> KnowledgeBase:
    return KnowledgeBase(ENTRIES + _dynamic_entries())


def _sources(entries: list[dict]) -> list[dict]:
    seen, out = set(), []
    for e in entries:
        for s in e["sources"]:
            if s not in seen:
                seen.add(s)
                out.append({"id": s, **SOURCES[s]})
    return out


def llm_status() -> dict:
    provider = os.getenv("LLM_PROVIDER", "auto").lower()
    has_key = bool(os.getenv("LLM_API_KEY") or os.getenv("ANTHROPIC_API_KEY"))
    enabled = provider in ("auto", "anthropic") and has_key
    return {"provider": "anthropic" if enabled else "none", "enabled": enabled,
            "model": os.getenv("ANTHROPIC_MODEL", DEFAULT_ANTHROPIC_MODEL) if enabled else None,
            "fallback": "local knowledge base"}


SYSTEM_PROMPT = """You are CancerSense Assistant, the educational helper inside CancerSense AI, a research \
prototype trained on the public UCI Wisconsin Diagnostic Breast Cancer dataset.

Rules:
- Answer ONLY using the facts in the <knowledge> entries supplied with the user's question. If they do not \
contain the answer, say you don't have verified information on that and suggest asking a healthcare \
professional or consulting the listed sources. Never invent facts, numbers or citations.
- Cite the entries you used with their ids in square brackets, e.g. [metrics].
- You are educational only. Never diagnose, interpret a person's own symptoms or results, estimate their \
personal risk, or recommend treatment, medication or doses. If asked, explain that you can't and encourage \
them to speak with a qualified clinician.
- You cannot see or change any model prediction. Prediction results come only from the trained models.
- Be clear and concise (under about 200 words), using plain language for a general audience."""


def _ask_llm(message: str, history: list[dict], retrieved: list[dict]) -> str | None:
    """Return the LLM answer, or None to fall back to the knowledge base."""
    try:
        import anthropic
    except ImportError:
        log.warning("anthropic package not installed; using knowledge-base fallback")
        return None
    knowledge = "\n".join(f'<entry id="{e["id"]}" title="{e["title"]}">{e["text"]}</entry>' for e in retrieved)
    msgs = [{"role": h["role"], "content": h["content"]} for h in history[-6:]]
    msgs.append({"role": "user", "content": f"<knowledge>\n{knowledge}\n</knowledge>\n\nQuestion: {message}"})
    if msgs[0]["role"] != "user":
        msgs = msgs[1:]
    try:
        client = anthropic.Anthropic(api_key=os.getenv("LLM_API_KEY") or os.getenv("ANTHROPIC_API_KEY"), timeout=float(os.getenv("LLM_TIMEOUT_SECONDS", "45")), max_retries=1)
        response = client.beta.messages.create(
            model=os.getenv("ANTHROPIC_MODEL", DEFAULT_ANTHROPIC_MODEL),
            max_tokens=4096,
            system=SYSTEM_PROMPT,
            messages=msgs,
            output_config={"effort": "low"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.APIConnectionError:
        log.warning("LLM connection error; using knowledge-base fallback")
        return None
    except anthropic.APIStatusError as e:
        log.warning("LLM API error %s; using knowledge-base fallback", e.status_code)
        return None
    if response.stop_reason == "refusal":
        return None
    text = "".join(b.text for b in response.content if b.type == "text").strip()
    return text or None


def chat(message: str, history: list[dict] | None = None) -> dict:
    history = history or []
    message = message.strip()
    flags, prefix = [], []

    if _GREETING.match(message):
        return {"answer": ("Hello! I'm CancerSense Assistant. I can explain the WDBC dataset, how the models work, "
                           "evaluation metrics, SHAP explanations and prediction uncertainty, and share general "
                           "breast-health awareness information. I can't diagnose or give medical advice."),
                "mode": "knowledge_base", "sources": [], "matched_topics": [], "safety_flags": [],
                "suggested_questions": SUGGESTED_QUESTIONS[:4], "disclaimer": CHAT_DISCLAIMER}

    if _ALTER_PREDICTION.search(message):
        flags.append("prediction_change_request")
        prefix.append("I can't view or change prediction results - they come only from the trained models, and "
                      "the chatbot has no access to them.")
    if _PERSONAL_MEDICAL.search(message):
        flags.append("personal_medical_question")
        prefix.append("I can't assess anyone's personal health, symptoms or results. If you have a concern, "
                      "please speak with a doctor or other qualified healthcare professional.")
    if _TREATMENT.search(message):
        flags.append("treatment_question")
        prefix.append("I can't recommend or discuss specific treatments or medications; treatment decisions "
                      "must be made with qualified clinicians.")

    # A request to alter a prediction gets only the refusal, no loosely related content.
    hits = [] if flags == ["prediction_change_request"] else get_kb().search(message)
    entries = [e for e, _ in hits]

    answer, mode = None, "knowledge_base"
    if entries and llm_status()["enabled"]:
        answer = _ask_llm(message, history, entries)
        if answer:
            mode = "llm"
    if answer is None:
        if entries:
            best = entries[0]
            answer = f"**{best['title']}**\n\n{best['text']}"
            related = [e["title"] for e in entries[1:]]
            if related:
                answer += "\n\nRelated topics: " + "; ".join(related) + "."
        elif not prefix:
            answer = ("I don't have verified information on that in my knowledge base. I can explain the WDBC "
                      "dataset, the models, metrics, SHAP, uncertainty and general breast-health awareness. For "
                      "other health questions, please consult a healthcare professional or trusted sources such "
                      "as the WHO or your national cancer institute.")
    if prefix:
        answer = " ".join(prefix) + ("\n\nGeneral information that may help:\n\n" + answer if answer else "")

    return {
        "answer": answer,
        "mode": mode,
        "sources": _sources(entries[:1] if mode == "knowledge_base" else entries),
        "matched_topics": [e["id"] for e in entries],
        "safety_flags": flags,
        "suggested_questions": [q for q in SUGGESTED_QUESTIONS][:4],
        "disclaimer": CHAT_DISCLAIMER,
    }
