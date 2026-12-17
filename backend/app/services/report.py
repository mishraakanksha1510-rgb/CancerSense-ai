"""PDF research report for a single analysed sample (no personal data is collected or printed)."""

import io
import uuid
from datetime import datetime, timezone

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.pagesizes import A4  # noqa: E402
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet  # noqa: E402
from reportlab.lib.units import cm  # noqa: E402
from reportlab.platypus import (  # noqa: E402
    Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)

from app.config import BASE_FEATURES, TEST_SET_USAGE  # noqa: E402
from app.services.explainability import explain  # noqa: E402
from app.services.prediction import DISCLAIMER, compare_models, get_registry, predict  # noqa: E402

RED, BLUE = "#c0392b", "#2471a3"
SEVERITY = {"no_flags": 0, "caution": 1, "unreliable": 2}

LIMITATIONS = [
    "Trained on the public UCI WDBC dataset: 569 historical samples from a single institution.",
    "Test metrics come from only 114 held-out samples and carry substantial sampling uncertainty.",
    "Not prospectively or clinically validated; not a medical device.",
    "Inputs are pre-computed nuclear features from FNA images, not raw images or clinical history.",
    "Calibrated probabilities and the uncertainty band may not transfer to other populations or equipment.",
    "The model can be wrong with apparently high probability; agreement between models is not proof.",
    "SHAP values describe how the model uses inputs, not biological causes; correlated features share credit.",
    "The out-of-distribution check cannot detect every unusual or erroneous input.",
    "The second-opinion class check also flags about 1 in 10 correct predictions (8% on out-of-fold training "
    "data, 10% on the test set) and was designed after inspecting a test-set error, so its test-set behaviour is "
    "not independent evidence.",
]


def _prob(p: float) -> str:
    """Never print 1.000 / 0.000, which would read as certainty."""
    return ">0.999" if p > 0.999 else "<0.001" if p < 0.001 else f"{p:.3f}"


