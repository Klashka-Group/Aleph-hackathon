import type Anthropic from "@anthropic-ai/sdk";
import { BinanceClientError, BinanceTestnetClient } from "@/lib/binance/client";
import { BinancePolicyError, evaluateBinanceTradePolicy } from "@/lib/binance/policy";
import { get24hrTicker } from "@/lib/binance/market-data";
import {
  cancelPositionWatch,
  createPositionWatch,
  listPositionWatches,
} from "@/lib/binance/position-watches";
import { ensureWatcherStarted } from "@/lib/binance/position-watcher";
import { updateTradingDefaults } from "@/lib/dashboard-data";
import { getSupabaseClient } from "@/lib/supabase-client";
import {
  normalizeTradingThreshold,
  type TradingThresholdInput,
} from "@/lib/trading-thresholds";
import { toBaseUnits } from "@/lib/wdk-client";
import { evaluatePaymentPolicy } from "@/lib/payment-policy";
import { getDailySpending } from "@/lib/guardrails";
import { getUsdtBalance, sendUsdtPayment } from "@/lib/wallet";
import { makeX402Request, retryX402Payment } from "@/lib/x402/service";
import { amountsEqual } from "@/lib/x402/parser";
import type { X402RequestMethod } from "@/lib/x402/types";

/**
 * Dispatches the agent tools to real wallet/policy/
 * x402 logic. Never throws — every error becomes an `is_error` tool_result
 * fed back to the model, per lib/system-prompt.ts's guidance, so a policy
 * rejection or a flaky upstream API keeps the task loop alive instead of
 * crashing it.
 */

const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const DECIMAL_AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const USDT_DECIMALS = Number(process.env.USDT_DECIMALS ?? "6");

export interface PendingX402Requirement {
  requirementId: string;
  amount: string;
  recipient: string;
  domain: string;
  createdAt: string;
  paymentTxHash?: string;
}

/** One per task run. Tracks unpaid x402 requirements per URL so make_http_request can transparently retry after payment. */
export interface AgentExecutionContext {
  agentId: string;
  taskId: string;
  allowedOrigin?: string;
  pendingX402: Map<string, PendingX402Requirement>;
}

export function createExecutionContext(
  agentId: string,
  taskId: string,
  allowedOrigin?: string
): AgentExecutionContext {
  return { agentId, taskId, allowedOrigin, pendingX402: new Map() };
}

export interface ToolDispatchResult {
  result: Anthropic.ToolResultBlockParam;
  haltReason?: "AWAITING_APPROVAL";
  approvalInfo?: { transactionId: string; approvalId: string };
}

export interface AgentToolDependencies {
  getSupabaseClient: typeof getSupabaseClient;
  evaluatePaymentPolicy: typeof evaluatePaymentPolicy;
  getDailySpending: typeof getDailySpending;
  getUsdtBalance: typeof getUsdtBalance;
  sendUsdtPayment: typeof sendUsdtPayment;
  makeX402Request: typeof makeX402Request;
  retryX402Payment: typeof retryX402Payment;
}

const defaultDependencies: AgentToolDependencies = {
  getSupabaseClient,
  evaluatePaymentPolicy,
  getDailySpending,
  getUsdtBalance,
  sendUsdtPayment,
  makeX402Request,
  retryX402Payment,
};

