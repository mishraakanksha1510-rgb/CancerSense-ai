import { GitCompareArrows, ScanSearch, SlidersHorizontal } from "lucide-react";
import { api } from "../api/client";
import { Card, ErrorState, Loading, Notice, PageHeader, Stat } from "../components/ui";
import { useBackend } from "../context/BackendContext";
import { SHAP_COLORS, SHORT_MODEL } from "../lib/format";
import { useApi } from "../lib/useApi";

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** Every value on this page comes from GET /model-performance (second-opinion evaluation, out-of-fold training data). */
export default function Reliability() {
  const { health, info } = useBackend();
  const ready = !!health.data?.models_ready;
  const perf = useApi(api.modelPerformance, [ready], ready);
  const so = perf.data?.second_opinion_evaluation;
  const chosen = so?.chosen ? so.results[so.chosen]?.oof_train : null;
  const flagged = chosen?.error_rate_flagged ?? null;
  const unflagged = chosen?.error_rate_unflagged ?? null;
  const ratio = flagged !== null && unflagged ? flagged / unflagged : null;
  const maxRate = Math.max(flagged ?? 0, unflagged ?? 0, 1e-9);
  const primary = info.data?.primary_model;
  const band = primary && info.data ? info.data.models[primary].uncertainty_band : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Does the warning really work?"
        subtitle="How often were confident predictions wrong when the second-opinion warning fired, compared with when it did not? Measured with cross-validation on the training data." />
      {health.error && <ErrorState error={health.error} onRetry={health.reload} />}
      {perf.loading && <Loading />}
      {perf.error && <ErrorState error={perf.error} onRetry={perf.reload} />}
      {perf.data && !chosen && <Notice tone="warn">The backend did not return a second-opinion evaluation.</Notice>}

      {chosen && flagged !== null && unflagged !== null && (
        <>
          <Card title="Error rate of confident predictions" subtitle={`Out-of-fold training predictions of the primary model (${primary ? SHORT_MODEL[primary] : ""}); ${chosen.confident_errors} confident errors in total`}>
            <ul className="space-y-5">
              {[{ label: "With a warning", v: flagged, color: SHAP_COLORS.malignant }, { label: "Without a warning", v: unflagged, color: SHAP_COLORS.benign }].map((b) => (
                <li key={b.label}>
                  <div className="mb-1.5 flex justify-between text-sm"><span className="font-medium text-ink">{b.label}</span><span className="font-semibold text-ink">{pct(b.v)} wrong</span></div>
                  <div className="h-4 rounded-full bg-card-raised" aria-hidden><div className="h-4 rounded-full" style={{ width: `${Math.max(2, (b.v / maxRate) * 100)}%`, background: b.color }} /></div>
                </li>
              ))}
            </ul>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Stat label="Confident errors caught" value={chosen.error_capture !== null ? pct(chosen.error_capture) : "—"} hint={`${chosen.errors_flagged} of ${chosen.confident_errors} confident errors were warned`} />
            <Stat label="Correct results warned by mistake" value={chosen.correct_flag_rate !== null ? pct(chosen.correct_flag_rate) : "—"} hint="False alarms among correct, confident predictions" />
          </div>

          {ratio !== null && (
            <div className="rounded-card border-2 border-brand bg-brand-soft/50 p-5 sm:p-6">
              <p className="font-display text-2xl font-bold text-brand-deep">Warned results were wrong about {ratio.toFixed(0)}× more often.</p>
              <p className="mt-1 text-ink">New data must still confirm this.</p>
            </div>
          )}
          <Notice tone="warn" title="Read with care">
            The second-opinion check was proposed after a test-set error was inspected; it was adopted using pre-registered criteria on
            training data only, which is what this page shows. Its test-set results are therefore not independent evidence.
          </Notice>
        </>
      )}

      <Card title="The three checks">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { icon: ScanSearch, title: "Unfamiliar input", text: "Compares the input with the training data (each value's range and the overall pattern). If it looks unfamiliar, the probability is withheld." },
            { icon: SlidersHorizontal, title: "Borderline band", text: band ? `If the primary model's probability falls between ${band.lower.toFixed(2)} and ${band.upper.toFixed(2)}, the model abstains: the result is borderline.` : "If the primary model's probability falls inside its uncertainty band, the model abstains." },
            { icon: GitCompareArrows, title: "Disagreement", text: "If the three models do not give the same class, the result needs caution. Agreement is not proof of correctness." },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-btn border border-card-line p-4">
              <Icon className="h-6 w-6 text-brand" aria-hidden />
              <p className="mt-2 font-display text-lg font-bold text-ink">{title}</p>
              <p className="mt-1 text-sm text-ink-muted">{text}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
