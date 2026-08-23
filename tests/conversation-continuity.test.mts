import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { Agent, Task } from "../lib/types.ts";

const migrationUrl = new URL(
  "../supabase/migrations/20260823050000_conversational_trading_continuity.sql",
  import.meta.url
);
const schemaUrl = new URL("../supabase/schema.sql", import.meta.url);
const allowedSymbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"];

const task: Task = {
  id: "task-1",
  agent_id: "agent-1",
  title: "Buy BTC",
  status: "STOPPED",
  origin: "MANUAL_CHAT",
  created_at: "2026-08-23T00:00:00.000Z",
  completed_at: null,
  result: null,
};

const agent: Agent = {
  id: "agent-1",
  name: "KAI",
  status: "IDLE",
  wallet_address: null,
  daily_budget: "1",
  approval_threshold: "0.5",
  default_stop_loss_pct: null,
  default_take_profit_pct: null,
  preferred_trading_symbols: ["BTCUSDT"],
  trading_notes: null,
  created_at: "2026-08-23T00:00:00.000Z",
};

test("conversation schema persists origin, STOPPED, symbols, and trade reservation", async () => {
  assert.equal(task.origin, "MANUAL_CHAT");
  assert.deepEqual(agent.preferred_trading_symbols, ["BTCUSDT"]);

  const [migration, schema] = await Promise.all([
    readFile(migrationUrl, "utf8"),
    readFile(schemaUrl, "utf8"),
  ]);

  for (const value of ["MANUAL_CHAT", "AUTONOMOUS", "API", "STOPPED", "preferred_trading_symbols", ...allowedSymbols]) {
    assert.match(migration, new RegExp(value));
    assert.match(schema, new RegExp(value));
  }
  assert.match(migration, /unique index[^;]+trade_requested/is);
  assert.match(schema, /unique index[^;]+trade_requested/is);
});
