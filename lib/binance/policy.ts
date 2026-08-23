import { getBinanceConfig } from "@/lib/binance/config";

export const BINANCE_ACTION_POLICY = {
  GET_MARKET_DATA: true,
  CHECK_BALANCES: true,
  BUY: true,
  SELL: true,
  WITHDRAW: false,
  MAINNET_TRADING: false,
  MARGIN: false,
  FUTURES: false,
  LEVERAGE: false,
} as const;

export type BinanceTradingAction = keyof typeof BINANCE_ACTION_POLICY;
export type BinanceTradeSide = "BUY" | "SELL";

export interface BinanceTradeIntent {
  action: "BUY" | "SELL";
  symbol: string;
  tradeValueUsdt: string;
}

export interface BinancePolicyApproval {
  allowed: true;
  action: "BUY" | "SELL";
  symbol: string;
  tradeValueUsdt: string;
  maxTradeUsdt: string;
  environment: "TESTNET";
}

export interface BinancePolicyRejection {
  allowed: false;
  code: "POLICY_REJECTED";
  reason: string;
}

export type BinancePolicyResult = BinancePolicyApproval | BinancePolicyRejection;

export class BinancePolicyError extends Error {
  readonly code = "POLICY_REJECTED" as const;

  constructor(public readonly reason: string) {
    super(`Binance Testnet policy rejected the trade: ${reason}`);
    this.name = "BinancePolicyError";
  }
}

/**
 * Deterministic, server-side policy for every Binance trade intent. The LLM
 * may propose an intent, but it cannot change this allowlist or limit.
 */
export function evaluateBinanceTradePolicy(intent: BinanceTradeIntent): BinancePolicyResult {
  try {
    const config = getBinanceConfig();
    const symbol = normalizeSymbol(intent.symbol);
    if (!config.allowedSymbols.includes(symbol)) {
      return rejected(`Symbol ${symbol} is not in the Binance Testnet allowlist.`);
    }
    if (!BINANCE_ACTION_POLICY[intent.action]) {
      return rejected(`${intent.action} is disabled by the Binance Testnet policy.`);
    }

    const tradeValueUsdt = normalizePositiveDecimal(intent.tradeValueUsdt, "Trade value");
    const maxTradeUsdt = normalizePositiveDecimal(config.maxTradeUsdt, "BINANCE_MAX_TRADE_USDT");
    if (compareDecimals(tradeValueUsdt, maxTradeUsdt) > 0) {
      return rejected(
        `Trade value ${tradeValueUsdt} USDT exceeds the configured maximum of ${maxTradeUsdt} USDT.`
      );
    }

    return {
      allowed: true,
      action: intent.action,
      symbol,
      tradeValueUsdt,
      maxTradeUsdt,
      environment: "TESTNET",
    };
  } catch (error) {
    return rejected(error instanceof Error ? error.message : "Invalid Binance Testnet policy configuration.");
  }
}

/** Enforces the result immediately before any order is submitted. */
export function assertBinanceTradePolicy(intent: BinanceTradeIntent): BinancePolicyApproval {
  const result = evaluateBinanceTradePolicy(intent);
  if (!result.allowed) throw new BinancePolicyError(result.reason);
  return result;
}

export function assertBinanceActionAllowed(action: BinanceTradingAction): void {
  if (!BINANCE_ACTION_POLICY[action]) {
    throw new BinancePolicyError(`${action} is disabled for this demo.`);
  }
}

function rejected(reason: string): BinancePolicyRejection {
  return { allowed: false, code: "POLICY_REJECTED", reason };
}

function normalizeSymbol(value: string): string {
  const symbol = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{5,20}$/.test(symbol)) throw new Error("Symbol is invalid.");
  return symbol;
}

function normalizePositiveDecimal(value: string, label: string): string {
  const normalized = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(normalized) || isZero(normalized)) {
    throw new Error(`${label} must be a positive decimal.`);
  }
  return stripTrailingZeros(normalized);
}

function isZero(value: string): boolean {
  return /^0+(?:\.0+)?$/.test(value);
}

function stripTrailingZeros(value: string): string {
  const [whole, fraction = ""] = value.split(".");
  const normalizedWhole = whole.replace(/^0+(?=\d)/, "") || "0";
  const normalizedFraction = fraction.replace(/0+$/, "");
  return normalizedFraction ? `${normalizedWhole}.${normalizedFraction}` : normalizedWhole;
}

function compareDecimals(left: string, right: string): number {
  const [leftWhole, leftFraction = ""] = left.split(".");
  const [rightWhole, rightFraction = ""] = right.split(".");
  const whole = leftWhole.padStart(40, "0").localeCompare(rightWhole.padStart(40, "0"));
  if (whole !== 0) return whole;
  return leftFraction.padEnd(40, "0").localeCompare(rightFraction.padEnd(40, "0"));
}
