import { AlertTriangle, CircleAlert, Info, Loader2, RefreshCw, ServerOff, ShieldAlert, WifiOff } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ApiError } from "../api/client";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ title, subtitle, children, className, actions }: {
  title?: ReactNode; subtitle?: ReactNode; children: ReactNode; className?: string; actions?: ReactNode;
}) {
  return (
    <section className={cx("card", className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="font-display text-base font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

type Variant = "primary" | "secondary" | "ghost";
export function Button({ variant = "primary", loading, children, className, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  const styles: Record<Variant, string> = {
    primary: "bg-gradient-to-r from-brand to-brand-deep text-white shadow-glow hover:brightness-110",
    secondary: "border border-card-line bg-card-raised text-ink hover:border-brand/60",
    ghost: "text-ink-muted hover:bg-card-raised hover:text-ink",
  };
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cx("focus-ring inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        styles[variant], className)}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ to, children, variant = "primary" }: { to: string; children: ReactNode; variant?: Variant }) {
  const styles = variant === "primary"
    ? "bg-gradient-to-r from-brand to-brand-deep text-white shadow-glow hover:brightness-110"
    : "border border-card-line bg-card-raised text-ink hover:border-brand/60";
  return (
    <Link to={to} className={cx("focus-ring inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition", styles)}>
      {children}
    </Link>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "brand" | "accent" | "warn" | "danger" | "ok" }) {
  const tones = {
    neutral: "border-card-line bg-card-raised text-ink-muted",
    brand: "border-brand/40 bg-brand/10 text-brand-soft",
    accent: "border-accent/40 bg-accent/10 text-accent",
    warn: "border-status-warn/40 bg-status-warn/10 text-status-warn",
    danger: "border-status-danger/40 bg-status-danger/10 text-status-danger",
    ok: "border-status-ok/40 bg-status-ok/10 text-status-ok",
  };
  return <span className={cx("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 py-8 text-sm text-ink-muted">
      <Loader2 className="h-5 w-5 animate-spin text-brand" aria-hidden /> {label}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-lg bg-card-raised", className)} aria-hidden />;
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const Icon = error.kind === "network" ? WifiOff : error.kind === "unavailable" ? ServerOff : CircleAlert;
  const title = error.kind === "config" ? "Backend URL not configured"
    : error.kind === "network" ? "Backend unreachable"
    : error.kind === "unavailable" ? "Models unavailable"
    : error.kind === "validation" ? "Invalid input"
    : error.kind === "timeout" ? "Request timed out" : "Something went wrong";
  return (
    <div role="alert" className="rounded-xl border border-status-danger/40 bg-status-danger/5 p-4">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-status-danger" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">{title}</p>
          <p className="mt-1 break-words text-sm text-ink-muted">{error.message}</p>
          {error.details.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-ink-muted">
              {error.details.slice(0, 8).map((d, i) => <li key={i}><code className="text-ink">{d.field || "request"}</code>: {d.message}</li>)}
            </ul>
          )}
          {onRetry && (
            <Button variant="secondary" className="mt-3" onClick={onRetry}><RefreshCw className="h-4 w-4" aria-hidden /> Retry</Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-card-line bg-card/50 px-6 py-12 text-center">
      <div className="mb-3 text-brand">{icon}</div>
      <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
      {children && <div className="mt-2 max-w-md text-sm text-ink-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "danger"; title?: string; children: ReactNode }) {
  const map = {
    info: { cls: "border-accent/30 bg-accent/5", Icon: Info, ic: "text-accent" },
    warn: { cls: "border-status-warn/40 bg-status-warn/5", Icon: AlertTriangle, ic: "text-status-warn" },
    danger: { cls: "border-status-danger/40 bg-status-danger/5", Icon: ShieldAlert, ic: "text-status-danger" },
  }[tone];
  return (
    <div className={cx("flex gap-3 rounded-xl border p-4 text-sm", map.cls)}>
      <map.Icon className={cx("mt-0.5 h-5 w-5 shrink-0", map.ic)} aria-hidden />
      <div className="min-w-0 text-ink-muted">
        {title && <p className="mb-0.5 font-medium text-ink">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function Disclaimer({ text }: { text?: string }) {
  return (
    <Notice tone="warn" title="Educational research prototype — not a diagnosis">
      {text || "CancerSense AI is not a medical device and is not clinically validated. It cannot diagnose cancer. Medical decisions require qualified healthcare professionals and clinically validated tests."}
    </Notice>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border border-card-line bg-canvas/40 p-4">
      <p className="label">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}

export function Select<T extends string>({ id, label, value, onChange, options }: {
  id: string; label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[];
}) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1">
      <span className="label">{label}</span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className="input focus-ring cursor-pointer">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
