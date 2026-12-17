import {
  Activity, BarChart3, BookOpen, Bot, Database, FileText, FlaskConical, GitCompareArrows, HeartHandshake, ImageIcon,
  LayoutDashboard, Menu, Scale, Sparkles, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { API_BASE_URL } from "../api/client";
import { useBackend } from "../context/BackendContext";
import { useI18n, type TKey } from "../i18n";
import { cx } from "./ui";

interface Item { to: string; key: TKey; icon: LucideIcon; end?: boolean }

/** Numerical WDBC analysis, experimental image research and education are kept in separate groups. */
const NAV: { group: TKey; items: Item[] }[] = [
  { group: "nav.group.analyse", items: [
    { to: "/", key: "nav.dashboard", icon: LayoutDashboard, end: true },
    { to: "/predict", key: "nav.predict", icon: FlaskConical },
    { to: "/results", key: "nav.results", icon: Activity },
    { to: "/explain", key: "nav.explain", icon: Sparkles },
    { to: "/models", key: "nav.models", icon: GitCompareArrows },
    { to: "/reports", key: "nav.reports", icon: FileText },
  ] },
  { group: "nav.group.research", items: [{ to: "/image-research", key: "nav.image", icon: ImageIcon }] },
  { group: "nav.group.learn", items: [
    { to: "/learn", key: "nav.learn", icon: HeartHandshake },
    { to: "/assistant", key: "nav.help", icon: Bot }, // "AI Assistant" only when an LLM is active
  ] },
  { group: "nav.group.about", items: [
    { to: "/dataset", key: "nav.dataset", icon: Database },
    { to: "/methodology", key: "nav.methodology", icon: BookOpen },
    { to: "/responsible-ai", key: "nav.responsible", icon: Scale },
  ] },
];

function BackendStatus() {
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
  return (
    <div className="rounded-xl border border-card-line bg-canvas/50 p-3 text-xs">
      <div className="flex items-center gap-2" role="status" aria-live="polite">
        <span className={cx("h-2 w-2 rounded-full", meta.dot, state === "online" && "shadow-[0_0_8px_#4ADE9B]")} aria-hidden />
        <span className="font-medium text-ink">{meta.text}</span>
        {(state === "offline" || state === "degraded") && (
          <button onClick={health.reload} className="focus-ring ml-auto rounded text-accent hover:underline">Retry</button>
        )}
      </div>
      <p className="mt-1 truncate text-ink-faint" title={API_BASE_URL || "VITE_API_BASE_URL not set"}>{API_BASE_URL || "VITE_API_BASE_URL not set"}</p>
      {health.data && <p className="mt-0.5 text-ink-faint">API v{health.data.api_version}{health.data.model_version ? ` · model ${health.data.model_version}` : ""}</p>}
    </div>
  );
}

function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-xs" role="group" aria-label={t("lang.label")}>
        <span className="text-ink-faint">{t("lang.label")}</span>
        {(["en", "hi"] as const).map((l) => (
          <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l}
            className={cx("focus-ring rounded-md border px-2 py-0.5", lang === l ? "border-brand/60 bg-brand/15 text-ink" : "border-card-line text-ink-muted hover:text-ink")}>
            {l === "en" ? "English" : "हिंदी"}
          </button>
        ))}
      </div>
      {lang === "hi" && <p className="text-[11px] leading-snug text-status-warn">{t("lang.reviewNote")}</p>}
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-brand to-accent/70 shadow-glow">
        <BarChart3 className="h-5 w-5 text-white" aria-hidden />
      </div>
      <div>
        <p className="font-display text-base font-semibold leading-tight text-ink">CancerSense AI</p>
        <p className="text-[11px] leading-tight text-ink-muted">Don't Just Predict. Explain.</p>
      </div>
    </div>
  );
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { health } = useBackend();
  const { t } = useI18n();
  const llm = !!health.data?.chatbot.enabled;
  return (
    <nav aria-label="Main" className="flex flex-col gap-4">
      {NAV.map(({ group, items }) => (
        <div key={group}>
          <p className="mb-1 px-3 text-[11px] font-medium uppercase tracking-wider text-ink-faint">{t(group)}</p>
          <div className="flex flex-col gap-0.5">
            {items.map(({ to, key, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) => cx(
                  "focus-ring group flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition",
                  isActive ? "bg-gradient-to-r from-brand/25 to-transparent text-ink" : "text-ink-muted hover:bg-card-raised hover:text-ink",
                )}
              >
                {({ isActive }) => (
                  <>
                    <Icon className={cx("h-4 w-4", isActive ? "text-brand-soft" : "text-ink-faint group-hover:text-ink-muted")} aria-hidden />
                    {to === "/assistant" && llm ? t("nav.ai") : t(key)}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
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
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-white">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-5 overflow-y-auto border-r border-card-line bg-canvas/80 p-5 backdrop-blur lg:flex">
        <Brand />
        <Nav />
        <div className="mt-auto space-y-3">
          <LanguageSwitch />
          <BackendStatus />
          <p className="text-[11px] leading-snug text-ink-faint">{t("sidebar.note")}</p>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-card-line bg-canvas/90 px-4 py-3 backdrop-blur lg:hidden">
        <Brand />
        <button
          onClick={() => setOpen(true)}
          className="focus-ring rounded-lg p-2 text-ink-muted hover:bg-card-raised hover:text-ink"
          aria-label="Open navigation" aria-expanded={open} aria-controls="mobile-nav"
        >
          <Menu className="h-6 w-6" aria-hidden />
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} aria-hidden />
          <div id="mobile-nav" className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col gap-5 overflow-y-auto border-r border-card-line bg-canvas p-5">
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} className="focus-ring rounded-lg p-2 text-ink-muted hover:text-ink" aria-label="Close navigation">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <Nav onNavigate={() => setOpen(false)} />
            <div className="mt-auto space-y-3"><LanguageSwitch /><BackendStatus /></div>
          </div>
        </div>
      )}

      <main id="main" className="px-4 py-6 sm:px-6 lg:ml-64 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
        <footer className="mx-auto mt-12 max-w-6xl border-t border-card-line pt-5 text-xs text-ink-faint">{t("footer")}</footer>
      </main>
    </div>
  );
}