export async function dispatchToolCall(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies = defaultDependencies
): Promise<ToolDispatchResult> {
  try {
    switch (toolUse.name) {
      case "get_crypto_price":
        return await handleGetCryptoPrice(toolUse, context, dependencies);
      case "get_testnet_balance":
        return await handleGetTestnetBalance(toolUse, context, dependencies);
      case "get_testnet_portfolio":
        return await handleGetTestnetPortfolio(toolUse, context, dependencies);
      case "buy_crypto_testnet":
        return await handleBuyCryptoTestnet(toolUse, context, dependencies);
      case "sell_crypto_testnet":
        return await handleSellCryptoTestnet(toolUse, context, dependencies);
      case "get_testnet_orders":
        return await handleGetTestnetOrders(toolUse, context, dependencies);
      case "save_trading_preferences":
        return await handleSaveTradingPreferences(toolUse, context, dependencies);
      case "set_stop_loss_take_profit":
        return await handleSetStopLossTakeProfit(toolUse, context, dependencies);
      case "cancel_position_watch":
        return await handleCancelPositionWatch(toolUse, context, dependencies);
      case "get_position_watches":
        return await handleGetPositionWatches(toolUse, context);
      case "get_market_overview":
        return await handleGetMarketOverview(toolUse, context, dependencies);
      case "get_wallet_balance":
        return await handleGetWalletBalance(toolUse, context, dependencies);
      case "check_policy":
        return await handleCheckPolicy(toolUse, context, dependencies);
      case "send_payment":
        return await handleSendPayment(toolUse, context, dependencies);
      case "make_http_request":
        return await handleMakeHttpRequest(toolUse, context, dependencies);
      case "log_event":
        return await handleLogEvent(toolUse, context, dependencies);
      case "get_task_context":
        return await handleGetTaskContext(toolUse, context, dependencies);
      default:
        return { result: toolResult(toolUse.id, `Unknown tool: ${toolUse.name}`, true) };
    }
  } catch (error) {
    return { result: toolResult(toolUse.id, formatToolError(error), true) };
  }
}

function toolResult(toolUseId: string, content: string, isError = false): Anthropic.ToolResultBlockParam {
  return { type: "tool_result", tool_use_id: toolUseId, content, is_error: isError };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Tool input must be an object.");
  }
  return value as Record<string, unknown>;
}

function requireString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`"${key}" is required and must be a non-empty string.`);
  }
  return value;
}

function optionalString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error(`"${key}" must be a string.`);
  return value;
}

function requireTestnetSymbol(record: Record<string, unknown>): string {
  const symbol = requireString(record, "symbol").toUpperCase();
  if (!["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"].includes(symbol)) {
    throw new BinancePolicyError("Symbol is not in the configured Testnet tool allowlist.");
  }
  return symbol;
}

function requirePositiveNumber(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`"${key}" must be a number greater than zero.`);
  }
  return String(value);
}

function testnetResult(data: Record<string, unknown>): string {
  return JSON.stringify({ environment: "Binance Spot Testnet", noRealFunds: true, ...data });
}

function formatToolError(error: unknown): string {
  if (error instanceof BinancePolicyError) {
    return JSON.stringify({ code: error.code, reason: error.reason, environment: "Binance Spot Testnet" });
  }
  if (error instanceof BinanceClientError) {
    return JSON.stringify({ code: error.category, reason: error.message, environment: "Binance Spot Testnet" });
  }
  return error instanceof Error ? error.message : "The requested tool could not be completed.";
}

async function logBinanceEvent(
  context: AgentExecutionContext,
  eventType: string,
  details: Record<string, unknown>,
  dependencies: AgentToolDependencies
): Promise<void> {
  await logEvent(context.agentId, context.taskId, eventType, {
    environment: "Binance Spot Testnet",
    ...details,
  }, dependencies);
}

async function handleGetCryptoPrice(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const symbol = requireTestnetSymbol(input);
  const price = await new BinanceTestnetClient().getPrice(symbol);
  await logBinanceEvent(context, "market_data_checked", { symbol, price: price.price }, dependencies);
  return { result: toolResult(toolUse.id, testnetResult({ type: "MARKET_DATA", ...price })) };
}

async function handleGetTestnetBalance(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const balances = await new BinanceTestnetClient().getBalances();
  await logBinanceEvent(context, "testnet_balance_checked", { assetCount: balances.length }, dependencies);
  return { result: toolResult(toolUse.id, testnetResult({ type: "BALANCES", balances })) };
}

async function handleGetTestnetPortfolio(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const balances = await new BinanceTestnetClient().getBalances();
  await logBinanceEvent(context, "testnet_portfolio_checked", { assetCount: balances.length }, dependencies);
  return {
    result: toolResult(
      toolUse.id,
      testnetResult({
        type: "PORTFOLIO",
        title: "Binance Spot Testnet Portfolio",
        balances,
        disclosure: "No real funds are involved.",
      })
    ),
  };
}

