import { ExternalLink, PhoneCall, Stethoscope } from "lucide-react";
import { api } from "../api/client";
import { Card, ErrorState, Loading, Notice, PageHeader } from "../components/ui";
import { useI18n } from "../i18n";
import { useApi } from "../lib/useApi";

/**
 * Educational guidance on breast changes. No inputs are collected, nothing is scored, and every change
 * leads to the same advice (see a qualified healthcare professional). Content comes from the backend
 * (/education/breast-changes) so it is versioned and tested in one place.
 */
export default function Learn() {
  const { lang, t } = useI18n();
  const edu = useApi(() => api.education(lang), [lang]);

  if (edu.loading) return <><PageHeader title={t("learn.title")} /><Loading label={t("learn.loading")} /></>;
  if (edu.error) return <><PageHeader title={t("learn.title")} /><ErrorState error={edu.error} onRetry={edu.reload} /></>;
  const d = edu.data!;

  return (
    <div className="space-y-6" lang={d.language}>
      <PageHeader title={d.title} subtitle={d.intro} />
      {d.review_note && <Notice tone="warn">{d.review_note}</Notice>}
      <Notice tone="warn">{d.disclaimer}</Notice>

      <Card>
        <ul className="grid gap-3 sm:grid-cols-2">
          {d.changes.map((c) => (
            <li key={c.id} className="rounded-xl border border-card-line bg-canvas/40 p-4">
              <p className="font-display text-sm font-semibold text-ink">{c.title}</p>
              <p className="mt-1 text-sm text-ink-muted">{c.text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm font-medium text-ink">{d.same_advice_note}</p>
      </Card>

      <section className="card border-accent/40" aria-labelledby="advice-title">
        <div className="flex gap-3">
          <Stethoscope className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
          <div>
            <h2 id="advice-title" className="font-display text-base font-semibold text-ink">{d.advice_title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">{d.advice}</p>
          </div>
        </div>
      </section>

      <section className="card border-status-danger/40" aria-labelledby="urgent-title">
        <div className="flex gap-3">
          <PhoneCall className="mt-0.5 h-5 w-5 shrink-0 text-status-danger" aria-hidden />
          <div>
            <h2 id="urgent-title" className="font-display text-base font-semibold text-ink">{d.urgent_title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">{d.urgent}</p>
          </div>
        </div>
      </section>

      <Card title={d.screening_title}>
        <p className="text-sm leading-relaxed text-ink-muted">{d.screening}</p>
      </Card>

      <Card title={t("learn.sources")}>
        <ul className="space-y-1.5 text-sm">
          {d.sources.map((s) => (
            <li key={s.id}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="focus-ring inline-flex items-start gap-1.5 rounded text-accent hover:underline">
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{s.title}
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
