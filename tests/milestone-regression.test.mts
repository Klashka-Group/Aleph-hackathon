import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { AGENT_TOOLS } from "../lib/agent-tools.ts";
import { getClaudeClient } from "../lib/claude-client.ts";
import { getSupabaseClient } from "../lib/supabase-client.ts";
import { buildSystemPrompt } from "../lib/system-prompt.ts";
import {
  BLOCKCHAIN,
  fromBaseUnits,
  getWdk,
  toBaseUnits,
} from "../lib/wdk-client.ts";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

test("M0: agent tool contracts remain complete and unique", () => {
  const expectedNames = [
    "get_crypto_price",
    "get_testnet_balance",
    "get_testnet_portfolio",
    "buy_crypto_testnet",
    "sell_crypto_testnet",
    "get_testnet_orders",
    "save_trading_preferences",
    "set_stop_loss_take_profit",
    "cancel_position_watch",
    "get_position_watches",
    "get_market_overview",
    "get_wallet_balance",
    "check_policy",
    "send_payment",
    "make_http_request",
    "log_event",
    "get_task_context",
  ];
  const names = AGENT_TOOLS.map(({ name }) => name);

  assert.deepEqual(names, expectedNames);
  assert.equal(new Set(names).size, names.length);
  for (const tool of AGENT_TOOLS) {
    assert.equal(tool.input_schema.type, "object");
    assert.ok(
      (tool.description ?? "").length > 20,
      `${tool.name} needs an actionable description`
    );
  }

  const policyTool = AGENT_TOOLS.find(({ name }) => name === "check_policy");
  assert.deepEqual(policyTool?.input_schema.required, ["action", "amount", "recipient"]);
  const paymentTool = AGENT_TOOLS.find(({ name }) => name === "send_payment");
  assert.deepEqual(paymentTool?.input_schema.required, ["recipient", "amount"]);
  const httpTool = AGENT_TOOLS.find(({ name }) => name === "make_http_request");
  assert.deepEqual(httpTool?.input_schema.required, ["url"]);

  const thresholdSchema = {
    type: "object",
    properties: {
      value: { type: "number", exclusiveMinimum: 0 },
      unit: { type: "string", enum: ["PERCENT", "RATIO"] },
    },
    required: ["value", "unit"],
    additionalProperties: false,
  };
  for (const toolName of ["buy_crypto_testnet", "save_trading_preferences", "set_stop_loss_take_profit"] as const) {
    const properties = toolProperties(toolName);
    assert.deepEqual(properties.stopLoss, thresholdSchema);
    assert.deepEqual(properties.takeProfit, thresholdSchema);
    assert.equal(properties.stopLossPct, undefined);
    assert.equal(properties.takeProfitPct, undefined);
  }

  assert.deepEqual(toolProperties("save_trading_preferences").symbols, {
    type: "array",
    items: { type: "string", enum: ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"] },
  });
});

test("M0/M3 contract: system prompt preserves financial guardrails", () => {
  const prompt = buildSystemPrompt({
    dailyBudget: "0.50",
    approvalThreshold: "0.10",
  });

  assert.match(prompt, /daily budget is 0\.50 USD₮/i);
  assert.match(prompt, /every payment you make.*always pauses for human approval/is);
  assert.match(prompt, /ALWAYS call check_policy before send_payment/);
  assert.match(prompt, /If check_policy returns REJECTED, do not attempt the payment/);
  assert.match(prompt, /REQUIRES_APPROVAL/);
  assert.match(prompt, /retry the exact same\s+make_http_request call/);
  assert.match(prompt, /Never log private reasoning or chain-of-thought/);
});

test("M1: WDK USDt conversions preserve expected six-decimal amounts", () => {
  assert.equal(BLOCKCHAIN, "sepolia");
  assert.equal(toBaseUnits("0.03", 6), 30_000n);
  assert.equal(toBaseUnits("1", 6), 1_000_000n);
  assert.equal(toBaseUnits("12.345678", 6), 12_345_678n);
  assert.equal(fromBaseUnits(30_000n, 6), "0.03");
  assert.equal(fromBaseUnits(12_345_678n, 6), "12.345678");
  assert.equal(fromBaseUnits(-30_000n, 6), "-0.03");

  for (const amount of ["0", "0.03", "1", "12.345678"]) {
    assert.equal(fromBaseUnits(toBaseUnits(amount, 6), 6), amount);
  }
});

test("M0/M1: server clients fail safely when secrets are absent", () => {
  withEnvironmentRemoved(["ANTHROPIC_API_KEY"], () => {
    assert.throws(() => getClaudeClient(), /ANTHROPIC_API_KEY is not set/);
  });
  withEnvironmentRemoved(
    ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
    () => {
      assert.throws(() => getSupabaseClient(), /Missing Supabase configuration/);
    }
  );
  withEnvironmentRemoved(["WDK_WALLET_SEED", "RPC_URL"], () => {
    assert.throws(() => getWdk(), /WDK_WALLET_SEED is not set/);
  });
});

test("M0: base Supabase schema still contains every core table, index, and RLS guard", async () => {
  const schema = await readRepositoryFile("supabase/schema.sql");
  const tables = ["agents", "tasks", "transactions", "events", "policies", "approvals"];

  for (const table of tables) {
    assert.match(schema, new RegExp(`create table if not exists ${table}\\s*\\(`, "i"));
    assert.match(schema, new RegExp(`alter table ${table} enable row level security`, "i"));
  }
  for (const index of [
    "idx_tasks_agent_id",
    "idx_transactions_agent_id",
    "idx_events_agent_id",
    "idx_policies_agent_id",
    "idx_approvals_transaction_id",
  ]) {
    assert.match(schema, new RegExp(`create index if not exists ${index}`, "i"));
  }
  assert.match(schema, /task_id uuid references tasks\(id\) on delete set null/i);
  assert.doesNotMatch(schema, /private_key|seed_phrase/i);
});

test("M0: environment template documents every required integration variable", async () => {
  const envExample = await readRepositoryFile(".env.example");
  for (const variable of [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "ANTHROPIC_API_KEY",
    "WDK_WALLET_SEED",
    "WALLET_ADDRESS",
    "NETWORK",
    "RPC_URL",
    "USDT_CONTRACT_ADDRESS",
    "DEMO_MODE",
    "INTERNAL_API_KEY",
  ]) {
    assert.match(envExample, new RegExp(`^${variable}=`, "m"));
  }
});

async function readRepositoryFile(path: string): Promise<string> {
  return readFile(`${repositoryRoot}${path}`, "utf8");
}

function toolProperties(toolName: string): Record<string, unknown> {
  const properties = AGENT_TOOLS.find(({ name }) => name === toolName)?.input_schema.properties;
  assert.ok(properties && typeof properties === "object" && !Array.isArray(properties));
  return properties as Record<string, unknown>;
}

function withEnvironmentRemoved(keys: string[], assertion: () => void): void {
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    assertion();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
