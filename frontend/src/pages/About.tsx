import { ArrowRight, BookOpen, Database, FileText, Scale } from "lucide-react";
import { Link } from "react-router-dom";
import { Disclaimer, PageHeader } from "../components/ui";
import { EnglishOnlyNote } from "../i18n";

const PAGES = [
  { to: "/dataset", icon: Database, title: "Dataset", text: "Provenance, split, checksum and training ranges of the 30 WDBC features." },
  { to: "/methodology", icon: BookOpen, title: "Research methodology", text: "Pipeline, calibration, uncertainty band, reliability checks and how the test set was used." },
  { to: "/responsible-ai", icon: Scale, title: "Responsible AI & limitations", text: "What CancerSense AI does, what it deliberately does not do, and where it can fail." },
  { to: "/reports", icon: FileText, title: "Reports", text: "Download a PDF research report for your latest analysis." },
];

export default function About() {
  return (
    <div className="space-y-6">
      <PageHeader title="About CancerSense AI" subtitle="An educational research prototype: Don't just predict. Explain." />
      <EnglishOnlyNote />
      <Disclaimer />
      <div className="grid gap-4 sm:grid-cols-2">
        {PAGES.map(({ to, icon: Icon, title, text }) => (
          <Link key={to} to={to} className="focus-ring group rounded-2xl border border-card-line bg-card/90 p-5 transition hover:border-brand/50 hover:shadow-glow-soft">
            <Icon className="h-7 w-7 text-brand" aria-hidden />
            <p className="mt-3 flex items-center gap-2 font-display text-lg font-semibold text-ink">{title}<ArrowRight className="h-4 w-4 opacity-0 transition group-hover:opacity-100" aria-hidden /></p>
            <p className="mt-1 text-sm text-ink-muted">{text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
