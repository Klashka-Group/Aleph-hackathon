import { BinanceClientError, BinanceTestnetClient, type BinanceOrder } from "@/lib/binance/client";
import { evaluateBinanceTradePolicy } from "@/lib/binance/policy";
import {
  claimWatchForTrigger,
  closePositionWatch,
  getOpenPositionWatches,
  revertWatchToOpen,
  type PositionWatch,
} from "@/lib/binance/position-watches";
import { getSupabaseClient } from "@/lib/supabase-client";

/**
 * In-process singleton watcher for stop-loss/take-profit position watches.
 * Mirrors lib/autonomous-sessions.ts's in-memory-Map pattern: no external
 * scheduler exists in this repo, and standing one up is out of scope for
 * this deadline. Known limitation, documented rather than solved: this is
 * NOT multi-instance-safe — two Node processes would both poll and race on
 * claimWatchForTrigger (which is safe, only one wins) but would duplicate
 * Binance getPrice calls. Fine for this deployment shape (single `next dev`
 * / single-instance process).
 */

let watcherInterval: NodeJS.Timeout | null = null;
let pollInFlight = false;

const POLL_INTERVAL_MS = Number(process.env.BINANCE_WATCH_POLL_MS ?? "15000");

export interface TriggerMatch {
  type: "STOP_LOSS" | "TAKE_PROFIT";
  triggerPrice: number;
}

export function ensureWatcherStarted(): void {
  if (watcherInterval) return;
  watcherInterval = setInterval(() => {
    void pollOnce();
  }, POLL_INTERVAL_MS);
  // Don't keep the Node process alive solely for this timer during local dev/test runs.
  if (typeof watcherInterval.unref === "function") watcherInterval.unref();
}

function stopWatcher(): void {
  if (!watcherInterval) return;
  clearInterval(watcherInterval);
  watcherInterval = null;
}

/** Called from instrumentation.ts on server boot to resume polling for watches that survived a restart. */
export async function ensureWatcherStartedIfAnyOpenWatches(): Promise<void> {
  const watches = await getOpenPositionWatches();
  if (watches.length > 0) ensureWatcherStarted();
}

async function pollOnce(): Promise<void> {
  if (pollInFlight) return;
  pollInFlight = true;
  try {
    const watches = await getOpenPositionWatches();
    if (watches.length === 0) {
      stopWatcher();
      return;
    }

    const client = new BinanceTestnetClient();
    const symbols = [...new Set(watches.map((watch) => watch.symbol))];
    const prices = new Map<string, string>();
    await Promise.all(
      symbols.map(async (symbol) => {
        try {
          const price = await client.getPrice(symbol);
          prices.set(symbol, price.price);
        } catch {
          // Leave this symbol's price unset — watches for it just skip this tick.
        }
      })
    );

    for (const watch of watches) {
      const currentPrice = prices.get(watch.symbol);
      if (!currentPrice) continue;
      const trigger = checkTrigger(watch, currentPrice);
      if (!trigger) continue;

      const claimed = await claimWatchForTrigger(watch.id);
      if (!claimed) continue; // Lost the race to another poll tick, or already moved off OPEN.
      await logEvent(claimed, "position_watch_triggered", {
        symbol: claimed.symbol,
        triggerType: trigger.type,
        triggerPrice: trigger.triggerPrice,
        currentPrice,
      });
      await executeWatcherSell(claimed, trigger, currentPrice, client);
    }
  } finally {
    pollInFlight = false;
  }
}

// Floating-point drift (e.g. 50000 * 1.1 landing a hair above 55000) must
// never hide an exact-boundary trigger — compare with a tiny relative
// tolerance instead of a bare <=/>=.
const TRIGGER_EPSILON = 1e-9;

/** Exported for direct unit testing of the threshold math — see tests/binance-position-watch.test.mts. */
export function checkTrigger(watch: PositionWatch, currentPrice: string): TriggerMatch | null {
  const entry = Number(watch.entryPrice);
  const current = Number(currentPrice);
  if (watch.stopLossPct !== null) {
    const stopLossPrice = entry * (1 - Number(watch.stopLossPct) / 100);
    if (current <= stopLossPrice * (1 + TRIGGER_EPSILON)) {
      return { type: "STOP_LOSS", triggerPrice: stopLossPrice };
    }
  }
  if (watch.takeProfitPct !== null) {
    const takeProfitPrice = entry * (1 + Number(watch.takeProfitPct) / 100);
    if (current >= takeProfitPrice * (1 - TRIGGER_EPSILON)) {
      return { type: "TAKE_PROFIT", triggerPrice: takeProfitPrice };
    }
  }
  return null;
}

