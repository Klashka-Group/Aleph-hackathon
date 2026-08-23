import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { BinanceClientError, BinanceTestnetClient } from "../lib/binance/client.ts";
import { getBinanceConfig } from "../lib/binance/config.ts";
import { evaluateBinanceTradePolicy } from "../lib/binance/policy.ts";

const BASE_URL = "https://testnet.binance.vision";
const CONFIG = {
  apiKey: "test-api-key",
  apiSecret: "test-api-secret",
  baseUrl: BASE_URL,
  tradingMode: "testnet" as const,
  maxTradeUsdt: "100",
  allowedSymbols: ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"],
  runIntegrationTests: false,
};

test("Binance config requires testnet mode and rejects Mainnet endpoints", () => {
  withBinanceEnv({ BINANCE_TRADING_MODE: "mainnet", BINANCE_TESTNET_BASE_URL: BASE_URL }, () => {
    assert.throws(() => getBinanceConfig(), /must be exactly.*testnet/i);
  });

  withBinanceEnv({ BINANCE_TRADING_MODE: "testnet", BINANCE_TESTNET_BASE_URL: "https://api.binance.com" }, () => {
    assert.throws(() => getBinanceConfig(), /Mainnet is not allowed/i);
  });
});

test("Binance config reads safe defaults without requiring secrets for public data", () => {
  withBinanceEnv(
    {
      BINANCE_TRADING_MODE: "testnet",
      BINANCE_TESTNET_BASE_URL: BASE_URL,
      BINANCE_TESTNET_API_KEY: undefined,
      BINANCE_TESTNET_API_SECRET: undefined,
      BINANCE_MAX_TRADE_USDT: undefined,
      BINANCE_ALLOWED_SYMBOLS: undefined,
      RUN_BINANCE_TESTNET_INTEGRATION_TESTS: "false",
    },
    () => {
      const config = getBinanceConfig();
      assert.equal(config.baseUrl, BASE_URL);
      assert.equal(config.maxTradeUsdt, "100");
      assert.deepEqual(config.allowedSymbols, ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"]);
      assert.equal(config.runIntegrationTests, false);
      assert.throws(() => getBinanceConfig({ requireCredentials: true }), /credentials are required/i);
    }
  );
});

test("Binance client retrieves price and account balance with signed HMAC requests", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = mockFetch(calls, [
    { symbol: "BTCUSDT", price: "50000.00" },
    { serverTime: 1_700_000_000_000 },
    { balances: [{ asset: "USDT", free: "25.000000", locked: "0.000000" }] },
  ]);
  const client = new BinanceTestnetClient({ config: CONFIG, fetchImpl, recvWindow: 5_000 });

  assert.deepEqual(await client.getPrice("btcusdt"), { symbol: "BTCUSDT", price: "50000.00" });
  const account = await client.getAccount();
  assert.equal(account.balances[0]?.free, "25.000000");
  assert.equal(calls.length, 3);

  const signed = new URL(calls[2]!.url);
  const signature = signed.searchParams.get("signature");
  signed.searchParams.delete("signature");
  assert.equal(
    signature,
    createHmac("sha256", CONFIG.apiSecret).update(signed.searchParams.toString()).digest("hex")
  );
  assert.equal(calls[2]!.init?.headers && (calls[2]!.init!.headers as Record<string, string>)["X-MBX-APIKEY"], CONFIG.apiKey);
  assert.doesNotMatch(calls[2]!.url, /test-api-secret/);
});

test("Binance client executes MARKET BUY with quoteOrderQty", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const client = new BinanceTestnetClient({
    config: CONFIG,
    fetchImpl: mockFetch(calls, [
      {
        symbols: [
          {
            symbol: "BTCUSDT",
            status: "TRADING",
            baseAsset: "BTC",
            quoteAsset: "USDT",
            filters: [{ filterType: "NOTIONAL", minNotional: "5" }],
          },
        ],
      },
      { serverTime: 1_700_000_000_000 },
      {
        symbol: "BTCUSDT",
        orderId: 123,
        clientOrderId: "demo-buy",
        price: "0",
        origQty: "0.0005",
        executedQty: "0.0005",
        cummulativeQuoteQty: "25.00",
        status: "FILLED",
        type: "MARKET",
        side: "BUY",
      },
    ]),
  });

  const order = await client.placeMarketBuy("BTCUSDT", "25");
  assert.equal(order.status, "FILLED");
  const orderUrl = new URL(calls[2]!.url);
  assert.equal(orderUrl.searchParams.get("quoteOrderQty"), "25");
  assert.equal(orderUrl.searchParams.get("side"), "BUY");
  assert.equal(orderUrl.searchParams.get("type"), "MARKET");
  assert.equal(orderUrl.searchParams.get("quantity"), null);
});

