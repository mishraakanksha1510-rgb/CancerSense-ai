// Descriptions of the 10 nuclear measurements, from the UCI WDBC documentation (wdbc.names).
export const MEASUREMENTS: { key: string; label: string; description: string }[] = [
  { key: "radius", label: "Radius", description: "Mean distance from the centre to points on the nucleus perimeter." },
  { key: "texture", label: "Texture", description: "Standard deviation of grey-scale values in the nucleus." },
  { key: "perimeter", label: "Perimeter", description: "Perimeter length of the nucleus contour." },
  { key: "area", label: "Area", description: "Area of the nucleus." },
  { key: "smoothness", label: "Smoothness", description: "Local variation in radius lengths." },
  { key: "compactness", label: "Compactness", description: "Perimeter² / area − 1.0." },
  { key: "concavity", label: "Concavity", description: "Severity of concave portions of the contour." },
  { key: "concave_points", label: "Concave points", description: "Number of concave portions of the contour." },
  { key: "symmetry", label: "Symmetry", description: "Symmetry of the nucleus." },
  { key: "fractal_dimension", label: "Fractal dimension", description: "“Coastline approximation” − 1." },
];

export const GROUPS = [
  { key: "mean", label: "Mean", description: "Average of each measurement across the nuclei in the image." },
  { key: "se", label: "Standard Error", description: "Standard error of each measurement across the nuclei." },
  { key: "worst", label: "Worst", description: "Mean of the three largest values of each measurement." },
] as const;

export type GroupKey = (typeof GROUPS)[number]["key"];

/** Exact backend feature order: 10 × mean, 10 × se, 10 × worst. */
export const FEATURE_NAMES: string[] = GROUPS.flatMap((g) => MEASUREMENTS.map((m) => `${m.key}_${g.key}`));

export function featureLabel(name: string): string {
  const i = name.lastIndexOf("_");
  const base = MEASUREMENTS.find((m) => m.key === name.slice(0, i));
  const group = GROUPS.find((g) => g.key === name.slice(i + 1));
  return base && group ? `${base.label} (${group.label.toLowerCase()})` : name;
}