async function handleBuyCryptoTestnet(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  normalizedTradingThresholds(input);
  const symbol = requireTestnetSymbol(input);
  const amountUSDT = requirePositiveNumber(input, "amountUSDT");
  return executeTestnetTrade(toolUse, context, {
    action: "BUY",
    symbol,
    tradeValueUsdt: amountUSDT,
    submit: (client) => client.placeMarketBuy(symbol, amountUSDT),
    dependencies,
  });
}

async function handleSellCryptoTestnet(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const symbol = requireTestnetSymbol(input);
  const quantity = requirePositiveNumber(input, "quantity");
  const client = new BinanceTestnetClient();
  const price = await client.getPrice(symbol);
  const tradeValueUsdt = multiplyDecimalStrings(quantity, price.price);
  return executeTestnetTrade(toolUse, context, {
    action: "SELL",
    symbol,
    tradeValueUsdt,
    submit: (testnetClient) => testnetClient.placeMarketSell(symbol, quantity),
    estimate: { quantity, referencePrice: price.price, estimatedValueUSDT: tradeValueUsdt },
    dependencies,
  });
}

async function executeTestnetTrade(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  input: {
    action: "BUY" | "SELL";
    symbol: string;
    tradeValueUsdt: string;
    submit: (client: BinanceTestnetClient) => Promise<import("@/lib/binance/client").BinanceOrder>;
    estimate?: Record<string, string>;
    dependencies: AgentToolDependencies;
  }
): Promise<ToolDispatchResult> {
  await logBinanceEvent(context, "trade_requested", {
    action: input.action,
    symbol: input.symbol,
    tradeValueUSDT: input.tradeValueUsdt,
    ...input.estimate,
  }, input.dependencies);
  const policy = evaluateBinanceTradePolicy({
    action: input.action,
    symbol: input.symbol,
    tradeValueUsdt: input.tradeValueUsdt,
  });
  if (!policy.allowed) {
    await logBinanceEvent(context, "trade_policy_rejected", {
      action: input.action,
      symbol: input.symbol,
      tradeValueUSDT: input.tradeValueUsdt,
      reason: policy.reason,
    }, input.dependencies);
    return {
      result: toolResult(
        toolUse.id,
        JSON.stringify({ code: policy.code, reason: policy.reason, environment: "Binance Spot Testnet" }),
        true
      ),
    };
  }
  await logBinanceEvent(context, "trade_policy_approved", { ...policy }, input.dependencies);

  try {
    const order = await input.submit(new BinanceTestnetClient());
    await logBinanceEvent(context, "trade_submitted", {
      action: input.action,
      symbol: order.symbol,
      orderId: order.orderId,
      status: order.status,
    }, input.dependencies);
    if (order.status === "FILLED") {
      await logBinanceEvent(context, "trade_filled", {
        action: input.action,
        symbol: order.symbol,
        orderId: order.orderId,
        executedQty: order.executedQty,
        quoteQty: order.cummulativeQuoteQty,
      }, input.dependencies);
    }
    return {
      result: toolResult(
        toolUse.id,
        testnetResult({
          type: "TESTNET_TRADE_EXECUTED",
          action: input.action,
          symbol: order.symbol,
          orderId: order.orderId,
          orderStatus: order.status,
          filledQuantity: order.executedQty,
          spentOrReceivedUSDT: order.cummulativeQuoteQty ?? input.tradeValueUsdt,
          pair: order.symbol,
        })
      ),
    };
  } catch (error) {
    await logBinanceEvent(context, "trade_failed", {
      action: input.action,
      symbol: input.symbol,
      reason: formatToolError(error),
    }, input.dependencies).catch(() => undefined);
    return { result: toolResult(toolUse.id, formatToolError(error), true) };
  }
}

async function handleGetTestnetOrders(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const symbolValue = input.symbol;
  const symbol = symbolValue === undefined ? undefined : requireTestnetSymbol(input);
  const orderId = optionalString(input, "orderId");
  const client = new BinanceTestnetClient();
  if (orderId && !symbol) throw new Error('"symbol" is required when "orderId" is provided.');
  if (orderId) {
    const order = await client.getOrder(symbol!, orderId);
    await logBinanceEvent(context, "testnet_order_checked", { symbol, orderId }, dependencies);
    return { result: toolResult(toolUse.id, testnetResult({ type: "ORDER", order })) };
  }
  const openOrders = await client.getOpenOrders(symbol);
  const recentTrades = symbol ? await client.getRecentTrades(symbol) : undefined;
  await logBinanceEvent(context, "testnet_orders_checked", { symbol, openOrderCount: openOrders.length }, dependencies);
  return { result: toolResult(toolUse.id, testnetResult({ type: "ORDERS", openOrders, recentTrades })) };
}

