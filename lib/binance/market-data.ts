import { getBinanceConfig } from "@/lib/binance/config";
import { BinanceClientError } from "@/lib/binance/client";

const API_PATH = "/api/v3/ticker/24hr";
const REQUEST_TIMEOUT_MS = 10_000;
const SYMBOL_PATTERN = /^[A-Z0-9]{5,20}$/;

type FetchLike = typeof fetch;

export interface Binance24hrTicker {
  symbol: string;
  priceChangePercent: string;
  lastPrice: string;
  highPrice: string;
  lowPrice: string;
  volume: string;
  quoteVolume: string;
}

interface BinanceApiErrorBody {
  code?: number;
  msg?: string;
}

/**
 * Public, unsigned 24h ticker data — same "no HMAC needed" category as
 * lib/binance/client.ts's getPrice. Kept standalone (not added to
 * BinanceTestnetClient) so this file's diff never touches client.ts, which
 * is actively owned by someone else on the team.
 */
export async function get24hrTicker(symbol: string, fetchImpl: FetchLike = fetch): Promise<Binance24hrTicker> {
  const normalizedSymbol = normalizeSymbol(symbol);
  const config = getBinanceConfig();
  const url = `${config.baseUrl}${API_PATH}?symbol=${normalizedSymbol}`;

  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new BinanceClientError(
      "Binance Spot Testnet is unavailable due to a network error.",
      "NETWORK_ERROR"
    );
  }

  const body = await readJson(response);
  if (!response.ok) {
    const apiError = body && typeof body === "object" ? (body as BinanceApiErrorBody) : {};
    const message = typeof apiError.msg === "string" ? apiError.msg : "Binance rejected the request.";
    const category = response.status === 429 || response.status === 418
      ? "RATE_LIMIT"
      : message.toLowerCase().includes("invalid symbol")
        ? "INVALID_SYMBOL"
        : response.status >= 500
          ? "BINANCE_UNAVAILABLE"
          : "REQUEST_ERROR";
    throw new BinanceClientError(`Binance Testnet request failed: ${category}.`, category, apiError.code, response.status);
  }
  return body as Binance24hrTicker;
}

function normalizeSymbol(symbol: string): string {
  const normalized = symbol.trim().toUpperCase();
  if (!SYMBOL_PATTERN.test(normalized)) {
    throw new BinanceClientError("Symbol must contain only letters and numbers.", "INVALID_SYMBOL");
  }
  return normalized;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { msg: "Binance returned an invalid response." } satisfies BinanceApiErrorBody;
  }
}