def _p(text, style):
    return Paragraph(str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"), style)


def _shap_chart(contribs: list[dict]) -> io.BytesIO:
    items = list(reversed(contribs))
    fig, ax = plt.subplots(figsize=(7, 0.38 * len(items) + 0.9), dpi=150)
    ax.barh([c["display_name"] for c in items], [c["shap_value"] for c in items],
            color=[RED if c["shap_value"] > 0 else BLUE for c in items])
    ax.axvline(0, color="#555", lw=0.8)
    ax.set_xlabel("SHAP value  (→ toward Malignant   |   ← toward Benign)", fontsize=8)
    ax.tick_params(labelsize=7.5)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    buf.seek(0)
    return buf


def _table(rows, widths, header=True):
    t = Table(rows, colWidths=widths)
    style = [("FONTSIZE", (0, 0), (-1, -1), 8.5), ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#bbbbbb")),
             ("VALIGN", (0, 0), (-1, -1), "TOP"), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    if header:
        style += [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef1f5")),
                  ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold")]
    t.setStyle(TableStyle(style))
    return t


def build_report(features: dict, model_name: str | None = None, sample_id: str | None = None) -> tuple[bytes, str]:
    reg = get_registry()
    pred = predict(features, model_name)
    comp = compare_models(features)
    exp = explain(features, pred["model"], top_k=10)
    sample_id = sample_id or f"CS-{uuid.uuid4().hex[:10].upper()}"
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    ss = getSampleStyleSheet()
    body = ParagraphStyle("b", parent=ss["BodyText"], fontSize=9, leading=12)
    small = ParagraphStyle("s", parent=body, fontSize=7.5, leading=10, textColor=colors.HexColor("#444444"))
    h1, h2 = ss["Title"], ParagraphStyle("h2", parent=ss["Heading2"], fontSize=12, spaceBefore=8, spaceAfter=4)
    warn = ParagraphStyle("w", parent=body, textColor=colors.HexColor("#9a3412"))
    banner = ParagraphStyle("banner", parent=body, backColor=colors.HexColor("#fff4e5"), borderPadding=6,
                            borderColor=colors.HexColor("#f0a040"), borderWidth=0.8, spaceAfter=8)

    # Same overall status as the web UI: the more severe of the /predict and /compare-models summaries.
    rel = max((pred["reliability"], comp["reliability"]), key=lambda r: SEVERITY[r["level"]])
    show_p = pred["reliability"]["show_probability"]
    withheld = "Withheld - input is out of distribution (not reliable)"
    if rel["level"] == "unreliable":
        headline = "No reliable classification (input out of distribution)"
    elif pred["uncertainty"]["is_uncertain"]:
        headline = f"Uncertain - model abstains (leaning {pred['predicted_class']}-like)"
    else:
        headline = f"{pred['predicted_class']}-like pattern"
    status_text = {"unreliable": "NOT RELIABLE", "caution": "NEEDS CAUTION", "no_flags": "No warnings raised"}

    el = [
        _p("CancerSense AI - Research Analysis Report", h1),
        _p("EDUCATIONAL RESEARCH PROTOTYPE - NOT A DIAGNOSIS. " + DISCLAIMER, banner),
        _table([["Sample analysis ID", sample_id], ["Generated", now],
                ["Model", f"{pred['model_display_name']}{' (primary)' if pred['is_primary_model'] else ''}"],
                ["Model version", f"{reg.model_version} (trained {reg.metadata['trained_at']})"],
                ["Dataset", "UCI Wisconsin Diagnostic Breast Cancer (WDBC)"]], [5 * cm, 11.5 * cm], header=False),
        _p("1. Research classification", h2),
        _p(f"Overall reliability: {status_text[rel['level']]}. {rel['summary']}", warn if rel["level"] != "no_flags" else body),
        _table([["Research classification", headline],
                ["Calibrated probability (malignant)", _prob(pred['probability']['malignant']) if show_p else withheld],
                ["Calibrated probability (benign)", _prob(pred['probability']['benign']) if show_p else withheld],
                ["Decision threshold", f"{pred['decision_threshold']:.2f}"],
                ["Uncertainty status", "UNCERTAIN - model abstains" if pred["uncertainty"]["is_uncertain"]
                 else "Outside uncertainty band (not a guarantee of correctness)"],
                ["Uncertainty band", f"{pred['uncertainty']['band']['lower']:.2f} - "
                                     f"{pred['uncertainty']['band']['upper']:.2f}"],
                ["Out-of-distribution", "YES - unusual input" if pred["out_of_distribution"]["is_out_of_distribution"]
                 else "No"],
                ["Second-opinion class check", "n/a" if not pred["class_consistency"]["available"] else
                 ("Agrees (not a confirmation)" if pred["class_consistency"]["agrees_with_prediction"]
                  else f"DISAGREES - closer to {pred['class_consistency']['closer_class']} training samples")]],
               [7 * cm, 9.5 * cm], header=False),
        Spacer(1, 4), _p(pred["probability"]["interpretation"], small),
    ]
    all_warnings = list(dict.fromkeys(pred["warnings"] + comp["warnings"]))
    if all_warnings:
        el.append(_p("Warnings", h2))
        el += [_p("• " + w, warn) for w in all_warnings]
    el += [_p("Uncertainty notes", h2)] + [_p("• " + s, small) for s in
                                            [pred["uncertainty"]["how_band_was_chosen"]]
                                            + pred["uncertainty"]["limitations"]]

    el.append(_p("2. Multi-model comparison", h2))
    rows = [["Model", "Class", "P(malignant)", "Uncertain"]]
    rows += [[m["model_display_name"] + (" *" if m["is_primary_model"] else ""), m["predicted_class"],
              _prob(m["probability_malignant"]) if show_p else "withheld", "yes" if m["is_uncertain"] else "no"]
             for m in comp["models"]]
    el += [_table(rows, [7.5 * cm, 3 * cm, 3 * cm, 3 * cm]), Spacer(1, 3),
           _p(f"Agreement: {comp['agreement']['status'].replace('_', ' ')}. {comp['agreement']['note']} "
              "(* = primary model)", small)]

    el.append(_p("3. SHAP feature contributions", h2))
    el.append(_p(f"Explainer: {exp['explainer']}. Output explained: {exp['output_space']}. Base value "
                 f"{exp['base_value']:.4f} + sum of contributions = model output {exp['model_output']:.4f}.", small))
    el.append(Image(_shap_chart(exp["top_contributions"]), width=16 * cm,
                    height=16 * cm * (0.38 * len(exp["top_contributions"]) + 0.9) / 7))
    rows = [["Feature", "Value", "SHAP", "Pushes toward"]]
    rows += [[c["display_name"], f"{c['value']:.5g}", f"{c['shap_value']:+.4f}",
              c["direction"].replace("toward_", "").capitalize()] for c in exp["top_contributions"]]
    el.append(_table(rows, [7 * cm, 3 * cm, 3 * cm, 3.5 * cm]))
    el += [_p("• " + n, small) for n in exp["interpretation_notes"]]

    el.append(_p("Input summary (the 30 submitted values)", h2))
    rows = [["Measurement", "Mean", "Standard error", "Worst"]]
    for b in BASE_FEATURES:
        rows.append([b.replace("_", " ").capitalize()] + [f"{features[f'{b}_{s}']:.6g}" for s in ("mean", "se", "worst")])
    el.append(_table(rows, [5.5 * cm, 3.6 * cm, 3.6 * cm, 3.6 * cm]))

    el.append(_p("4. Model information (held-out test set, 114 samples)", h2))
    t = reg.metrics["test"][pred["model"]]
    el.append(_table([["Accuracy", "Precision", "Recall", "Specificity", "F1", "ROC-AUC", "FN", "FP"],
                      [f"{t['accuracy']:.3f}", f"{t['precision']:.3f}", f"{t['recall']:.3f}",
                       f"{t['specificity']:.3f}", f"{t['f1']:.3f}", f"{t['roc_auc']:.3f}",
                       str(t["false_negatives"]), str(t["false_positives"])]], [2.06 * cm] * 8))
    m = reg.metadata
    el.append(_p(f"Trained {m['trained_at']} on {m['dataset']['n_train']} samples; calibration: "
                 f"{m['models'][pred['model']]['calibration']}. {m['selection_rationale']}", small))
    if reg.model_comparison:
        d = reg.model_comparison["paired_svm_minus_lr"]
        el.append(_p(f"Repeated cross-validation on training data (10 x 5 folds) found SVM and Logistic Regression "
                     f"statistically indistinguishable (mean paired difference in recall {d['recall']['mean_diff']:+.4f}, "
                     f"SD {d['recall']['std_diff']:.4f}; ROC-AUC {d['roc_auc']['mean_diff']:+.4f}, SD "
                     f"{d['roc_auc']['std_diff']:.4f}). The choice between them is not a meaningful performance "
                     "difference.", small))

    el.append(_p("5. Research limitations", h2))
    el += [_p("• " + s, body) for s in LIMITATIONS]
    el.append(_p("How the held-out test set has been used", h2))
    el += [_p("• " + s, small) for s in TEST_SET_USAGE]
    el.append(_p("6. Disclaimer", h2))
    el.append(_p(DISCLAIMER + " This report contains no personal information; the analysis ID is a random "
                 "or user-supplied non-identifying label.", body))

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.6 * cm, title=f"CancerSense AI report {sample_id}",
                            author="CancerSense AI (research prototype)")

    def footer(canvas, d):
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(colors.HexColor("#666666"))
        canvas.drawString(2 * cm, 1 * cm, f"CancerSense AI | {sample_id} | Educational research prototype - "
                                          "not for clinical use")
        canvas.drawRightString(A4[0] - 2 * cm, 1 * cm, f"Page {d.page}")

    doc.build(el, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue(), sample_id