const MARKET_OVERVIEW_SYMBOLS = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"] as const;

function optionalTradingThreshold(
  record: Record<string, unknown>,
  key: string,
  kind: "STOP_LOSS" | "TAKE_PROFIT"
): number | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  return normalizeTradingThreshold(value as TradingThresholdInput, kind);
}

function optionalTradingSymbols(record: Record<string, unknown>): string[] | undefined {
  const value = record.symbols;
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error('"symbols" must be an array.');

  const symbols = value.map((entry) => {
    if (typeof entry !== "string") throw new Error('"symbols" entries must be strings.');
    const symbol = entry.toUpperCase();
    if (!MARKET_OVERVIEW_SYMBOLS.includes(symbol as (typeof MARKET_OVERVIEW_SYMBOLS)[number])) {
      throw new BinancePolicyError("Symbol is not in the configured Testnet tool allowlist.");
    }
    return symbol;
  });
  return [...new Set(symbols)];
}

function normalizedTradingThresholds(input: Record<string, unknown>): {
  stopLossPct?: number;
  takeProfitPct?: number;
} {
  return {
    stopLossPct: optionalTradingThreshold(input, "stopLoss", "STOP_LOSS"),
    takeProfitPct: optionalTradingThreshold(input, "takeProfit", "TAKE_PROFIT"),
  };
}

function canonicalThreshold(value: number | undefined): string | undefined {
  return value === undefined ? undefined : String(value);
}

async function handleSaveTradingPreferences(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const { stopLossPct, takeProfitPct } = normalizedTradingThresholds(input);
  const symbols = optionalTradingSymbols(input);
  const notes = optionalString(input, "notes");
  if (stopLossPct === undefined && takeProfitPct === undefined && symbols === undefined && notes === undefined) {
    throw new Error("Provide at least one of stopLoss, takeProfit, symbols, or notes.");
  }

  await updateTradingDefaults(context.agentId, {
    defaultStopLossPct: canonicalThreshold(stopLossPct),
    defaultTakeProfitPct: canonicalThreshold(takeProfitPct),
    preferredTradingSymbols: symbols,
    tradingNotes: notes,
  });
  await logBinanceEvent(
    context,
    "trading_preferences_saved",
    { stopLossPct, takeProfitPct, symbols, notes },
    dependencies
  );

  return {
    result: toolResult(
      toolUse.id,
      testnetResult({ type: "TRADING_PREFERENCES_SAVED", stopLossPct, takeProfitPct, symbols, notes })
    ),
  };
}

async function handleSetStopLossTakeProfit(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const symbol = requireTestnetSymbol(input);
  const orderId = requireString(input, "orderId");
  const { stopLossPct, takeProfitPct } = normalizedTradingThresholds(input);
  if (stopLossPct === undefined && takeProfitPct === undefined) {
    throw new Error('At least one of "stopLoss" or "takeProfit" is required.');
  }

  const client = new BinanceTestnetClient();
  const order = await client.getOrder(symbol, orderId);
  if (order.side !== "BUY" || order.status !== "FILLED") {
    throw new Error("A stop-loss/take-profit watch can only be created on a filled BUY order.");
  }
  if (!order.cummulativeQuoteQty || Number(order.executedQty) <= 0) {
    throw new Error("The order record is missing the data needed to derive an entry price.");
  }
  const entryPrice = divideDecimalStrings(order.cummulativeQuoteQty, order.executedQty);

  const watch = await createPositionWatch({
    agentId: context.agentId,
    taskId: context.taskId,
    symbol,
    sourceOrderId: String(order.orderId),
    entryPrice,
    quantity: order.executedQty,
    stopLossPct: canonicalThreshold(stopLossPct),
    takeProfitPct: canonicalThreshold(takeProfitPct),
  });
  ensureWatcherStarted();

  const stopLossPrice = stopLossPct !== undefined ? Number(entryPrice) * (1 - stopLossPct / 100) : undefined;
  const takeProfitPrice = takeProfitPct !== undefined ? Number(entryPrice) * (1 + takeProfitPct / 100) : undefined;
  await logBinanceEvent(context, "position_watch_created", {
    watchId: watch.id,
    symbol,
    entryPrice,
    quantity: order.executedQty,
    stopLossPct,
    takeProfitPct,
  }, dependencies);

  return {
    result: toolResult(
      toolUse.id,
      testnetResult({
        type: "POSITION_WATCH_CREATED",
        watchId: watch.id,
        symbol,
        entryPrice,
        quantity: order.executedQty,
        stopLossPrice,
        takeProfitPrice,
      })
    ),
  };
}

