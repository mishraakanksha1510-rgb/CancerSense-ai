import {
  BarChart3, BookOpen, Box, Gauge, Globe, Home, ImageIcon, Info, Loader2, Menu, MessageSquareText, Sparkles, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { onSlowChange } from "../api/client";
import { useBackend } from "../context/BackendContext";
import { useI18n, type TKey } from "../i18n";
import { RibbonLogo } from "./art";
import { cx } from "./ui";

interface Item { to: string; key: TKey; icon: LucideIcon; end?: boolean; alsoActive?: string[] }

/** Sidebar order from the design brief. Results/Reports belong to Predict; dataset/method pages to About. */
const NAV: Item[] = [
  { to: "/", key: "nav.home", icon: Home, end: true },
  { to: "/predict", key: "nav.predict", icon: BarChart3, alsoActive: ["/results", "/reports"] },
  { to: "/explain", key: "nav.explain", icon: Sparkles },
  { to: "/reliability", key: "nav.reliability", icon: Gauge },
  { to: "/models", key: "nav.models", icon: Box },
  { to: "/image-research", key: "nav.image", icon: ImageIcon },
  { to: "/assistant", key: "nav.help", icon: MessageSquareText },
  { to: "/learn", key: "nav.learn", icon: BookOpen },
  { to: "/about", key: "nav.about", icon: Info, alsoActive: ["/dataset", "/methodology", "/responsible-ai"] },
];

/** Small live backend status line at the bottom of the sidebar (also used by screen readers). */
function StatusLine() {
  const { health } = useBackend();
  const state = health.loading ? "checking" : health.error?.kind === "config" ? "unconfigured"
    : health.error ? "offline" : health.data?.models_ready ? "online" : "degraded";
  const meta = {
    unconfigured: { dot: "bg-status-warn", text: "Backend URL not set" },
    checking: { dot: "bg-ink-faint", text: "Checking backend…" },
    online: { dot: "bg-status-ok", text: "Backend online" },
    degraded: { dot: "bg-status-warn", text: "Models not loaded" },
    offline: { dot: "bg-status-danger", text: "Backend offline" },
  }[state];
  return (
    <div className="flex items-center gap-2 px-1 text-xs text-ink-muted" role="status" aria-live="polite">
      <span className={cx("h-2 w-2 rounded-full", meta.dot)} aria-hidden />{meta.text}
      {(state === "offline" || state === "degraded") && (
        <button onClick={health.reload} className="focus-ring ml-auto rounded text-brand hover:underline">Retry</button>
      )}
    </div>
  );
}

function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <div className="flex items-center gap-1 rounded-full border border-card-line bg-card p-1 text-sm shadow-soft" role="group" aria-label={t("lang.label")}>
      <Globe className="ml-2 h-4 w-4 text-ink-muted" aria-hidden />
      {(["en", "hi"] as const).map((l) => (
        <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l}
          className={cx("focus-ring rounded-full px-3 py-1 font-medium transition", lang === l ? "bg-brand text-white" : "text-ink-muted hover:text-ink")}>
          {l === "en" ? "English" : "हिंदी"}
        </button>
      ))}
    </div>
  );
}

function PrototypePill() {
  const { t } = useI18n();
  return <span className="rounded-full border border-brand/30 bg-brand-soft px-3.5 py-1.5 text-sm font-medium text-brand-deep">{t("pill.prototype")}</span>;
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <RibbonLogo className="h-10 w-7" />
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
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map(({ to, key, icon: Icon, end, alsoActive }) => (
        <NavLink key={to} to={to} end={end} onClick={onNavigate}
          className={({ isActive }) => {
            const active = isActive || !!alsoActive?.some((p) => pathname.startsWith(p));
            return cx("focus-ring flex items-center gap-3.5 rounded-btn border px-4 py-3 text-[15px] font-medium transition",
              active ? "border-brand bg-brand-soft text-brand-deep" : "border-transparent text-ink hover:bg-card-raised");
          }}>
          {({ isActive }) => (
            <>
              <Icon className={cx("h-5 w-5", isActive || alsoActive?.some((p) => pathname.startsWith(p)) ? "text-brand-deep" : "text-ink-muted")} aria-hidden />
              {to === "/assistant" && llm ? t("nav.ai") : t(key)}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/** Global notice while any API request has been pending for more than 5 s (free backend waking up). */
function WakingBanner() {
  const [slow, setSlow] = useState(false);
  useEffect(() => onSlowChange(setSlow), []);
  if (!slow) return null;
  return (
    <div role="status" aria-live="polite" className="mb-4 flex items-center gap-2 rounded-btn border border-status-warn/50 bg-status-warnbg px-4 py-3 text-sm font-medium text-status-warntext">
      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden /> Waking up the server, this can take up to 50 seconds
    </div>
  );
}

export function Layout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { t, lang } = useI18n();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    // The sidebar column colour is also painted on the page wrapper, so it reaches the bottom of long pages
    // (including full-page screenshots and print), not only the viewport.
    <div className="min-h-screen lg:bg-[linear-gradient(to_right,#FFFFFF_0,#FFFFFF_329px,#E2E8E5_329px,#E2E8E5_330px,transparent_330px)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-btn focus:bg-brand focus:px-4 focus:py-2 focus:text-white">
        Skip to content
      </a>

      {/* Desktop sidebar (330px) */}
      <aside className="fixed inset-y-0 left-0 hidden h-screen w-[330px] flex-col gap-8 overflow-y-auto border-r border-card-line bg-card px-6 py-7 lg:flex">
        <Brand />
        <Nav />
        <div className="mt-auto"><StatusLine /></div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-card-line bg-card/95 px-4 py-3 backdrop-blur lg:hidden">
        <Brand />
        <button onClick={() => setOpen(true)} className="focus-ring rounded-btn p-2 text-ink hover:bg-card-raised"
          aria-label="Open navigation" aria-expanded={open} aria-controls="mobile-nav">
          <Menu className="h-6 w-6" aria-hidden />
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} aria-hidden />
          <div id="mobile-nav" className="absolute inset-y-0 left-0 flex w-80 max-w-[88%] flex-col gap-6 overflow-y-auto bg-card p-5 shadow-soft">
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} className="focus-ring rounded-btn p-2 text-ink-muted hover:text-ink" aria-label="Close navigation">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <Nav onNavigate={() => setOpen(false)} />
            <div className="space-y-3"><LanguageSwitch /><PrototypePill /></div>
            <div className="mt-auto"><StatusLine /></div>
          </div>
        </div>
      )}

      <main id="main" className="px-4 py-6 sm:px-6 lg:ml-[330px] lg:px-10 lg:py-7">
        <div className="mx-auto max-w-[1460px]">
          <div className="mb-6 hidden flex-wrap items-center justify-end gap-3 lg:flex">
            <LanguageSwitch />
            <PrototypePill />
          </div>
          <WakingBanner />
          {lang === "hi" && <p className="mb-4 text-right text-xs text-status-warntext">{t("lang.reviewNote")}</p>}
          <Outlet />
        </div>
        <footer className="mx-auto mt-12 max-w-[1460px] border-t border-card-line pt-5 text-xs text-ink-muted">{t("footer")}</footer>
      </main>
    </div>
  );
}
