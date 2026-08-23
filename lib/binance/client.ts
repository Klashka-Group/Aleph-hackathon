import { createHmac } from "node:crypto";
import { getBinanceConfig, type BinanceConfig } from "@/lib/binance/config";

const API_PREFIX = "/api/v3";
const DEFAULT_RECV_WINDOW = 5_000;
const TIME_SYNC_TTL_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RECENT_TRADES = 50;

type FetchLike = typeof fetch;

export interface BinancePrice {
  symbol: string;
  price: string;
}

export interface BinanceBalance {
  asset: string;
  free: string;
  locked: string;
}

export interface BinanceAccount {
  makerCommission?: number;
  takerCommission?: number;
  buyerCommission?: number;
  sellerCommission?: number;
  canTrade?: boolean;
  canWithdraw?: boolean;
  canDeposit?: boolean;
  updateTime?: number;
  accountType?: string;
  balances: BinanceBalance[];
}

export interface BinanceOrder {
  symbol: string;
  orderId: number;
  clientOrderId: string;
  transactTime?: number;
  price: string;
  origQty: string;
  executedQty: string;
  cummulativeQuoteQty?: string;
  status: string;
  timeInForce?: string;
  type: string;
  side: "BUY" | "SELL";
  fills?: BinanceFill[];
}

export interface BinanceFill {
  price: string;
  qty: string;
  commission: string;
  commissionAsset: string;
}

export interface BinanceTrade {
  id: number;
  orderId: number;
  price: string;
  qty: string;
  quoteQty: string;
  commission: string;
  commissionAsset: string;
  time: number;
  isBuyer: boolean;
  isMaker: boolean;
}

export interface BinanceSymbolFilter {
  filterType: string;
  minQty?: string;
  maxQty?: string;
  stepSize?: string;
  minNotional?: string;
  applyToMarket?: boolean;
  notional?: string;
  minPrice?: string;
  maxPrice?: string;
  tickSize?: string;
}

export interface BinanceSymbolInfo {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  filters: BinanceSymbolFilter[];
}

export interface BinanceExchangeInfo {
  symbols: BinanceSymbolInfo[];
}

export type BinanceErrorCategory =
  | "INVALID_API_KEY"
  | "INVALID_SIGNATURE"
  | "TIMESTAMP_ERROR"
  | "INSUFFICIENT_BALANCE"
  | "INVALID_SYMBOL"
  | "INVALID_QUANTITY"
  | "MINIMUM_NOTIONAL"
  | "ORDER_REJECTED"
  | "RATE_LIMIT"
  | "BINANCE_UNAVAILABLE"
  | "NETWORK_ERROR"
  | "REQUEST_ERROR";

export class BinanceClientError extends Error {
  constructor(
    message: string,
    public readonly category: BinanceErrorCategory,
    public readonly binanceCode?: number,
    public readonly httpStatus?: number
  ) {
    super(message);
    this.name = "BinanceClientError";
  }
}

interface BinanceApiErrorBody {
  code?: number;
  msg?: string;
}

interface BinanceRequestOptions {
  method?: "GET" | "POST" | "DELETE";
  params?: Record<string, string | number | undefined>;
  signed?: boolean;
}

/**
 * Server-only Binance Spot Testnet REST client. All Binance HTTP traffic is
 * kept here so agents, tools, and route handlers never construct requests or
 * signatures directly.
 */
export class BinanceTestnetClient {
  private readonly fetchImpl: FetchLike;
  private readonly recvWindow: number;
  private serverTimeOffsetMs: number | null = null;
  private timeSyncedAt = 0;

  constructor(options: {
    config?: BinanceConfig;
    fetchImpl?: FetchLike;
    recvWindow?: number;
  } = {}) {
    this.config = options.config ? validateClientConfig(options.config) : undefined;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.recvWindow = options.recvWindow ?? DEFAULT_RECV_WINDOW;
    if (!Number.isInteger(this.recvWindow) || this.recvWindow <= 0 || this.recvWindow > 60_000) {
      throw new Error("Binance recvWindow must be a positive integer no greater than 60000.");
    }
  }

  private readonly config?: BinanceConfig;

  async getPrice(symbol: string): Promise<BinancePrice> {
    return this.request<BinancePrice>("/ticker/price", {
      params: { symbol: normalizeSymbol(symbol) },
    });
  }

  async getExchangeInfo(symbol?: string): Promise<BinanceExchangeInfo> {
    const response = await this.request<BinanceExchangeInfo>("/exchangeInfo", {
      params: symbol ? { symbol: normalizeSymbol(symbol) } : undefined,
    });
    return response;
  }

  async getAccount(): Promise<BinanceAccount> {
    return this.request<BinanceAccount>("/account", { signed: true });
  }

  async getBalances(): Promise<BinanceBalance[]> {
    const account = await this.getAccount();
    return account.balances.filter((balance) => isPositiveDecimal(balance.free) || isPositiveDecimal(balance.locked));
  }

