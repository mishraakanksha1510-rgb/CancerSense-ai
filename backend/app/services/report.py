"""
PDF prediction report (A4). Page 1 follows the product design: header, 1. Input, 2. Model results, the warning
box (same wording as the result screen), 3. Reliability checks, 4. What to do next, footer.
Page 2 holds all 30 inputs and the SHAP contributions. Nothing is stored on the server.
"""

import io
import random
from datetime import datetime, timezone
from pathlib import Path

import matplotlib
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)

from app.config import CLASS_NAMES, FEATURE_NAMES, MODEL_DISPLAY_NAMES
from app.services.explainability import explain
from app.services.prediction import compare_models, feature_display_name, get_registry, predict

# DejaVu (bundled with matplotlib) has the ✓ and ⚠ glyphs; Helvetica does not.
_FONT_DIR = Path(matplotlib.get_data_path()) / "fonts" / "ttf"
pdfmetrics.registerFont(TTFont("DejaVu", str(_FONT_DIR / "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("DejaVu-Bold", str(_FONT_DIR / "DejaVuSans-Bold.ttf")))

GREEN, GREEN_DARK, GREEN_SOFT = colors.HexColor("#1C9770"), colors.HexColor("#136B4F"), colors.HexColor("#D4F6EC")
TEXT, MUTED, BORDER = colors.HexColor("#1F2937"), colors.HexColor("#6B7280"), colors.HexColor("#E2E8E5")
WARN, WARN_BG, WARN_TEXT = colors.HexColor("#F59E0B"), colors.HexColor("#FFF7E6"), colors.HexColor("#78350F")
FOOTER = "Research prototype trained on the public WDBC dataset. Not a medical device. Not a diagnosis."

SEVERITY = {"no_flags": 0, "caution": 1, "unreliable": 2}


def model_label(p_malignant: float) -> str:
    """'NN% malignant-like' / 'NN% benign-like' (never 100%). Same rule as the web UI (lib/reliability.ts)."""
    cls = "malignant-like" if p_malignant >= 0.5 else "benign-like"
    pct = (p_malignant if p_malignant >= 0.5 else 1 - p_malignant) * 100
    return f"{'>99' if pct >= 99.5 else round(pct)}% {cls}"


def check_cards(pred: dict, comp: dict) -> list[dict]:
    """The warning cards shown on the result screen. Keep in sync with frontend/src/lib/reliability.ts."""
    cards = []
    ood = pred["out_of_distribution"]
    if ood["is_out_of_distribution"]:
        cards.append({"title": "Unfamiliar input", "big": "This input is outside the data the models were trained on.",
                      "small": "The probability is withheld because it would not be reliable."})
    u = pred["uncertainty"]
    if u["is_uncertain"]:
        cards.append({"title": "Borderline result", "big": "The primary model is unsure.",
                      "small": f"Its probability is inside the uncertainty band ({u['band']['lower']:.2f}-{u['band']['upper']:.2f}), "
                               "where the model abstains."})
    if not comp["agreement"]["all_agree"]:
        votes = ", ".join(f"{m['model_display_name']}: {m['predicted_class'].lower()}-like" for m in comp["models"])
        cards.append({"title": "Models disagree", "big": "The three models do not agree.", "small": votes + "."})
    cc = pred["class_consistency"]
    if cc.get("available") and cc.get("agrees_with_prediction") is False:
        closer = (cc["closer_class"] or "").lower()
        cards.append({"title": "Second opinion disagrees", "big": "“Treat this result as unreliable.”",
                      "small": f"Its measurements look closer to {closer} samples than the models suggest."})
    if not ood["is_out_of_distribution"] and ood["rare_features"]:
        cards.append({"title": "Unusual values", "big": "Some values are at the edge of the training data.",
                      "small": ood["message"]})
    return cards


def _p(text, style):
    return Paragraph(str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"), style)


def _styles():
    base = dict(fontName="DejaVu", textColor=TEXT)
    return {
        "body": ParagraphStyle("body", fontSize=9.5, leading=13, **base),
        "small": ParagraphStyle("small", fontSize=8, leading=10.5, fontName="DejaVu", textColor=MUTED),
        "h2": ParagraphStyle("h2", fontSize=11.5, leading=15, spaceBefore=9, spaceAfter=4, fontName="DejaVu-Bold", textColor=TEXT),
        "brand": ParagraphStyle("brand", fontSize=17, leading=20, fontName="DejaVu-Bold", textColor=TEXT),
        "title": ParagraphStyle("title", fontSize=10.5, leading=13, fontName="DejaVu", textColor=MUTED),
        "right": ParagraphStyle("right", fontSize=8.5, leading=12, fontName="DejaVu", textColor=MUTED, alignment=2),
        "warn_t": ParagraphStyle("warn_t", fontSize=9.5, leading=12, fontName="DejaVu-Bold", textColor=WARN_TEXT),
        "warn_big": ParagraphStyle("warn_big", fontSize=12, leading=15, fontName="DejaVu-Bold", textColor=WARN_TEXT),
        "warn_s": ParagraphStyle("warn_s", fontSize=8.5, leading=11, fontName="DejaVu", textColor=WARN_TEXT),
    }


def _table(rows, widths, header=True, highlight_row=None):
    t = Table(rows, colWidths=widths)
    st = [("FONT", (0, 0), (-1, -1), "DejaVu", 9), ("TEXTCOLOR", (0, 0), (-1, -1), TEXT),
          ("LINEBELOW", (0, 0), (-1, -1), 0.5, BORDER), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
          ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
    if header:
        st += [("FONT", (0, 0), (-1, 0), "DejaVu-Bold", 8.5), ("TEXTCOLOR", (0, 0), (-1, 0), MUTED)]
    if highlight_row is not None:
        st += [("BACKGROUND", (0, highlight_row), (-1, highlight_row), GREEN_SOFT)]
    t.setStyle(TableStyle(st))
    return t


def _ribbon(canvas, x, y, s=1.0):
    """Awareness-ribbon logo drawn with vector paths (same shape as the web logo)."""
    canvas.saveState()
    canvas.setStrokeColor(GREEN)
    canvas.setLineWidth(4.2 * s)
    canvas.setLineJoin(1)
    p = canvas.beginPath()
    def pt(px, py):
        return x + px * 0.16 * s, y + (140 - py) * 0.16 * s
    p.moveTo(*pt(28, 134)); p.lineTo(*pt(63, 70))
    p.curveTo(*pt(80, 40), *pt(71, 10), *pt(50, 10))
    p.curveTo(*pt(29, 10), *pt(20, 40), *pt(37, 70))
    p.lineTo(*pt(72, 134))
    canvas.drawPath(p, stroke=1, fill=0)
    canvas.restoreState()


def build_report(features: dict, model_name: str | None = None, sample_id: str | None = None) -> tuple[bytes, str]:
    reg = get_registry()
    pred = predict(features, model_name)
    comp = compare_models(features)
    exp = explain(features, pred["model"], top_k=10)
    now = datetime.now(timezone.utc)
    sample_id = sample_id or f"CS-{now.year}-{random.SystemRandom().randint(0, 9999):04d}"
    S = _styles()
    rel = max((pred["reliability"], comp["reliability"]), key=lambda r: SEVERITY[r["level"]])
    show_p = pred["reliability"]["show_probability"]
    cards = check_cards(pred, comp)
    primary_name = MODEL_DISPLAY_NAMES[reg.primary].split(" (")[0].replace("Support Vector Machine", "SVM")

    def on_page(canvas, doc):
        w, h = A4
        canvas.saveState()
        _ribbon(canvas, 18 * mm, h - 27 * mm, 1.0)
        canvas.setFont("DejaVu-Bold", 17); canvas.setFillColor(TEXT)
        canvas.drawString(26 * mm, h - 17 * mm, "CancerSense")
        tw = canvas.stringWidth("CancerSense ", "DejaVu-Bold", 17)
        canvas.setFillColor(GREEN); canvas.drawString(26 * mm + tw, h - 17 * mm, "AI")
        canvas.setFont("DejaVu", 10.5); canvas.setFillColor(MUTED)
        canvas.drawString(26 * mm, h - 23 * mm, "Prediction Report")
        canvas.setFont("DejaVu", 8.5)
        for i, line in enumerate([f"Report ID: {sample_id}", now.strftime("%d %b %Y, %H:%M UTC"), f"Primary model: {primary_name}"]):
            canvas.drawRightString(w - 18 * mm, h - 14 * mm - i * 4.6 * mm, line)
        canvas.setStrokeColor(GREEN); canvas.setLineWidth(1.6)
        canvas.line(18 * mm, h - 30 * mm, w - 18 * mm, h - 30 * mm)
        canvas.setFont("DejaVu", 7.5); canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, 10 * mm, FOOTER)
        canvas.drawRightString(w - 18 * mm, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()

    el = []
    # 1. Input
    el.append(_p("1. Input", S["h2"]))
    rows = [["Measurement", "Value"]] + [[feature_display_name(f), f"{features[f]:.6g}"] for f in FEATURE_NAMES[:4]]
    el.append(_table(rows, [110 * mm, 64 * mm]))
    el.append(Spacer(1, 2))
    el.append(_p(f"…and {len(FEATURE_NAMES) - 4} more measurements · {len(FEATURE_NAMES)} of {len(FEATURE_NAMES)} valid (all values on page 2)", S["small"]))

    # 2. Model results
    el.append(_p("2. Model results", S["h2"]))
    rows = [["Model", "Result"]]
    hi = None
    for i, m in enumerate(comp["models"], start=1):
        name = m["model_display_name"] + ("  (primary)" if m["is_primary_model"] else "")
        rows.append([name, model_label(m["probability_malignant"]) if show_p else "withheld (unfamiliar input)"])
        if m["is_primary_model"]:
            hi = i
    el.append(_table(rows, [110 * mm, 64 * mm], highlight_row=hi))

    # Warning box: same cards as the result screen
    if cards:
        inner = [_p("⚠ Needs caution", S["warn_t"]), Spacer(1, 3)]
        for c in cards:
            inner += [_p(c["title"], S["warn_t"]), _p(c["big"], S["warn_big"]), _p(c["small"], S["warn_s"]), Spacer(1, 4)]
        box = Table([[inner]], colWidths=[174 * mm])
        box.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 2, WARN), ("BACKGROUND", (0, 0), (-1, -1), WARN_BG),
                                 ("LEFTPADDING", (0, 0), (-1, -1), 9), ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                                 ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
        el += [Spacer(1, 8), KeepTogether(box)]
    else:
        el += [Spacer(1, 6), _p("✓ Looks reliable — no reliability check fired. This does not mean the result is correct.", S["body"])]

    # 3. Reliability checks
    el.append(_p("3. Reliability checks", S["h2"]))
    u = pred["uncertainty"]
    cc = pred["class_consistency"]
    rows = [["Check", "Result"],
            ["Unfamiliar input", "⚠ Unfamiliar" if pred["out_of_distribution"]["is_out_of_distribution"] else "✓ Passed"],
            [f"Borderline result (band {u['band']['lower']:.2f}-{u['band']['upper']:.2f})", "⚠ Borderline" if u["is_uncertain"] else "✓ Not borderline"],
            ["Model agreement", "✓ All agree" if comp["agreement"]["all_agree"] else "⚠ Disagree"],
            ["Second opinion", "n/a" if not cc.get("available") else ("✓ Agrees" if cc["agrees_with_prediction"] else "⚠ Disagrees")]]
    el.append(_table(rows, [110 * mm, 64 * mm]))

    # 4. What to do next
    el.append(_p("4. What to do next", S["h2"]))
    el.append(_p("Do not rely on this result. Ask an expert to review the sample." if cards
                 else "No warning fired. This is a research result, not a diagnosis; any health decision needs a qualified professional.",
                 S["body"]))
    el.append(Spacer(1, 4))
    el.append(_p(f"Overall: {rel['summary']} Calibrated probability: "
                 + (f"{pred['probability']['malignant']:.3f} malignant." if show_p else "withheld (unfamiliar input)."), S["small"]))

    # Page 2: all inputs and SHAP
    el.append(PageBreak())
    el.append(_p("All 30 input values", S["h2"]))
    rows = [["Measurement", "Mean", "Standard error", "Worst"]]
    for b in sorted({f.rsplit("_", 1)[0] for f in FEATURE_NAMES}, key=lambda x: FEATURE_NAMES.index(f"{x}_mean")):
        rows.append([b.replace("_", " ").capitalize()] + [f"{features[f'{b}_{s}']:.6g}" for s in ("mean", "se", "worst")])
    el.append(_table(rows, [64 * mm, 36 * mm, 38 * mm, 36 * mm]))
    el.append(_p(f"SHAP contributions ({exp['model_display_name']}, {exp['explainer']})", S["h2"]))
    rows = [["Feature", "Value", "SHAP", "Pushes towards"]]
    rows += [[c["display_name"], f"{c['value']:.5g}", f"{c['shap_value']:+.4f}",
              {"toward_malignant": "malignant", "toward_benign": "benign"}.get(c["direction"], "neutral")] for c in exp["top_contributions"]]
    el.append(_table(rows, [74 * mm, 30 * mm, 30 * mm, 40 * mm]))
    el.append(Spacer(1, 3))
    el.append(_p(f"Units: {exp['output_space']}. SHAP explains the model's reasoning, not what causes cancer.", S["small"]))
    el.append(_p(f"Model version {reg.model_version} · trained {reg.metadata['trained_at']} · predicted class "
                 f"{CLASS_NAMES[pred['predicted_label']].lower()}-like" + ("" if show_p else " (not reliable)"), S["small"]))

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=34 * mm,
                            bottomMargin=16 * mm, title=f"CancerSense AI Prediction Report {sample_id}",
                            author="CancerSense AI (research prototype)")
    doc.build(el, onFirstPage=on_page, onLaterPages=on_page)
    return buf.getvalue(), sample_id
