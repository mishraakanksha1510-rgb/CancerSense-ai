import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Minimal English/Hindi UI translation.
 * Scope: navigation, global disclaimers, page titles and the education page.
 * Long technical pages stay in English; in Hindi mode they show `englishOnly`.
 * ALL Hindi text is a machine-assisted draft that must be reviewed by a native speaker before use.
 */
export type Lang = "en" | "hi";

const en = {
  "nav.group.analyse": "Analyse",
  "nav.group.research": "Research",
  "nav.group.learn": "Learn",
  "nav.group.about": "About",
  "nav.home": "Home",
  "nav.dashboard": "Dashboard",
  "nav.predict": "Predict",
  "nav.results": "Results",
  "nav.explain": "Explainability",
  "nav.models": "Models",
  "nav.reports": "Reports",
  "nav.image": "Research (Images)",
  "nav.learn": "Health Guide",
  "nav.help": "Help Assistant",
  "nav.ai": "AI Assistant",
  "nav.about": "About",
  "nav.reliability": "Reliability",
  "pill.prototype": "Research prototype · not a medical device",
  "heart": "Together for a Healthier Tomorrow",
  "nav.dataset": "Dataset",
  "nav.methodology": "Methodology",
  "nav.responsible": "Responsible AI",
  "lang.label": "Language",
  "lang.reviewNote": "Hindi text is a draft pending native-speaker review.",
  "disclaimer.title": "Educational research prototype — not a diagnosis",
  "disclaimer.body": "CancerSense AI is not a medical device and is not clinically validated. It cannot diagnose cancer. Medical decisions require qualified healthcare professionals and clinically validated tests.",
  "footer": "CancerSense AI is an educational research prototype trained on the public UCI WDBC dataset. It is not a medical device, is not clinically validated and cannot diagnose cancer. Always consult qualified healthcare professionals.",
  "sidebar.note": "Research prototype · not a medical device · not for clinical use.",
  "englishOnly": "",
  "learn.title": "Breast changes: when to get checked",
  "learn.sources": "Sources",
  "learn.loading": "Loading educational content…",
};

type Dict = typeof en;

const hi: Dict = {
  "nav.group.analyse": "विश्लेषण",
  "nav.group.research": "अनुसंधान",
  "nav.group.learn": "जानकारी",
  "nav.group.about": "परिचय",
  "nav.home": "होम",
  "nav.dashboard": "डैशबोर्ड",
  "nav.predict": "पूर्वानुमान",
  "nav.results": "परिणाम",
  "nav.explain": "व्याख्या",
  "nav.models": "मॉडल",
  "nav.reports": "रिपोर्ट",
  "nav.image": "अनुसंधान (इमेज)",
  "nav.learn": "स्वास्थ्य मार्गदर्शिका",
  "nav.help": "सहायता सहायक",
  "nav.ai": "एआई सहायक",
  "nav.about": "परिचय",
  "nav.reliability": "विश्वसनीयता",
  "pill.prototype": "अनुसंधान प्रोटोटाइप · चिकित्सा उपकरण नहीं",
  "heart": "स्वस्थ कल के लिए, साथ मिलकर",
  "nav.dataset": "डेटासेट",
  "nav.methodology": "कार्यप्रणाली",
  "nav.responsible": "ज़िम्मेदार एआई",
  "lang.label": "भाषा",
  "lang.reviewNote": "हिंदी पाठ एक मसौदा है जिसकी मूल हिंदी भाषी द्वारा समीक्षा बाकी है।",
  "disclaimer.title": "शैक्षिक अनुसंधान प्रोटोटाइप — यह निदान नहीं है",
  "disclaimer.body": "CancerSense AI कोई चिकित्सा उपकरण नहीं है और नैदानिक रूप से प्रमाणित नहीं है। यह कैंसर का निदान नहीं कर सकता। चिकित्सा निर्णयों के लिए योग्य स्वास्थ्य पेशेवर और नैदानिक रूप से प्रमाणित जांच आवश्यक हैं।",
  "footer": "CancerSense AI सार्वजनिक UCI WDBC डेटासेट पर प्रशिक्षित एक शैक्षिक अनुसंधान प्रोटोटाइप है। यह चिकित्सा उपकरण नहीं है, नैदानिक रूप से प्रमाणित नहीं है और कैंसर का निदान नहीं कर सकता। हमेशा योग्य स्वास्थ्य पेशेवर से परामर्श करें।",
  "sidebar.note": "अनुसंधान प्रोटोटाइप · चिकित्सा उपकरण नहीं · नैदानिक उपयोग के लिए नहीं।",
  "englishOnly": "यह पृष्ठ अभी केवल अंग्रेज़ी में उपलब्ध है।",
  "learn.title": "स्तन में बदलाव: जांच कब करवाएं",
  "learn.sources": "स्रोत",
  "learn.loading": "शैक्षिक सामग्री लोड हो रही है…",
};

export type TKey = keyof Dict;
const DICTS: Record<Lang, Dict> = { en, hi };
const KEY = "cancersense.lang";

interface Ctx { lang: Lang; setLang: (l: Lang) => void; t: (k: TKey) => string }
const I18nContext = createContext<Ctx | null>(null);

function initialLang(): Lang {
  try { return localStorage.getItem(KEY) === "hi" ? "hi" : "en"; } catch { return "en"; }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(KEY, l); } catch { /* storage unavailable */ }
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const t = useCallback((k: TKey) => DICTS[lang][k] || en[k], [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): Ctx {
  const c = useContext(I18nContext);
  if (!c) throw new Error("useI18n must be used inside I18nProvider");
  return c;
}

/** Notice for pages that are English-only (shown only in Hindi mode). */
export function EnglishOnlyNote() {
  const { lang, t } = useI18n();
  if (lang === "en") return null;
  return <p className="rounded-lg border border-card-line bg-card-raised px-3 py-2 text-xs text-ink-muted">{t("englishOnly")}</p>;
}