  async placeMarketBuy(symbol: string, quoteAmount: string | number): Promise<BinanceOrder> {
    const normalizedSymbol = normalizeSymbol(symbol);
    const quoteOrderQty = normalizePositiveDecimal(quoteAmount, "quoteAmount");
    const symbolInfo = await this.requireTradableSymbol(normalizedSymbol);
    validateMarketNotional(symbolInfo, quoteOrderQty);
    return this.request<BinanceOrder>("/order", {
      method: "POST",
      signed: true,
      params: {
        symbol: normalizedSymbol,
        side: "BUY",
        type: "MARKET",
        quoteOrderQty,
      },
    });
  }

  async placeMarketSell(symbol: string, quantity: string | number): Promise<BinanceOrder> {
    const normalizedSymbol = normalizeSymbol(symbol);
    const normalizedQuantity = normalizePositiveDecimal(quantity, "quantity");
    const symbolInfo = await this.requireTradableSymbol(normalizedSymbol);
    validateQuantity(symbolInfo, normalizedQuantity);
    const balances = await this.getAccount();
    const available = balances.balances.find((balance) => balance.asset === symbolInfo.baseAsset);
    if (!available || compareDecimals(available.free, normalizedQuantity) < 0) {
      throw new BinanceClientError(
        "Insufficient available balance for this Testnet sell.",
        "INSUFFICIENT_BALANCE"
      );
    }
    return this.request<BinanceOrder>("/order", {
      method: "POST",
      signed: true,
      params: {
        symbol: normalizedSymbol,
        side: "SELL",
        type: "MARKET",
        quantity: normalizedQuantity,
      },
    });
  }

  async getOrder(symbol: string, orderId: string | number): Promise<BinanceOrder> {
    const normalizedSymbol = normalizeSymbol(symbol);
    if (!/^\d+$/.test(String(orderId)) || Number(orderId) <= 0) {
      throw new Error("orderId must be a positive integer.");
    }
    return this.request<BinanceOrder>("/order", {
      signed: true,
      params: { symbol: normalizedSymbol, orderId: String(orderId) },
    });
  }

  async getOpenOrders(symbol?: string): Promise<BinanceOrder[]> {
    return this.request<BinanceOrder[]>("/openOrders", {
      signed: true,
      params: symbol ? { symbol: normalizeSymbol(symbol) } : undefined,
    });
  }

  async getRecentTrades(symbol: string): Promise<BinanceTrade[]> {
    return this.request<BinanceTrade[]>("/myTrades", {
      signed: true,
      params: { symbol: normalizeSymbol(symbol), limit: MAX_RECENT_TRADES },
    });
  }

  private async requireTradableSymbol(symbol: string): Promise<BinanceSymbolInfo> {
    const exchangeInfo = await this.getExchangeInfo(symbol);
    const symbolInfo = exchangeInfo.symbols.find((entry) => entry.symbol === symbol);
    if (!symbolInfo || symbolInfo.status !== "TRADING") {
      throw new BinanceClientError("The requested Testnet symbol is not tradable.", "INVALID_SYMBOL");
    }
    return symbolInfo;
  }

  private async request<T>(path: string, options: BinanceRequestOptions = {}): Promise<T> {
    const config = this.config ?? getBinanceConfig({ requireCredentials: options.signed });
    if (options.signed && (!config.apiKey || !config.apiSecret)) {
      throw new BinanceClientError(
        "Binance Testnet credentials are not configured.",
        "INVALID_API_KEY"
      );
    }

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(options.params ?? {})) {
      if (value !== undefined) params.set(key, String(value));
    }

    if (options.signed) {
      const timestamp = await this.getSynchronizedTimestamp(config);
      params.set("timestamp", String(timestamp));
      params.set("recvWindow", String(this.recvWindow));
      const query = params.toString();
      params.set("signature", createHmac("sha256", config.apiSecret!).update(query).digest("hex"));
    }

