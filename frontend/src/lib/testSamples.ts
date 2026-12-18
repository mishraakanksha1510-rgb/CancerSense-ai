import { api } from "../api/client";
import type { Features, TestSample } from "../api/types";
import { FEATURE_NAMES } from "./features";

let cache: Promise<TestSample[]> | null = null;

/** Held-out test samples (real labels) from GET /test-samples, fetched once per page load. */
export function getTestSamples(): Promise<TestSample[]> {
  if (!cache) cache = api.testSamples().then((r) => r.samples).catch((e) => { cache = null; throw e; });
  return cache;
}

export function matchTestSample(features: Features, samples: TestSample[]): TestSample | null {
  return samples.find((s) => FEATURE_NAMES.every((f) => Math.abs(s.features[f] - features[f]) <= 1e-9 * Math.max(1, Math.abs(s.features[f])))) ?? null;
}