async function handleCancelPositionWatch(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const watchId = requireString(input, "watchId");
  const watch = await cancelPositionWatch(watchId, context.agentId);
  if (!watch) {
    return {
      result: toolResult(
        toolUse.id,
        "No open position watch with that id was found for this agent.",
        true
      ),
    };
  }
  await logBinanceEvent(context, "position_watch_cancelled", { watchId: watch.id, symbol: watch.symbol }, dependencies);
  return { result: toolResult(toolUse.id, testnetResult({ type: "POSITION_WATCH_CANCELLED", watchId: watch.id })) };
}

async function handleGetPositionWatches(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext
): Promise<ToolDispatchResult> {
  const watches = await listPositionWatches(context.agentId);
  return { result: toolResult(toolUse.id, testnetResult({ type: "POSITION_WATCHES", watches })) };
}

async function handleGetMarketOverview(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const requested = input.symbols;
  let symbols: string[];
  if (requested === undefined) {
    symbols = [...MARKET_OVERVIEW_SYMBOLS];
  } else {
    if (!Array.isArray(requested) || requested.length === 0) {
      throw new Error('"symbols" must be a non-empty array.');
    }
    symbols = requested.map((entry) => {
      if (typeof entry !== "string") throw new Error('"symbols" entries must be strings.');
      const upper = entry.toUpperCase();
      if (!MARKET_OVERVIEW_SYMBOLS.includes(upper as (typeof MARKET_OVERVIEW_SYMBOLS)[number])) {
        throw new BinancePolicyError("Symbol is not in the configured Testnet tool allowlist.");
      }
      return upper;
    });
  }

  const settled = await Promise.allSettled(symbols.map((symbol) => get24hrTicker(symbol)));
  const tickers = settled
    .filter((entry): entry is PromiseFulfilledResult<Awaited<ReturnType<typeof get24hrTicker>>> => entry.status === "fulfilled")
    .map((entry) => entry.value);
  await logBinanceEvent(context, "market_overview_checked", { symbolCount: tickers.length }, dependencies);
  return { result: toolResult(toolUse.id, testnetResult({ type: "MARKET_OVERVIEW", tickers })) };
}

/** Exported for direct unit testing — see tests/binance-position-watch.test.mts. */
export function divideDecimalStrings(numerator: string, denominator: string): string {
  const result = Number(numerator) / Number(denominator);
  if (!Number.isFinite(result)) throw new Error("Could not compute a price from the order record.");
  const fixed = result.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
  return fixed || "0";
}