    const query = params.toString();
    const url = `${config.baseUrl}${API_PREFIX}${path}${query ? `?${query}` : ""}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.signed) headers["X-MBX-APIKEY"] = config.apiKey!;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: options.method ?? "GET",
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new BinanceClientError(
        "Binance Spot Testnet is unavailable due to a network error.",
        "NETWORK_ERROR"
      );
    }

    const body = await readJson(response);
    if (!response.ok) throw normalizeBinanceError(response.status, body);
    return body as T;
  }

  private async getSynchronizedTimestamp(config: BinanceConfig): Promise<number> {
    if (this.serverTimeOffsetMs === null || Date.now() - this.timeSyncedAt > TIME_SYNC_TTL_MS) {
      const response = await this.request<{ serverTime: number }>("/time", { signed: false });
      this.serverTimeOffsetMs = response.serverTime - Date.now();
      this.timeSyncedAt = Date.now();
    }
    void config;
    return Date.now() + this.serverTimeOffsetMs;
  }
}

function validateClientConfig(config: BinanceConfig): BinanceConfig {
  if (config.tradingMode !== "testnet") {
    throw new Error('Binance trading is disabled: tradingMode must be exactly "testnet".');
  }
  const parsed = new URL(config.baseUrl);
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "testnet.binance.vision" ||
    (parsed.pathname !== "" && parsed.pathname !== "/") ||
    parsed.search ||
    parsed.hash ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error("Binance Mainnet and arbitrary Binance endpoints are not allowed.");
  }
  return { ...config, baseUrl: "https://testnet.binance.vision" };
}

function normalizeSymbol(symbol: string): string {
  if (typeof symbol !== "string" || !/^[A-Z0-9]{5,20}$/.test(symbol.toUpperCase())) {
    throw new BinanceClientError("Symbol must contain only letters and numbers.", "INVALID_SYMBOL");
  }
  return symbol.toUpperCase();
}

function normalizePositiveDecimal(value: string | number, name: string): string {
  const normalized = String(value).trim();
  if (!/^\d+(?:\.\d+)?$/.test(normalized) || Number(normalized) <= 0) {
    throw new BinanceClientError(`${name} must be greater than zero.`, "INVALID_QUANTITY");
  }
  return normalized;
}

function isPositiveDecimal(value: string): boolean {
  return /^\d+(?:\.\d+)?$/.test(value) && Number(value) > 0;
}

function compareDecimals(left: string, right: string): number {
  const [leftWhole, leftFraction = ""] = left.split(".");
  const [rightWhole, rightFraction = ""] = right.split(".");
  const wholeComparison = leftWhole.padStart(30, "0").localeCompare(rightWhole.padStart(30, "0"));
  if (wholeComparison !== 0) return wholeComparison;
  return leftFraction.padEnd(30, "0").localeCompare(rightFraction.padEnd(30, "0"));
}

function validateMarketNotional(symbol: BinanceSymbolInfo, quoteOrderQty: string): void {
  const filter = symbol.filters.find((entry) => entry.filterType === "NOTIONAL" || entry.filterType === "MIN_NOTIONAL");
  const minimum = filter?.minNotional ?? filter?.notional;
  if (minimum && compareDecimals(quoteOrderQty, minimum) < 0) {
    throw new BinanceClientError(
      "The Testnet order is below Binance's minimum notional.",
      "MINIMUM_NOTIONAL"
    );
  }
}

function validateQuantity(symbol: BinanceSymbolInfo, quantity: string): void {
  const filter = symbol.filters.find(
    (entry) => entry.filterType === "MARKET_LOT_SIZE" || entry.filterType === "LOT_SIZE"
  );
  if (!filter) return;
  if (filter.minQty && compareDecimals(quantity, filter.minQty) < 0) {
    throw new BinanceClientError("The Testnet sell quantity is below the symbol minimum.", "INVALID_QUANTITY");
  }
  if (filter.maxQty && compareDecimals(quantity, filter.maxQty) > 0) {
    throw new BinanceClientError("The Testnet sell quantity exceeds the symbol maximum.", "INVALID_QUANTITY");
  }
  if (filter.stepSize && !isStepAligned(quantity, filter.stepSize)) {
    throw new BinanceClientError("The Testnet sell quantity does not match the symbol step size.", "INVALID_QUANTITY");
  }
}

function isStepAligned(value: string, step: string): boolean {
  const decimals = Math.max(fractionDigits(value), fractionDigits(step));
  const valueUnits = BigInt(value.replace(".", "").padEnd(decimals + integerDigits(value), "0"));
  const stepUnits = BigInt(step.replace(".", "").padEnd(decimals + integerDigits(step), "0"));
  return stepUnits > 0n && valueUnits % stepUnits === 0n;
}

function fractionDigits(value: string): number {
  return value.split(".")[1]?.length ?? 0;
}

function integerDigits(value: string): number {
  return value.split(".")[0].length;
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

function normalizeBinanceError(status: number, body: unknown): BinanceClientError {
  const apiError = body && typeof body === "object" ? (body as BinanceApiErrorBody) : {};
  const code = typeof apiError.code === "number" ? apiError.code : undefined;
  const message = typeof apiError.msg === "string" ? apiError.msg : "Binance rejected the request.";
  const lower = message.toLowerCase();
  let category: BinanceErrorCategory = "REQUEST_ERROR";

  if (status === 429 || status === 418) category = "RATE_LIMIT";
  else if (status >= 500) category = "BINANCE_UNAVAILABLE";
  else if (code === -2014 || code === -2015 || lower.includes("api-key")) category = "INVALID_API_KEY";
  else if (code === -1022 || lower.includes("signature")) category = "INVALID_SIGNATURE";
  else if (code === -1021 || lower.includes("timestamp")) category = "TIMESTAMP_ERROR";
  else if (code === -2010 || lower.includes("insufficient balance")) category = "INSUFFICIENT_BALANCE";
  else if (code === -1121 || lower.includes("invalid symbol")) category = "INVALID_SYMBOL";
  else if (code === -1013 && lower.includes("notional")) category = "MINIMUM_NOTIONAL";
  else if (code === -1013 || lower.includes("quantity") || lower.includes("lot size")) category = "INVALID_QUANTITY";
  else if (status >= 400) category = "ORDER_REJECTED";

  return new BinanceClientError(`Binance Testnet request failed: ${category}.`, category, code, status);
}
