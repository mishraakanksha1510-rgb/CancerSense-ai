import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { Band, Contribution, ModelName, TestMetrics } from "../api/types";
import { MODEL_COLORS, MODEL_ORDER, SHAP_COLORS, SHORT_MODEL, num, prob, signed } from "../lib/format";

const AXIS = { stroke: "#E2E8E5", tick: { fill: "#6B7280", fontSize: 12 } };
const GRID = { stroke: "#E2E8E5", strokeDasharray: "3 3", vertical: false };

function TipBox({ title, rows }: { title: string; rows: { color?: string; label: string; value: string }[] }) {
  return (
    <div className="rounded-lg border border-card-line bg-canvas/95 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-medium text-ink">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 text-ink-muted">
          {r.color && <span className="h-2 w-2 rounded-sm" style={{ background: r.color }} aria-hidden />}
          <span>{r.label}</span>
          <span className="ml-auto pl-4 tabular-nums text-ink">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- probability meter */
export function ProbabilityMeter({ p, band, threshold = 0.5 }: { p: number; band: Band; threshold?: number }) {
  const pos = Math.min(100, Math.max(0, p * 100));
  return (
    <figure aria-label={`Calibrated probability of malignant ${prob(p)}; uncertainty band ${band.lower.toFixed(2)} to ${band.upper.toFixed(2)}`}>
      <div className="relative h-4 rounded-full bg-gradient-to-r from-[#1E9BA3]/45 via-card-line to-[#D9603F]/55">
        <div
          className="absolute inset-y-0 rounded-sm border-x border-status-warn/80 bg-status-warn/25"
          style={{ left: `${band.lower * 100}%`, width: `${(band.upper - band.lower) * 100}%` }}
          title="Uncertainty band"
        />
        <div className="absolute inset-y-[-4px] w-px bg-ink/60" style={{ left: `${threshold * 100}%` }} aria-hidden />
        <div
          className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-canvas bg-ink shadow-[0_0_12px_rgba(245,243,250,0.6)]"
          style={{ left: `${pos}%` }}
          aria-hidden
        />
      </div>
      <figcaption className="mt-2 flex justify-between text-[11px] text-ink-muted">
        <span>0 · Benign-like</span>
        <span className="text-status-warntext">band {band.lower.toFixed(2)}–{band.upper.toFixed(2)} · threshold {threshold.toFixed(2)}</span>
        <span>Malignant-like · 1</span>
      </figcaption>
    </figure>
  );
}

/* ---------------------------------------------------------------- grouped model metrics */
const METRIC_LABELS: Record<string, string> = {
  accuracy: "Accuracy", precision: "Precision", recall: "Recall", specificity: "Specificity", f1: "F1", roc_auc: "ROC-AUC",
};

export function MetricBars({ test, metrics = ["accuracy", "precision", "recall", "specificity", "roc_auc"] }: {
  test: Partial<Record<ModelName, TestMetrics>>; metrics?: string[];
}) {
  const models = MODEL_ORDER.filter((m) => test[m]);
  const data: Record<string, string | number>[] = metrics.map((k) => ({
    metric: METRIC_LABELS[k] ?? k,
    ...Object.fromEntries(models.map((m) => [m, (test[m] as unknown as Record<string, number>)[k]])),
  }));
  const min = Math.min(...data.flatMap((d) => models.map((m) => Number(d[m]))));
  const floor = Math.max(0, Math.floor((min - 0.05) * 20) / 20);
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <BarChart data={data} barGap={2} barCategoryGap="22%" margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="metric" {...AXIS} tickLine={false} />
          <YAxis domain={[floor, 1]} {...AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => v.toFixed(2)} />
          <Tooltip
            cursor={{ fill: "rgba(28,151,112,0.06)" }}
            content={({ active, payload, label }) => active && payload?.length ? (
              <TipBox title={String(label)} rows={payload.map((p) => ({ color: MODEL_COLORS[p.dataKey as string], label: SHORT_MODEL[p.dataKey as string], value: (p.value as number).toFixed(4) }))} />
            ) : null}
          />
          <Legend formatter={(v) => <span className="text-xs text-ink-muted">{SHORT_MODEL[v as string]}</span>} />
          {models.map((m) => <Bar key={m} dataKey={m} fill={MODEL_COLORS[m]} radius={[4, 4, 0, 0]} maxBarSize={28} />)}
        </BarChart>
      </ResponsiveContainer>
      <p className="mt-1 text-[11px] text-ink-faint">Y-axis starts at {floor.toFixed(2)} to make small differences visible; differences of this size are within sampling noise (see table).</p>
    </div>
  );
}

/* ---------------------------------------------------------------- ROC */
export function RocChart({ test }: { test: Partial<Record<ModelName, TestMetrics>> }) {
  const models = MODEL_ORDER.filter((m) => test[m]);
  return (
    <div className="h-80 w-full">
      <ResponsiveContainer>
        <LineChart margin={{ top: 8, right: 16, left: -8, bottom: 16 }}>
          <CartesianGrid {...GRID} vertical />
          <XAxis type="number" dataKey="fpr" domain={[0, 1]} {...AXIS} tickLine={false}
            label={{ value: "False positive rate", position: "insideBottom", offset: -8, fill: "#6B7280", fontSize: 12 }} />
          <YAxis type="number" dataKey="tpr" domain={[0, 1]} {...AXIS} tickLine={false} axisLine={false}
            label={{ value: "True positive rate", angle: -90, position: "insideLeft", offset: 18, fill: "#6B7280", fontSize: 12 }} />
          <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#9CA3AF" strokeDasharray="4 4" ifOverflow="extendDomain" />
          <Tooltip
            content={({ active, payload }) => active && payload?.length ? (
              <TipBox title={`FPR ${num(payload[0].payload.fpr, 3)}`} rows={payload.map((p) => ({ color: MODEL_COLORS[p.name as string], label: SHORT_MODEL[p.name as string], value: `TPR ${num(p.payload.tpr, 3)}` }))} />
            ) : null}
          />
          <Legend verticalAlign="top" formatter={(v) => <span className="text-xs text-ink-muted">{SHORT_MODEL[v as string]} (AUC {test[v as ModelName]!.roc_auc.toFixed(3)})</span>} />
          {models.map((m) => (
            <Line key={m} name={m} type="stepAfter" dot={false} strokeWidth={2} stroke={MODEL_COLORS[m]} isAnimationActive={false}
              data={test[m]!.roc_curve.fpr.map((f, i) => ({ fpr: f, tpr: test[m]!.roc_curve.tpr[i] }))} dataKey="tpr" />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------------------------------------------------------------- SHAP diverging bars */
export function ShapBars({ items, outputSpace }: { items: Contribution[]; outputSpace: string }) {
  const data = items.map((c) => ({ ...c, label: c.display_name }));
  const height = Math.max(220, data.length * 34 + 40);
  return (
    <div className="w-full">
      <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }} barCategoryGap={6}>
          <CartesianGrid {...GRID} horizontal={false} vertical />
          <XAxis type="number" {...AXIS} tickLine={false} tickFormatter={(v) => Number(v).toFixed(2)} />
          <YAxis type="category" dataKey="label" width={170} {...AXIS} tickLine={false} axisLine={false} interval={0} />
          <ReferenceLine x={0} stroke="#9CA3AF" />
          <Tooltip
            cursor={{ fill: "rgba(28,151,112,0.06)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const c = payload[0].payload as Contribution;
              return <TipBox title={c.display_name} rows={[
                { label: "Input value", value: num(c.value, 5) },
                { color: c.shap_value >= 0 ? SHAP_COLORS.malignant : SHAP_COLORS.benign, label: "SHAP", value: signed(c.shap_value, 4) },
                { label: "Pushes toward", value: c.direction === "toward_malignant" ? "Malignant" : c.direction === "toward_benign" ? "Benign" : "—" },
              ]} />;
            }}
          />
          <Bar dataKey="shap_value" radius={4} maxBarSize={22} isAnimationActive={false}>
            {data.map((c) => <Cell key={c.feature} fill={c.shap_value >= 0 ? SHAP_COLORS.malignant : SHAP_COLORS.benign} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SHAP_COLORS.malignant }} aria-hidden /> Pushes toward Malignant</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SHAP_COLORS.benign }} aria-hidden /> Pushes toward Benign</span>
        <span className="text-ink-faint">Units: {outputSpace}</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- global importance */
export function ImportanceBars({ items, color = "#1FB57A" }: { items: { display_name: string; mean_abs_shap: number }[]; color?: string }) {
  const height = Math.max(200, items.length * 30 + 30);
  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={items} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }} barCategoryGap={6}>
          <CartesianGrid {...GRID} horizontal={false} vertical />
          <XAxis type="number" {...AXIS} tickLine={false} tickFormatter={(v) => Number(v).toFixed(2)} />
          <YAxis type="category" dataKey="display_name" width={170} {...AXIS} tickLine={false} axisLine={false} interval={0} />
          <Tooltip
            cursor={{ fill: "rgba(28,151,112,0.06)" }}
            content={({ active, payload }) => active && payload?.length ? (
              <TipBox title={payload[0].payload.display_name} rows={[{ color, label: "Mean |SHAP|", value: (payload[0].value as number).toFixed(4) }]} />
            ) : null}
          />
          <Bar dataKey="mean_abs_shap" fill={color} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