/**
 * Sells a claimed watch's full quantity. Logs the same event sequence as
 * lib/agent-tools-handlers.ts's executeTestnetTrade (trade_requested ->
 * trade_policy_approved/_rejected -> trade_submitted -> trade_filled/_failed)
 * so the Activity feed shows a triggered watch identically to a manual
 * sell, plus a closing position_watch_closed/_error event.
 */
async function executeWatcherSell(
  watch: PositionWatch,
  trigger: TriggerMatch,
  currentPrice: string,
  client: BinanceTestnetClient
): Promise<void> {
  const tradeValueUsdt = multiplyDecimalStrings(watch.quantity, currentPrice);

  await logEvent(watch, "trade_requested", {
    action: "SELL",
    symbol: watch.symbol,
    tradeValueUSDT: tradeValueUsdt,
    quantity: watch.quantity,
    triggerType: trigger.type,
  });

  const policy = evaluateBinanceTradePolicy({ action: "SELL", symbol: watch.symbol, tradeValueUsdt });
  if (!policy.allowed) {
    await logEvent(watch, "trade_policy_rejected", {
      action: "SELL",
      symbol: watch.symbol,
      tradeValueUSDT: tradeValueUsdt,
      reason: policy.reason,
    });
    await handleWatchFailure(watch, `Policy rejected the triggered sell: ${policy.reason}`);
    return;
  }
  await logEvent(watch, "trade_policy_approved", { ...policy });

  let order: BinanceOrder;
  try {
    order = await client.placeMarketSell(watch.symbol, watch.quantity);
  } catch (error) {
    const reason = error instanceof BinanceClientError ? error.message : formatError(error);
    await logEvent(watch, "trade_failed", { action: "SELL", symbol: watch.symbol, reason });
    await handleWatchFailure(watch, reason);
    return;
  }

  await logEvent(watch, "trade_submitted", {
    action: "SELL",
    symbol: order.symbol,
    orderId: order.orderId,
    status: order.status,
  });

  if (order.status !== "FILLED") {
    const reason = `Triggered sell order was not filled (status=${order.status}).`;
    await logEvent(watch, "trade_failed", { action: "SELL", symbol: order.symbol, reason });
    await handleWatchFailure(watch, reason);
    return;
  }

  await logEvent(watch, "trade_filled", {
    action: "SELL",
    symbol: order.symbol,
    orderId: order.orderId,
    executedQty: order.executedQty,
    quoteQty: order.cummulativeQuoteQty,
  });

  const closeStatus = trigger.type === "STOP_LOSS" ? "CLOSED_STOP_LOSS" : "CLOSED_TAKE_PROFIT";
  const closePrice = order.executedQty && Number(order.executedQty) > 0 && order.cummulativeQuoteQty
    ? divideDecimalStrings(order.cummulativeQuoteQty, order.executedQty)
    : currentPrice;
  await closePositionWatch({
    id: watch.id,
    status: closeStatus,
    closeOrderId: String(order.orderId),
    closePrice,
  });
  await logEvent(watch, "position_watch_closed", {
    symbol: watch.symbol,
    status: closeStatus,
    closeOrderId: String(order.orderId),
    closePrice,
    entryPrice: watch.entryPrice,
  });
}

async function handleWatchFailure(watch: PositionWatch, reason: string): Promise<void> {
  const { closed } = await revertWatchToOpen(watch.id, reason);
  if (closed) {
    await logEvent(watch, "position_watch_error", {
      symbol: watch.symbol,
      reason,
      consecutiveFailures: watch.consecutiveFailures + 1,
    });
  }
}

async function logEvent(watch: PositionWatch, eventType: string, details: Record<string, unknown>): Promise<void> {
  const { error } = await getSupabaseClient().from("events").insert({
    agent_id: watch.agentId,
    task_id: watch.taskId,
    event_type: eventType,
    details: { environment: "Binance Spot Testnet", watchId: watch.id, ...details },
  });
  if (error) console.error(`[KAI] Could not write position watch event: ${error.message}`);
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : "The triggered sell could not be completed.";
}

export function multiplyDecimalStrings(left: string, right: string): string {
  const [leftWhole, leftFraction = ""] = left.split(".");
  const [rightWhole, rightFraction = ""] = right.split(".");
  const product = BigInt(`${leftWhole}${leftFraction}`) * BigInt(`${rightWhole}${rightFraction}`);
  const decimals = leftFraction.length + rightFraction.length;
  const raw = product.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return raw;
  const whole = raw.slice(0, -decimals) || "0";
  const fraction = raw.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

function divideDecimalStrings(numerator: string, denominator: string): string {
  const result = Number(numerator) / Number(denominator);
  return Number.isFinite(result) ? result.toFixed(8).replace(/0+$/, "").replace(/\.$/, "") : numerator;
}
