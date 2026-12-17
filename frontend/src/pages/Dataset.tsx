import { ExternalLink } from "lucide-react";
import { Card, ErrorState, Loading, Notice, PageHeader, Stat } from "../components/ui";
import { useBackend } from "../context/BackendContext";
import { EnglishOnlyNote } from "../i18n";
import { GROUPS, MEASUREMENTS } from "../lib/features";
import { num, pct } from "../lib/format";

/** Dataset facts come from GET /model-info (computed on the actual training split); definitions from wdbc.names. */
export default function Dataset() {
  const { info, health } = useBackend();
  const d = info.data;
  return (
    <div className="space-y-6">
      <PageHeader title="Dataset" subtitle="UCI Breast Cancer Wisconsin (Diagnostic) — the only data the numerical models were trained on." />
      <EnglishOnlyNote />

      <Card title="Source and provenance">
        <ul className="space-y-1.5 text-sm text-ink-muted">
          <li>Public dataset from the UCI Machine Learning Repository, created at the University of Wisconsin (Wolberg, Street, Mangasarian), published in the 1990s.</li>
          <li>Each sample: 30 numeric features computed from a digitised image of a fine-needle aspirate (FNA) of a breast mass, plus a diagnosis label (benign / malignant). No images, names or clinical history are included.</li>
          <li>License and citation requirements are stated on the dataset page; please check them there before reuse.</li>
        </ul>
        <a href="https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic" target="_blank" rel="noopener noreferrer"
          className="focus-ring mt-3 inline-flex items-center gap-1.5 rounded text-sm text-accent hover:underline">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden /> UCI dataset page
        </a>
      </Card>

      {(info.loading || health.loading) && <Loading />}
      {health.error && <ErrorState error={health.error} onRetry={health.reload} />}
      {info.error && <ErrorState error={info.error} onRetry={info.reload} />}
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Total samples" value={d.dataset.n_train + d.dataset.n_test} />
            <Stat label="Training split" value={d.dataset.n_train} hint={`${d.dataset.train_class_counts.benign} benign · ${d.dataset.train_class_counts.malignant} malignant`} />
            <Stat label="Held-out test split" value={d.dataset.n_test} hint={`${d.dataset.test_class_counts.benign} benign · ${d.dataset.test_class_counts.malignant} malignant · ${pct(d.dataset.test_size, 0)}`} />
            <Stat label="File checksum" value={<span className="font-mono text-sm">{d.dataset.sha256.slice(0, 12)}…</span>} hint={`${d.dataset.file} (SHA-256)`} />
          </div>

          <Card title="Features and training ranges" subtitle="10 measurements × 3 statistics. Ranges are computed on the training split only and drive the out-of-distribution check.">
            <div className="mb-4 grid gap-3 lg:grid-cols-3">
              {GROUPS.map((g) => (
                <p key={g.key} className="rounded-lg border border-card-line bg-canvas/40 p-3 text-xs text-ink-muted"><span className="text-ink">{g.label}:</span> {g.description}</p>
              ))}
            </div>
            <div className="max-h-[32rem] overflow-auto">
              <table className="table-base">
                <thead className="sticky top-0 bg-card"><tr><th>Feature</th><th>Min</th><th>1st pct</th><th>Mean</th><th>99th pct</th><th>Max</th></tr></thead>
                <tbody>
                  {d.features.map((f) => (
                    <tr key={f.name}>
                      <td className="text-ink">{f.display_name} <code className="text-[11px] text-ink-faint">{f.name}</code></td>
                      <td>{num(f.train_range.min)}</td><td>{num(f.train_range.p01)}</td><td>{num(f.train_range.mean)}</td>
                      <td>{num(f.train_range.p99)}</td><td>{num(f.train_range.max)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Card title="Measurement definitions (wdbc.names)">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {MEASUREMENTS.map((m) => <div key={m.key}><dt className="text-sm font-medium text-ink">{m.label}</dt><dd className="text-xs text-ink-muted">{m.description}</dd></div>)}
        </dl>
      </Card>

      <Notice tone="warn" title="What this dataset cannot support">
        569 historical samples from a single institution. Models trained on it may not generalise to other hospitals,
        imaging equipment, populations or today's clinical practice, and they cannot be used on raw images or symptoms.
      </Notice>
    </div>
  );
}
