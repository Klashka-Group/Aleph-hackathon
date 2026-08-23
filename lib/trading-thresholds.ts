export type TradingThresholdInput = {
  value: number;
  unit: "PERCENT" | "RATIO";
};

export function normalizeTradingThreshold(
  input: TradingThresholdInput,
  kind: "STOP_LOSS" | "TAKE_PROFIT"
): number {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Trading threshold must be an object.");
  }
  if (typeof input.value !== "number" || !Number.isFinite(input.value) || input.value <= 0) {
    throw new Error("Trading threshold value must be a finite number greater than zero.");
  }
  if (input.unit !== "PERCENT" && input.unit !== "RATIO") {
    throw new Error('Trading threshold unit must be "PERCENT" or "RATIO".');
  }

  const normalized = input.unit === "RATIO"
    ? Number((input.value * 100).toPrecision(15))
    : input.value;
  if (kind === "STOP_LOSS" && normalized > 100) {
    throw new Error("Stop-loss threshold cannot exceed 100 percent.");
  }
  return normalized;
}
