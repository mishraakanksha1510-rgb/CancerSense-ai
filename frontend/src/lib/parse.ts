import { FEATURE_NAMES } from "./features";

export interface ParseResult { values?: number[]; error?: string }

/**
 * Read the 30 WDBC values from CSV text. Accepts:
 *  - a header row with the 30 feature names (any order) followed by a data row,
 *  - a raw wdbc.data row (id, B/M, 30 values),
 *  - 30 plain numbers on one line or spread over several lines.
 */
export function parseCsv(text: string): ParseResult {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { error: "The file is empty." };
  const split = (l: string) => l.split(/[,;\t]/).map((t) => t.trim().replace(/^"|"$/g, ""));
  const header = split(lines[0]);
  if (header.some((h) => FEATURE_NAMES.includes(h))) {
    const missing = FEATURE_NAMES.filter((f) => !header.includes(f));
    if (missing.length) return { error: `Header is missing: ${missing.slice(0, 4).join(", ")}${missing.length > 4 ? "…" : ""}` };
    if (!lines[1]) return { error: "The header row has no data row under it." };
    const row = split(lines[1]);
    return { values: FEATURE_NAMES.map((f) => toNumber(row[header.indexOf(f)])) };
  }
  for (const l of lines) {
    const t = split(l).filter((x) => x !== "");
    if (t.length === 32 && /^[BM]$/i.test(t[1])) return { values: t.slice(2).map(toNumber) };
    if (t.length === 30) return { values: t.map(toNumber) };
  }
  const all = lines.flatMap((l) => split(l)).filter((x) => x !== "");
  if (all.length === 30) return { values: all.map(toNumber) };
  return { error: `Expected 30 values (or a header row with the 30 feature names); found ${all.length}.` };
}

/** Parse pasted text: 30 values separated by commas, spaces, tabs, semicolons or new lines. */
export function parsePaste(text: string): ParseResult {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (parts.length !== 30) return { error: `Expected 30 values in the standard order, found ${parts.length}.` };
  return { values: parts.map(toNumber) };
}

/** Strict number parsing: empty or non-numeric text becomes NaN (reported by field validation), never 0. */
export function toNumber(s: string | undefined): number {
  if (s === undefined) return NaN;
  const t = s.trim();
  return t !== "" && /^[+-]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? Number(t) : NaN;
}
