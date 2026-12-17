"""
Educational guidance on breast changes (Phase 6).

Design rules (enforced by tests/test_education.py):
- No diagnosis, no risk score, no probability, no triage scoring: every listed change gets the SAME advice
  (have it checked by a qualified healthcare professional).
- Never reassures that a change is harmless.
- Urgent-care guidance only for feeling severely unwell; not for any specific breast symptom on its own.
- Content paraphrases public-health sources listed in SOURCES (knowledge_base.py); no invented statistics.
- Hindi text is a draft that must be reviewed by a native speaker before use (flagged in the payload).
"""

from app.services.knowledge_base import SOURCES

SOURCE_IDS = ["cdc_bc", "who_bc", "nci_bc"]

CHANGES = [
    {"id": "lump",
     "en": {"title": "A new lump or thickening", "text": "A lump or thickened area in the breast or in the underarm."},
     "hi": {"title": "नई गांठ या मोटापन", "text": "स्तन या बगल में कोई गांठ या मोटा हुआ हिस्सा।"}},
    {"id": "size_shape",
     "en": {"title": "Change in size or shape", "text": "Any change in the size or shape of a breast."},
     "hi": {"title": "आकार या रूप में बदलाव", "text": "स्तन के आकार या रूप में कोई भी बदलाव।"}},
    {"id": "skin",
     "en": {"title": "Skin changes", "text": "Dimpling or puckering of the skin, redness, scaliness or irritation."},
     "hi": {"title": "त्वचा में बदलाव", "text": "त्वचा में गड्ढे या सिकुड़न, लालिमा, पपड़ी या जलन।"}},
    {"id": "nipple",
     "en": {"title": "Nipple changes", "text": "A nipple turning inward, pain in the nipple area, or redness or flaking."},
     "hi": {"title": "निप्पल में बदलाव", "text": "निप्पल का अंदर की ओर मुड़ना, निप्पल क्षेत्र में दर्द, लालिमा या पपड़ी।"}},
    {"id": "discharge",
     "en": {"title": "Nipple discharge", "text": "Any discharge from the nipple other than breast milk, including blood."},
     "hi": {"title": "निप्पल से स्राव", "text": "स्तन के दूध के अलावा निप्पल से कोई भी स्राव, जिसमें खून भी शामिल है।"}},
    {"id": "pain",
     "en": {"title": "Pain that does not go away", "text": "Pain in any area of the breast that is new or persistent."},
     "hi": {"title": "लगातार दर्द", "text": "स्तन के किसी भी हिस्से में नया या लगातार बना रहने वाला दर्द।"}},
]

TEXT = {
    "en": {
        "title": "Breast changes: when to get checked",
        "intro": ("This page gives general educational information only. It cannot tell you whether a change is "
                  "cancer, and it does not calculate any risk. Many breast changes are not cancer, but only a "
                  "qualified healthcare professional can evaluate a change."),
        "advice_title": "What to do if you notice any of these changes",
        "advice": ("Contact a doctor or other qualified healthcare professional and describe what you noticed and "
                   "when it started. Do not wait for a change to go away on its own, and do not rely on this "
                   "website, a symptom checker or the CancerSense prediction tool to decide."),
        "same_advice_note": "The advice is the same for every change listed: have it checked by a professional.",
        "urgent_title": "When to seek urgent care",
        "urgent": ("If you feel severely unwell - for example a high fever, a rapidly spreading red, hot or swollen "
                   "area, or severe pain - seek urgent medical care or contact your local emergency number."),
        "screening_title": "Screening",
        "screening": ("Screening checks people without symptoms. Recommended ages and intervals differ between "
                      "countries and personal risk, so follow your national guidance and discuss it with a "
                      "healthcare provider. Screening does not replace getting a new change checked."),
        "disclaimer": ("Educational information only. Not a diagnosis, not medical advice and not a substitute for "
                       "a qualified healthcare professional."),
        "review_note": None,
    },
    "hi": {
        "title": "स्तन में बदलाव: जांच कब करवाएं",
        "intro": ("यह पृष्ठ केवल सामान्य शैक्षिक जानकारी देता है। यह नहीं बता सकता कि कोई बदलाव कैंसर है या नहीं, और "
                  "यह कोई जोखिम नहीं मापता। स्तन के कई बदलाव कैंसर नहीं होते, लेकिन किसी भी बदलाव की जांच केवल "
                  "योग्य स्वास्थ्य पेशेवर ही कर सकते हैं।"),
        "advice_title": "इनमें से कोई भी बदलाव दिखे तो क्या करें",
        "advice": ("किसी डॉक्टर या योग्य स्वास्थ्य पेशेवर से संपर्क करें और बताएं कि आपने क्या देखा और यह कब शुरू हुआ। "
                   "बदलाव के अपने-आप ठीक होने का इंतज़ार न करें, और निर्णय के लिए इस वेबसाइट, किसी लक्षण-जांच टूल "
                   "या CancerSense पूर्वानुमान टूल पर निर्भर न रहें।"),
        "same_advice_note": "सूची के हर बदलाव के लिए सलाह एक ही है: किसी पेशेवर से जांच करवाएं।",
        "urgent_title": "तुरंत चिकित्सा सहायता कब लें",
        "urgent": ("यदि आप बहुत अस्वस्थ महसूस करें - जैसे तेज़ बुखार, तेज़ी से फैलती लाल, गर्म या सूजी हुई जगह, या "
                   "बहुत तेज़ दर्द - तो तुरंत चिकित्सा सहायता लें या अपने स्थानीय आपातकालीन नंबर पर संपर्क करें।"),
        "screening_title": "स्क्रीनिंग",
        "screening": ("स्क्रीनिंग उन लोगों की जांच है जिनमें कोई लक्षण नहीं होते। अनुशंसित उम्र और अंतराल देशों और "
                      "व्यक्तिगत जोखिम के अनुसार अलग होते हैं, इसलिए अपने देश के दिशानिर्देशों का पालन करें और "
                      "स्वास्थ्य प्रदाता से चर्चा करें। स्क्रीनिंग किसी नए बदलाव की जांच का विकल्प नहीं है।"),
        "disclaimer": ("केवल शैक्षिक जानकारी। यह निदान, चिकित्सा सलाह या योग्य स्वास्थ्य पेशेवर का विकल्प नहीं है।"),
        "review_note": ("यह हिंदी पाठ मशीन-सहायता से तैयार किया गया मसौदा है और उपयोग से पहले मूल हिंदी भाषी "
                        "चिकित्सा समीक्षक द्वारा जांचा जाना चाहिए। (Hindi draft - pending native-speaker review.)"),
    },
}


def breast_changes(lang: str = "en") -> dict:
    lang = lang if lang in TEXT else "en"
    t = TEXT[lang]
    return {
        "language": lang,
        "translation_status": "reviewed" if lang == "en" else "draft_pending_native_review",
        **{k: v for k, v in t.items()},
        "changes": [{"id": c["id"], **c[lang]} for c in CHANGES],
        "sources": [{"id": s, **SOURCES[s]} for s in SOURCE_IDS],
        "provides_diagnosis": False,
        "provides_risk_score": False,
    }
