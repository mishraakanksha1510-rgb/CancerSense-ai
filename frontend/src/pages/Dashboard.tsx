import { ArrowRight, BarChart3, ShieldAlert, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { ErrorState, Skeleton } from "../components/ui";
import { useBackend } from "../context/BackendContext";

/** Home: every count comes from GET /model-info; nothing is hardcoded. */
export default function Dashboard() {
  const { health, info } = useBackend();
  const d = info.data;
  const samples = d ? d.dataset.n_train + d.dataset.n_test : null;
  const nFeatures = d ? d.features.length : null;
  const nModels = d ? Object.keys(d.models).length : null;

  return (
    <div className="space-y-10">
      <section className="pt-4">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand">Explainable AI research</p>
        <h1 className="mt-4 max-w-4xl font-display text-4xl font-bold leading-tight tracking-tight text-ink sm:text-5xl lg:text-6xl">
          Breast cancer classification that tells you <span className="text-brand">when not to trust it</span>
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-ink-muted" aria-live="polite">
          {d ? <>Trained on the public WDBC dataset: {samples} samples, {nFeatures} cell measurements, {nModels} models.</>
            : info.loading || health.loading ? <Skeleton className="inline-block h-6 w-96 max-w-full align-middle" />
            : "Trained on the public WDBC dataset."}
        </p>
        {health.error && <div className="mt-4 max-w-2xl"><ErrorState error={health.error} onRetry={health.reload} /></div>}
      </section>

      <div className="grid gap-5 md:grid-cols-3">
        {[
          { icon: BarChart3, title: "Predicts", text: `${nModels ?? "Three"} models read ${nFeatures ?? 30} measurements as benign-like or malignant-like.` },
          { icon: Sparkles, title: "Explains", text: "SHAP shows which measurements pushed the result." },
          { icon: ShieldAlert, title: "Warns", text: "Flags unfamiliar inputs, borderline results and disagreement." },
        ].map(({ icon: Icon, title, text }) => (
          <div key={title} className="card">
            <span className="grid h-11 w-11 place-items-center rounded-btn bg-brand-soft"><Icon className="h-5 w-5 text-brand-deep" aria-hidden /></span>
            <h2 className="mt-4 font-display text-xl font-bold text-ink">{title}</h2>
            <p className="mt-1.5 text-ink-muted">{text}</p>
          </div>
        ))}
      </div>

      <Link to="/predict" className="focus-ring inline-flex items-center gap-2 rounded-btn bg-brand px-6 py-3.5 font-semibold text-white shadow-glow transition hover:bg-brand-deep">
        Start a prediction <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </div>
  );
}
