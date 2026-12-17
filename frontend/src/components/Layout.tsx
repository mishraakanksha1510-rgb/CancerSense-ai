import {
  BarChart3, BookOpen, Box, ChevronDown, Globe, HeartPulse, Home, ImageIcon, Info, Menu, MessageSquareText, Sparkles, X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { API_BASE_URL } from "../api/client";
import { useBackend } from "../context/BackendContext";
import { useI18n, type TKey } from "../i18n";
import { RibbonLogo, Wave } from "./art";
import { cx } from "./ui";

interface Item { to: string; key: TKey; icon: LucideIcon; end?: boolean; alsoActive?: string[] }

/** Sidebar from the approved reference design. Results/Reports belong to Predict; dataset/method pages to About. */
const NAV: Item[] = [
  { to: "/", key: "nav.home", icon: Home, end: true },
  { to: "/predict", key: "nav.predict", icon: BarChart3, alsoActive: ["/results", "/reports"] },
  { to: "/explain", key: "nav.explain", icon: Sparkles },
  { to: "/models", key: "nav.models", icon: Box },
  { to: "/image-research", key: "nav.image", icon: ImageIcon },
  { to: "/learn", key: "nav.learn", icon: BookOpen },
  { to: "/assistant", key: "nav.help", icon: MessageSquareText },
  { to: "/about", key: "nav.about", icon: Info, alsoActive: ["/dataset", "/methodology", "/responsible-ai"] },
];

function useStatus() {
  const { health } = useBackend();
  const state = health.loading ? "checking"
    : health.error?.kind === "config" ? "unconfigured"
    : health.error ? "offline" : health.data?.models_ready ? "online" : "degraded";
  const meta = {
    unconfigured: { dot: "bg-status-warn", text: "Backend URL not set" },
    checking: { dot: "bg-ink-faint", text: "Checking backend…" },
    online: { dot: "bg-status-ok", text: "Backend online" },
    degraded: { dot: "bg-status-warn", text: "Models not loaded" },
    offline: { dot: "bg-status-danger", text: "Backend offline" },
  }[state];
  return { state, ...meta, health };
}

/** Round button (reference: top-right circle). There are no user accounts, so it shows live system status. */
function StatusButton() {
  const { state, dot, text, health } = useStatus();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close); window.addEventListener("keydown", close);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" aria-label={`System status: ${text}`}
        className="focus-ring relative grid h-11 w-11 place-items-center rounded-full border border-card-line bg-card/80 text-ink hover:border-brand/50">
        <HeartPulse className="h-5 w-5" aria-hidden />
        <span className={cx("absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-canvas", dot)} aria-hidden />
      </button>
      {open && (
        <div role="dialog" aria-label="System status" className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-card-line bg-card p-4 text-xs shadow-glow">
          <p className="flex items-center gap-2 text-sm font-medium text-ink"><span className={cx("h-2 w-2 rounded-full", dot)} aria-hidden />{text}</p>
          <p className="mt-2 break-all text-ink-faint">{API_BASE_URL || "VITE_API_BASE_URL not set"}</p>
          {health.data && <p className="mt-1 text-ink-faint">API v{health.data.api_version}{health.data.model_version ? ` · model ${health.data.model_version}` : ""}</p>}
          {health.data && <p className="mt-1 text-ink-faint">Assistant: {health.data.chatbot.enabled ? `LLM (${health.data.chatbot.model})` : "knowledge base (no LLM)"}</p>}
          {(state === "offline" || state === "degraded") && (
            <button onClick={health.reload} className="focus-ring mt-3 rounded text-brand hover:underline">Retry connection</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Persistent status line for the sidebar/drawer (kept visible for screen readers and tests). */
function StatusLine() {
  const { dot, text } = useStatus();
  return (
    <p className="flex items-center gap-2 px-1 text-xs text-ink-muted" role="status" aria-live="polite">
      <span className={cx("h-2 w-2 rounded-full", dot)} aria-hidden />{text}
    </p>
  );
}

function LanguageSelect() {
  const { lang, setLang, t } = useI18n();
  return (
    <div className="flex flex-col items-end gap-1">
      <label className="focus-within:ring-2 focus-within:ring-brand relative inline-flex items-center gap-2 rounded-full border border-card-line bg-card/80 py-2 pl-4 pr-9 text-sm text-ink">
        <Globe className="h-4 w-4 text-ink-muted" aria-hidden />
        <span className="sr-only">{t("lang.label")}</span>
        <select value={lang} onChange={(e) => setLang(e.target.value as "en" | "hi")}
          className="cursor-pointer appearance-none bg-transparent pr-1 text-sm text-ink outline-none">
          <option value="en" className="bg-card">English</option>
          <option value="hi" className="bg-card">हिंदी</option>
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-ink-muted" aria-hidden />
      </label>
      {lang === "hi" && <p className="max-w-[16rem] text-right text-[11px] leading-snug text-status-warn">{t("lang.reviewNote")}</p>}
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <RibbonLogo className="h-12 w-9 drop-shadow-[0_0_10px_rgba(46,229,157,0.45)]" />
      <p className="font-display text-2xl font-bold text-ink">CancerSense <span className="text-brand">AI</span></p>
    </div>
  );
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { health } = useBackend();
  const { t } = useI18n();
  const { pathname } = useLocation();
  const llm = !!health.data?.chatbot.enabled;
  return (
    <nav aria-label="Main" className="flex flex-col gap-1.5">
      {NAV.map(({ to, key, icon: Icon, end, alsoActive }) => (
        <NavLink key={to} to={to} end={end} onClick={onNavigate}
          className={({ isActive }) => {
            const active = isActive || !!alsoActive?.some((p) => pathname.startsWith(p));
            return cx("focus-ring flex items-center gap-4 rounded-xl border px-4 py-3 text-base font-medium transition",
              active ? "border-brand/40 bg-gradient-to-r from-brand/20 to-brand/5 text-ink shadow-glow-soft"
                : "border-transparent text-ink/85 hover:bg-card-raised hover:text-ink");
          }}>
          <Icon className="h-5 w-5 text-brand" aria-hidden />
          {to === "/assistant" && llm ? t("nav.ai") : t(key)}
        </NavLink>
      ))}
    </nav>
  );
}

function HeartCard() {
  const { t } = useI18n();
  return (
    <div className="overflow-hidden rounded-2xl border border-card-line bg-card/70 p-4">
      <p className="flex items-center gap-3 text-sm text-ink"><HeartPulse className="h-6 w-6 shrink-0 text-brand" aria-hidden />{t("heart")}</p>
      <Wave className="mt-2 h-7 w-full" phase={0.6} />
    </div>
  );
}

export function Layout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { t } = useI18n();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-canvas">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-72 flex-col gap-8 overflow-y-auto border-r border-card-line bg-gradient-to-b from-[#06190F] to-canvas p-6 lg:flex">
        <Brand />
        <Nav />
        <div className="mt-auto space-y-3"><HeartCard /><StatusLine /></div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-card-line bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden">
        <Brand />
        <div className="flex items-center gap-2">
          <StatusButton />
          <button onClick={() => setOpen(true)} className="focus-ring rounded-lg p-2 text-ink-muted hover:bg-card-raised hover:text-ink"
            aria-label="Open navigation" aria-expanded={open} aria-controls="mobile-nav">
            <Menu className="h-6 w-6" aria-hidden />
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} aria-hidden />
          <div id="mobile-nav" className="absolute inset-y-0 left-0 flex w-80 max-w-[88%] flex-col gap-6 overflow-y-auto border-r border-card-line bg-canvas p-5">
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} className="focus-ring rounded-lg p-2 text-ink-muted hover:text-ink" aria-label="Close navigation">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <Nav onNavigate={() => setOpen(false)} />
            <LanguageSelect />
            <div className="mt-auto space-y-3"><HeartCard /><StatusLine /></div>
          </div>
        </div>
      )}

      <main id="main" className="px-4 py-6 sm:px-6 lg:ml-72 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-6xl">
          <div className="relative z-20 mb-2 hidden items-start justify-end gap-3 lg:flex">
            <LanguageSelect />
            <StatusButton />
          </div>
          <Outlet />
        </div>
        <footer className="mx-auto mt-12 max-w-6xl border-t border-card-line pt-5 text-xs text-ink-faint">{t("footer")}</footer>
      </main>
    </div>
  );
}
