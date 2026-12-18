import { describe, expect, it } from "vitest";
import { FEATURE_NAMES } from "./features";
import { parseCsv, parsePaste, toNumber } from "./parse";

// Dataset row 73 (the documented test sample), standard WDBC feature order.
const ROW73 = "13.8,15.79,90.43,584.1,0.1007,0.128,0.07789,0.05069,0.1662,0.06566,0.2787,0.6205,1.957,23.35,0.004717,0.02065,0.01759,0.009206,0.0122,0.00313,16.57,20.86,110.3,812.4,0.1411,0.3542,0.2779,0.1383,0.2589,0.103";
const VALUES = ROW73.split(",").map(Number);

describe("parsePaste", () => {
  it("accepts 30 comma-separated values", () => {
    expect(parsePaste(ROW73).values).toEqual(VALUES);
  });
  it("accepts spaces, tabs, semicolons and new lines", () => {
    const text = VALUES.slice(0, 10).join(" ") + "\n" + VALUES.slice(10, 20).join("\t") + ";\n" + VALUES.slice(20).join("; ");
    expect(parsePaste(text).values).toEqual(VALUES);
  });
  it("ignores leading/trailing whitespace and a trailing comma", () => {
    expect(parsePaste(`  ${ROW73},\n`).values).toEqual(VALUES);
  });
  it("rejects the wrong number of values with a count", () => {
    expect(parsePaste(VALUES.slice(0, 29).join(",")).error).toMatch(/found 29/);
    expect(parsePaste(ROW73 + ",1").error).toMatch(/found 31/);
    expect(parsePaste("").error).toMatch(/found 0/);
  });
  it("turns non-numeric tokens into NaN instead of 0", () => {
    const parts = ROW73.split(","); parts[3] = "abc";
    const r = parsePaste(parts.join(","));
    expect(r.values).toHaveLength(30);
    expect(Number.isNaN(r.values![3])).toBe(true);
  });
});

describe("parseCsv", () => {
  it("reads a single line of 30 numbers", () => {
    expect(parseCsv(ROW73).values).toEqual(VALUES);
  });
  it("reads a raw wdbc.data row (id, diagnosis, 30 values)", () => {
    expect(parseCsv(`8510824,M,${ROW73}`).values).toEqual(VALUES);
  });
  it("reads a header row in any column order", () => {
    const order = [...FEATURE_NAMES].reverse();
    const csv = `${order.join(",")}\n${order.map((f) => VALUES[FEATURE_NAMES.indexOf(f)]).join(",")}`;
    expect(parseCsv(csv).values).toEqual(VALUES);
  });
  it("handles a UTF-8 BOM, CRLF line endings and quoted cells", () => {
    const csv = `﻿${FEATURE_NAMES.map((f) => `"${f}"`).join(",")}\r\n${VALUES.map((v) => `"${v}"`).join(",")}\r\n`;
    expect(parseCsv(csv).values).toEqual(VALUES);
  });
  it("reads 30 numbers spread over several lines", () => {
    expect(parseCsv(VALUES.join("\n")).values).toEqual(VALUES);
  });
  it("reports missing header columns", () => {
    const csv = `${FEATURE_NAMES.slice(1).join(",")}\n${VALUES.slice(1).join(",")}`;
    expect(parseCsv(csv).error).toMatch(/missing: radius_mean/);
  });
  it("reports a header without a data row", () => {
    expect(parseCsv(FEATURE_NAMES.join(",")).error).toMatch(/no data row/);
  });
  it("reports an empty file", () => {
    expect(parseCsv("  \n \n").error).toMatch(/empty/);
  });
  it("reports the wrong number of values", () => {
    expect(parseCsv("1,2,3").error).toMatch(/found 3/);
  });
  it("keeps empty header cells as NaN, never 0", () => {
    const vals = VALUES.map(String); vals[5] = "";
    const r = parseCsv(`${FEATURE_NAMES.join(",")}\n${vals.join(",")}`);
    expect(Number.isNaN(r.values![5])).toBe(true);
  });
});

describe("toNumber", () => {
  it("parses decimals, exponents and signs", () => {
    expect(toNumber("0.5")).toBe(0.5);
    expect(toNumber(".5")).toBe(0.5);
    expect(toNumber("1e-3")).toBe(0.001);
    expect(toNumber("-2")).toBe(-2);
  });
  it("rejects empty, text, hex and Infinity", () => {
    for (const s of ["", " ", "abc", "0x10", "Infinity", "1,5", undefined]) expect(Number.isNaN(toNumber(s))).toBe(true);
  });
});