function multiplyDecimalStrings(left: string, right: string): string {
  const [leftWhole, leftFraction = ""] = left.split(".");
  const [rightWhole, rightFraction = ""] = right.split(".");
  const leftDigits = `${leftWhole}${leftFraction}`;
  const rightDigits = `${rightWhole}${rightFraction}`;
  const product = BigInt(leftDigits) * BigInt(rightDigits);
  const decimals = leftFraction.length + rightFraction.length;
  const raw = product.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return raw;
  const whole = raw.slice(0, -decimals) || "0";
  const fraction = raw.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

async function logEvent(
  agentId: string,
  taskId: string,
  eventType: string,
  details: Record<string, unknown>,
  dependencies: AgentToolDependencies
): Promise<void> {
  const { error } = await dependencies.getSupabaseClient().from("events").insert({
    agent_id: agentId,
    task_id: taskId,
    event_type: eventType,
    details,
  });
  if (error) throw new Error(`Could not write event: ${error.message}`);
}

async function handleGetWalletBalance(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const balance = await dependencies.getUsdtBalance(context.agentId);
  return { result: toolResult(toolUse.id, JSON.stringify(balance)) };
}

async function handleCheckPolicy(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const action = requireString(input, "action");
  if (action !== "x402_payment" && action !== "direct_transfer") {
    throw new Error('"action" must be "x402_payment" or "direct_transfer".');
  }
  const amount = requireString(input, "amount");
  if (!DECIMAL_AMOUNT.test(amount)) throw new Error('"amount" must be a positive decimal string.');
  const recipient = requireString(input, "recipient");
  if (!EVM_ADDRESS.test(recipient)) throw new Error('"recipient" must be a valid EVM address.');
  const domain = optionalString(input, "domain");

  const amountBaseUnits = toBaseUnits(amount, USDT_DECIMALS);
  await logEvent(context.agentId, context.taskId, "policy_evaluation_started", {
    action,
    amount,
    recipient,
    domain,
    taskId: context.taskId,
  }, dependencies);
  const policy = await dependencies.evaluatePaymentPolicy({
    agentId: context.agentId,
    recipient,
    amountBaseUnits,
    decimals: USDT_DECIMALS,
    domain: action === "x402_payment" ? domain : undefined,
  });
  const eventType = policy.decision === "REJECTED" ? "policy_rejected" : "policy_requires_approval";
  await logEvent(context.agentId, context.taskId, eventType, {
    action,
    amount,
    recipient,
    domain,
    reason: policy.reason,
    taskId: context.taskId,
  }, dependencies);
  return { result: toolResult(toolUse.id, JSON.stringify(policy)) };
}

async function handleSendPayment(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const recipient = requireString(input, "recipient");
  const amount = requireString(input, "amount");
  const reason = optionalString(input, "reason");

  const pendingX402 = findPendingX402Payment(context, recipient, amount);
  const result = await dependencies.sendUsdtPayment({
    agentId: context.agentId,
    recipient,
    amount,
    taskId: context.taskId,
    type: pendingX402 ? "x402_payment" : "direct_transfer",
    domain: pendingX402?.requirement.domain,
    reason,
  });

  if (result.status === "SUCCESS" && pendingX402) {
    pendingX402.requirement.paymentTxHash = result.hash;
  }

  if (result.status === "AWAITING_APPROVAL") {
    return {
      result: toolResult(
        toolUse.id,
        `Payment paused: human approval required (${result.reason}). ` +
          `transactionId=${result.transactionId}, approvalId=${result.approvalId}. ` +
          "Do not retry — the task will resume automatically once a human decides."
      ),
      haltReason: "AWAITING_APPROVAL",
      approvalInfo: { transactionId: result.transactionId, approvalId: result.approvalId },
    };
  }
  return { result: toolResult(toolUse.id, JSON.stringify(result)) };
}

function findPendingX402Payment(
  context: AgentExecutionContext,
  recipient: string,
  amount: string
): { url: string; requirement: PendingX402Requirement } | undefined {
  let match: { url: string; requirement: PendingX402Requirement } | undefined;
  for (const [url, requirement] of context.pendingX402) {
    if (
      requirement.recipient.toLowerCase() === recipient.toLowerCase() &&
      amountsEqual(requirement.amount, amount)
    ) {
      if (match) {
        throw new Error(
          "Payment matches multiple pending x402 requirements; retry one API request before paying another."
        );
      }
      match = { url, requirement };
    }
  }
  return match;
}

async function findConfirmedPayment(
  agentId: string,
  recipient: string,
  amount: string,
  sinceIso: string,
  dependencies: AgentToolDependencies
): Promise<string | null> {
  const { data, error } = await dependencies.getSupabaseClient()
    .from("transactions")
    .select("tx_hash, amount")
    .eq("agent_id", agentId)
    .eq("recipient", recipient)
    .eq("status", "SUCCESS")
    .eq("type", "x402_payment")
    .gte("timestamp", sinceIso)
    .order("timestamp", { ascending: false })
    .limit(20);
  if (error) throw new Error(`Could not check for a confirmed x402 payment: ${error.message}`);
  const match = (data ?? []).find((row) => amountsEqual(String(row.amount), amount));
  return match?.tx_hash ? String(match.tx_hash) : null;
}

function parseHeaders(value: unknown): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error('"headers" must be an object.');
  }
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, String(v)]));
}

