import assert from "node:assert/strict";
import test from "node:test";
import { normalizeTradingThreshold } from "../lib/trading-thresholds.ts";

test("trading thresholds normalize ratios to percentage points without changing percentages", () => {
  assert.equal(normalizeTradingThreshold({ value: 0.10, unit: "RATIO" }, "STOP_LOSS"), 10);
  assert.equal(normalizeTradingThreshold({ value: 0.15, unit: "RATIO" }, "TAKE_PROFIT"), 15);
  assert.equal(normalizeTradingThreshold({ value: 0.10, unit: "PERCENT" }, "STOP_LOSS"), 0.10);
});

test("trading thresholds reject zero and stop losses above one hundred percent", () => {
  assert.throws(() => normalizeTradingThreshold({ value: 0, unit: "PERCENT" }, "STOP_LOSS"));
  assert.throws(() => normalizeTradingThreshold({ value: 1.01, unit: "RATIO" }, "STOP_LOSS"));
});

test("trading thresholds reject non-finite values and unknown runtime units", () => {
  assert.throws(() => normalizeTradingThreshold({ value: Number.NaN, unit: "PERCENT" }, "TAKE_PROFIT"));
  assert.throws(() =>
    normalizeTradingThreshold(
      { value: 10, unit: "POINTS" } as unknown as Parameters<typeof normalizeTradingThreshold>[0],
      "TAKE_PROFIT"
    )
  );
});

test("trading thresholds return stable decimal results", () => {
  assert.equal(normalizeTradingThreshold({ value: 0.29, unit: "RATIO" }, "TAKE_PROFIT"), 29);
  assert.equal(normalizeTradingThreshold({ value: 0.123456789, unit: "RATIO" }, "TAKE_PROFIT"), 12.3456789);
});
