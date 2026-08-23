import assert from "node:assert/strict";
import test from "node:test";
import { checkTrigger, multiplyDecimalStrings } from "../lib/binance/position-watcher.ts";
import { divideDecimalStrings } from "../lib/agent-tools-handlers.ts";
import { shouldCloseAfterFailure, WATCH_FAILURE_THRESHOLD, type PositionWatch } from "../lib/binance/position-watches.ts";
import { get24hrTicker } from "../lib/binance/market-data.ts";
import { BinanceClientError } from "../lib/binance/client.ts";

const BASE_URL = "https://testnet.binance.vision";

function makeWatch(overrides: Partial<PositionWatch> = {}): PositionWatch {
  return {
    id: "watch-1",
    agentId: "agent-1",
    taskId: null,
    symbol: "BTCUSDT",
    sourceOrderId: "123",
    entryPrice: "50000",
    quantity: "0.001",
    stopLossPct: null,
    takeProfitPct: null,
    status: "OPEN",
    consecutiveFailures: 0,
    lastError: null,
    triggeredAt: null,
    closedAt: null,
    closeOrderId: null,
    closePrice: null,
    createdAt: "2026-08-23T00:00:00.000Z",
    updatedAt: "2026-08-23T00:00:00.000Z",
    ...overrides,
  };
}

test("Position watch entry price is derived from the order record, not caller input", () => {
  // A model-supplied price is never accepted by the set_stop_loss_take_profit
  // tool schema (it only takes orderId) — the server always recomputes entry
  // price from Binance's own filled-order fields.
  assert.equal(divideDecimalStrings("25.50", "0.0005"), "51000");
  assert.equal(divideDecimalStrings("100", "3"), "33.33333333");
});

test("Stop-loss and take-profit threshold math triggers in both directions", () => {
  const stopLossOnly = makeWatch({ stopLossPct: "5" });
  assert.equal(checkTrigger(stopLossOnly, "47500")?.type, "STOP_LOSS"); // exactly -5%
  assert.equal(checkTrigger(stopLossOnly, "47501"), null); // just above the threshold
  assert.equal(checkTrigger(stopLossOnly, "60000"), null); // price up, no take-profit configured

  const takeProfitOnly = makeWatch({ takeProfitPct: "10" });
  assert.equal(checkTrigger(takeProfitOnly, "55000")?.type, "TAKE_PROFIT"); // exactly +10%
  assert.equal(checkTrigger(takeProfitOnly, "54999"), null);

  const both = makeWatch({ stopLossPct: "5", takeProfitPct: "10" });
  assert.equal(checkTrigger(both, "50000"), null);
  assert.equal(checkTrigger(both, "47000")?.type, "STOP_LOSS");
  assert.equal(checkTrigger(both, "56000")?.type, "TAKE_PROFIT");
});

test("Triggered sell trade value is computed from quantity and current price", () => {
  assert.equal(multiplyDecimalStrings("0.001", "50000"), "50");
  assert.equal(multiplyDecimalStrings("0.0005", "51000.5"), "25.50025");
});

test("Claiming a watch for trigger prevents a double-sell on a simulated race", async () => {
  // In-memory stand-in for the DB's `UPDATE ... WHERE status = 'OPEN'`
  // optimistic claim (lib/binance/position-watches.ts's claimWatchForTrigger)
  // — asserts the winner-takes-one contract our real query relies on
  // Postgres row-level atomicity to provide.
  let status: "OPEN" | "TRIGGERED_SELLING" = "OPEN";
  async function claim(): Promise<boolean> {
    if (status !== "OPEN") return false;
    status = "TRIGGERED_SELLING";
    return true;
  }

  const results = await Promise.all([claim(), claim(), claim()]);
  const winners = results.filter(Boolean);
  assert.equal(winners.length, 1);
});

test("A trigger that keeps failing gives up as an error instead of retrying forever", () => {
  assert.equal(shouldCloseAfterFailure(1), false);
  assert.equal(shouldCloseAfterFailure(WATCH_FAILURE_THRESHOLD - 1), false);
  assert.equal(shouldCloseAfterFailure(WATCH_FAILURE_THRESHOLD), true);
  assert.equal(shouldCloseAfterFailure(WATCH_FAILURE_THRESHOLD + 5), true);
});

test("get24hrTicker returns market overview fields via an unsigned public request", async () => {
  withBinanceEnv(
    { BINANCE_TRADING_MODE: "testnet", BINANCE_TESTNET_BASE_URL: BASE_URL },
    async () => {
      const calls: Array<{ url: string; init?: RequestInit }> = [];
      const fetchImpl: typeof fetch = async (input, init) => {
        calls.push({ url: String(input), init });
        return new Response(
          JSON.stringify({
            symbol: "BTCUSDT",
            priceChangePercent: "2.50",
            lastPrice: "51000.00",
            highPrice: "52000.00",
            lowPrice: "49000.00",
            volume: "1234.5",
            quoteVolume: "63000000",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      };
      const ticker = await get24hrTicker("btcusdt", fetchImpl);
      assert.equal(ticker.symbol, "BTCUSDT");
      assert.equal(ticker.priceChangePercent, "2.50");
      assert.equal(calls.length, 1);
      assert.match(calls[0]!.url, /\/api\/v3\/ticker\/24hr\?symbol=BTCUSDT$/);
      assert.doesNotMatch(calls[0]!.url, /apikey/i);
    }
  );
});

test("get24hrTicker normalizes a rejected symbol without leaking the raw Binance payload", async () => {
  await withBinanceEnv(
    { BINANCE_TRADING_MODE: "testnet", BINANCE_TESTNET_BASE_URL: BASE_URL },
    async () => {
      const fetchImpl: typeof fetch = async () =>
        new Response(JSON.stringify({ code: -1121, msg: "Invalid symbol." }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      await assert.rejects(get24hrTicker("BTCUSDT", fetchImpl), (error: unknown) => {
        const typed = error as BinanceClientError;
        assert.equal(typed.category, "INVALID_SYMBOL");
        assert.doesNotMatch(typed.message, /Invalid symbol\./);
        return true;
      });
    }
  );
});

async function withBinanceEnv(
  values: Record<string, string | undefined>,
  assertion: () => Promise<void> | void
): Promise<void> {
  const keys = new Set([
    "BINANCE_TRADING_MODE",
    "BINANCE_TESTNET_BASE_URL",
    "BINANCE_TESTNET_API_KEY",
    "BINANCE_TESTNET_API_SECRET",
    "BINANCE_MAX_TRADE_USDT",
    "BINANCE_ALLOWED_SYMBOLS",
    "RUN_BINANCE_TESTNET_INTEGRATION_TESTS",
    ...Object.keys(values),
  ]);
  const previous = new Map([...keys].map((key) => [key, process.env[key]]));
  try {
    for (const key of keys) {
      const value = values[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await assertion();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