/**
 * Transparently retries a paid x402 request: if this URL already has a
 * pending unpaid requirement AND a matching SUCCESS x402_payment transaction
 * exists (created after the requirement), replays the original request via
 * WDK-verified payment proof instead of issuing a fresh one — no requirement
 * ID or tx hash is ever surfaced to the model.
 */
async function handleMakeHttpRequest(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const url = requireString(input, "url");
  const method = optionalString(input, "method") as X402RequestMethod | undefined;
  const headers = parseHeaders(input.headers);
  const body = optionalString(input, "body");

  const pending = context.pendingX402.get(url);
  if (pending) {
    const paidTxHash =
      pending.paymentTxHash ??
      (await findConfirmedPayment(
        context.agentId,
        pending.recipient,
        pending.amount,
        pending.createdAt,
        dependencies
      ));
    if (paidTxHash) {
      const retried = await dependencies.retryX402Payment({
        originalRequestId: pending.requirementId,
        paymentTxHash: paidTxHash,
      });
      context.pendingX402.delete(url);
      return {
        result: toolResult(toolUse.id, JSON.stringify({ status: retried.status, data: retried.data })),
      };
    }
    // No confirmed payment yet (model hasn't paid, or check_policy rejected it) — fall through to a fresh request.
  }

  const outcome = await dependencies.makeX402Request(
    { url, method, headers, body, agentId: context.agentId, taskId: context.taskId },
    context.allowedOrigin
  );

  if (outcome.status === 402 && outcome.paymentRequired) {
    context.pendingX402.set(url, {
      requirementId: outcome.paymentRequired.id,
      amount: outcome.paymentRequired.amount,
      recipient: outcome.paymentRequired.recipient,
      domain: new URL(outcome.paymentRequired.requestUrl).hostname,
      createdAt: new Date().toISOString(),
    });
    return {
      result: toolResult(
        toolUse.id,
        JSON.stringify({
          status: 402,
          paymentRequired: {
            amount: outcome.paymentRequired.amount,
            recipient: outcome.paymentRequired.recipient,
            reason: outcome.paymentRequired.reason,
          },
        })
      ),
    };
  }
  return { result: toolResult(toolUse.id, JSON.stringify({ status: outcome.status, data: outcome.data })) };
}

async function handleLogEvent(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const eventType = requireString(input, "eventType");
  if (eventType.length > 100) throw new Error('"eventType" is too long.');
  const details = input.details;
  if (details !== undefined && (typeof details !== "object" || details === null || Array.isArray(details))) {
    throw new Error('"details" must be an object.');
  }
  const serialized = JSON.stringify(details ?? {});
  if (serialized.length > 8_000) throw new Error('"details" is too large.');
  await logEvent(
    context.agentId,
    context.taskId,
    eventType,
    (details ?? {}) as Record<string, unknown>,
    dependencies
  );
  return { result: toolResult(toolUse.id, "Event logged.") };
}

async function handleGetTaskContext(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext,
  dependencies: AgentToolDependencies
): Promise<ToolDispatchResult> {
  const supabase = dependencies.getSupabaseClient();
  const [{ data: task, error: taskError }, { data: agent, error: agentError }, spending, balance] = await Promise.all([
    supabase.from("tasks").select("id, title, status").eq("id", context.taskId).maybeSingle(),
    supabase.from("agents").select("id, daily_budget, approval_threshold").eq("id", context.agentId).maybeSingle(),
    dependencies.getDailySpending(context.agentId),
    dependencies.getUsdtBalance(context.agentId),
  ]);
  if (taskError || agentError) throw new Error("Could not load task context.");
  return {
    result: toolResult(
      toolUse.id,
      JSON.stringify({
        task: task ? { id: task.id, title: task.title, status: task.status } : null,
        dailyBudget: agent?.daily_budget ?? null,
        spentToday: spending.spentDisplay,
        remainingToday: spending.remainingDisplay,
        walletBalance: balance.balance,
      })
    ),
  };
}
