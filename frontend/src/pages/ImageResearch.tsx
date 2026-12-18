import { FlaskRound } from "lucide-react";
import { api } from "../api/client";
import { ImageFlow } from "../components/ImageFlow";
import { Card, ErrorState, Loading, Notice, PageHeader } from "../components/ui";
import { EnglishOnlyNote } from "../i18n";
import { useApi } from "../lib/useApi";

/**
 * Experimental image research page. Validates an image on the backend, in memory (shared ImageFlow).
 * There is NO image model: this page never shows a prediction, score or probability.
 */
export default function ImageResearch() {
  const status = useApi(api.imageStatus, []);

  return (
    <div className="space-y-6">
      <PageHeader title="Image research (experimental)"
        subtitle="A research pipeline skeleton: file validation and preprocessing only. It is separate from the numerical WDBC model." />
      <EnglishOnlyNote />

      <Notice tone="danger" title="No image model — no prediction">
        There is no trained image model in this project, so this page never produces a prediction, score or probability.
        It is not a medical device and is not clinically validated. Do not upload identifiable patient images. Uploaded files are
        processed in memory and are not stored.
      </Notice>

      <ImageFlow />

      {status.loading && <Loading />}
      {status.error && <ErrorState error={status.error} onRetry={status.reload} />}
      {status.data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Why there is no image model">
            <p className="text-sm text-ink-muted">{status.data.reason}</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-muted">{status.data.requirements_before_a_model.map((r) => <li key={r}>{r}</li>)}</ul>
          </Card>
          <Card title="Candidate public datasets to evaluate" subtitle="Not downloaded or used. Licenses and terms must be verified by the team first.">
            <ul className="space-y-2 text-sm">
              {status.data.candidate_public_datasets_to_evaluate.map((d) => (
                <li key={d.name} className="flex gap-2"><FlaskRound className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                  <span><span className="text-ink">{d.name}</span> — <span className="text-ink-muted">{d.note}</span></span></li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
