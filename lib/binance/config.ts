const BINANCE_TESTNET_HOST = "testnet.binance.vision";
const BINANCE_TESTNET_DEFAULT_BASE_URL = `https://${BINANCE_TESTNET_HOST}`;

export const BINANCE_TESTNET_MODE = "testnet" as const;
export const DEFAULT_BINANCE_MAX_TRADE_USDT = "100";
export const DEFAULT_BINANCE_ALLOWED_SYMBOLS = [
  "BTCUSDT",
  "ETHUSDT",
  "BNBUSDT",
  "SOLUSDT",
] as const;

export interface BinanceConfig {
  apiKey?: string;
  apiSecret?: string;
  baseUrl: string;
  tradingMode: "testnet";
  maxTradeUsdt: string;
  allowedSymbols: string[];
  runIntegrationTests: boolean;
}

/**
 * Reads and validates the server-only Binance configuration.
 *
 * The exact host check is intentional: this integration is a demo-only
 * Binance Spot Testnet adapter and must never accept an arbitrary Binance
 * endpoint or a Mainnet URL from configuration.
 */
export function getBinanceConfig(options: { requireCredentials?: boolean } = {}): BinanceConfig {
  const tradingMode = process.env.BINANCE_TRADING_MODE;
  if (tradingMode !== BINANCE_TESTNET_MODE) {
    throw new Error(
      'Binance trading is disabled: BINANCE_TRADING_MODE must be exactly "testnet".'
    );
  }

  const baseUrl = normalizeAndValidateBaseUrl(process.env.BINANCE_TESTNET_BASE_URL);
  const apiKey = nonEmptyEnv("BINANCE_TESTNET_API_KEY");
  const apiSecret = nonEmptyEnv("BINANCE_TESTNET_API_SECRET");

  if (options.requireCredentials && (!apiKey || !apiSecret)) {
    throw new Error(
      "Binance Testnet API credentials are required for private operations."
    );
  }
  if ((apiKey && !apiSecret) || (!apiKey && apiSecret)) {
    throw new Error(
      "BINANCE_TESTNET_API_KEY and BINANCE_TESTNET_API_SECRET must be configured together."
    );
  }

  return {
    apiKey,
    apiSecret,
    baseUrl,
    tradingMode: BINANCE_TESTNET_MODE,
    maxTradeUsdt: process.env.BINANCE_MAX_TRADE_USDT?.trim() || DEFAULT_BINANCE_MAX_TRADE_USDT,
    allowedSymbols: parseAllowedSymbols(process.env.BINANCE_ALLOWED_SYMBOLS),
    runIntegrationTests: process.env.RUN_BINANCE_TESTNET_INTEGRATION_TESTS === "true",
  };
}

function normalizeAndValidateBaseUrl(value: string | undefined): string {
  const configured = value?.trim() || BINANCE_TESTNET_DEFAULT_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error("BINANCE_TESTNET_BASE_URL must be a valid HTTPS Binance Spot Testnet URL.");
  }

  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== BINANCE_TESTNET_HOST ||
    (parsed.pathname !== "" && parsed.pathname !== "/") ||
    parsed.search ||
    parsed.hash ||
    parsed.username ||
    parsed.password
  ) {
    if (parsed.hostname === "api.binance.com" || parsed.hostname.endsWith(".binance.com")) {
      throw new Error("Binance Mainnet is not allowed; use https://testnet.binance.vision.");
    }
    throw new Error(
      "BINANCE_TESTNET_BASE_URL must be exactly https://testnet.binance.vision."
    );
  }

  return BINANCE_TESTNET_DEFAULT_BASE_URL;
}

function nonEmptyEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

function parseAllowedSymbols(value: string | undefined): string[] {
  const symbols = (value?.split(",") ?? [...DEFAULT_BINANCE_ALLOWED_SYMBOLS])
    .map((symbol) => symbol.trim().toUpperCase())
    .filter(Boolean);
  return [...new Set(symbols)];
}