test("Binance client verifies SELL balance and symbol filters before MARKET order", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const client = new BinanceTestnetClient({
    config: CONFIG,
    fetchImpl: mockFetch(calls, [
      {
        symbols: [
          {
            symbol: "BTCUSDT",
            status: "TRADING",
            baseAsset: "BTC",
            quoteAsset: "USDT",
            filters: [{ filterType: "MARKET_LOT_SIZE", minQty: "0.0001", stepSize: "0.0001" }],
          },
        ],
      },
      { serverTime: 1_700_000_000_000 },
      { balances: [{ asset: "BTC", free: "0.0020", locked: "0" }] },
      {
        symbol: "BTCUSDT",
        orderId: 456,
        clientOrderId: "demo-sell",
        price: "0",
        origQty: "0.001",
        executedQty: "0.001",
        cummulativeQuoteQty: "50",
        status: "FILLED",
        type: "MARKET",
        side: "SELL",
      },
    ]),
  });

  const order = await client.placeMarketSell("BTCUSDT", "0.001");
  assert.equal(order.status, "FILLED");
  const orderUrl = new URL(calls[3]!.url);
  assert.equal(orderUrl.searchParams.get("quantity"), "0.001");

  const insufficientClient = new BinanceTestnetClient({
    config: CONFIG,
    fetchImpl: mockFetch([], [
      {
        symbols: [
          {
            symbol: "BTCUSDT",
            status: "TRADING",
            baseAsset: "BTC",
            quoteAsset: "USDT",
            filters: [{ filterType: "MARKET_LOT_SIZE", minQty: "0.0001", stepSize: "0.0001" }],
          },
        ],
      },
      { serverTime: 1_700_000_000_000 },
      { balances: [{ asset: "BTC", free: "0.0005", locked: "0" }] },
    ]),
  });
  await assert.rejects(insufficientClient.placeMarketSell("BTCUSDT", "0.001"), (error: unknown) => {
    assert.equal((error as BinanceClientError).category, "INSUFFICIENT_BALANCE");
    return true;
  });
});

test("Binance client normalizes Binance errors without returning raw payloads", async () => {
  const client = new BinanceTestnetClient({
    config: CONFIG,
    fetchImpl: mockFetch([], [{ body: { code: -1022, msg: "Signature for this request is not valid." }, status: 400 }]),
  });
  await assert.rejects(client.getAccount(), (error: unknown) => {
    const typed = error as BinanceClientError;
    assert.equal(typed.category, "INVALID_SIGNATURE");
    assert.match(typed.message, /INVALID_SIGNATURE/);
    assert.doesNotMatch(typed.message, /Signature for this request/);
    return true;
  });
});

test("Binance policy approves safe trades and rejects max size and symbols", () => {
  withBinanceEnv(
    {
      BINANCE_TRADING_MODE: "testnet",
      BINANCE_TESTNET_BASE_URL: BASE_URL,
      BINANCE_MAX_TRADE_USDT: "100",
      BINANCE_ALLOWED_SYMBOLS: "BTCUSDT,ETHUSDT",
    },
    () => {
      assert.deepEqual(
        evaluateBinanceTradePolicy({ action: "BUY", symbol: "BTCUSDT", tradeValueUsdt: "25" }),
        {
          allowed: true,
          action: "BUY",
          symbol: "BTCUSDT",
          tradeValueUsdt: "25",
          maxTradeUsdt: "100",
          environment: "TESTNET",
        }
      );
      const tooLarge = evaluateBinanceTradePolicy({ action: "BUY", symbol: "BTCUSDT", tradeValueUsdt: "1000" });
      assert.equal(tooLarge.allowed, false);
      if (!tooLarge.allowed) {
        assert.equal(tooLarge.code, "POLICY_REJECTED");
        assert.match(tooLarge.reason, /maximum of 100/);
      }
      const disallowed = evaluateBinanceTradePolicy({ action: "SELL", symbol: "SOLUSDT", tradeValueUsdt: "25" });
      assert.equal(disallowed.allowed, false);
      if (!disallowed.allowed) assert.match(disallowed.reason, /allowlist/);
    }
  );
});

function mockFetch(
  calls: Array<{ url: string; init?: RequestInit }>,
  responses: Array<Record<string, unknown>>
): typeof fetch {
  let index = 0;
  return async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    const response = responses[index++] ?? {};
    const status = typeof response.status === "number" ? response.status : 200;
    const body = response.body ?? response;
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
}

function withBinanceEnv(
  values: Record<string, string | undefined>,
  assertion: () => void
): void {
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
    assertion();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
