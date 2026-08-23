import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { Agent, Task } from "../lib/types.ts";
import { buildSystemPrompt } from "../lib/system-prompt.ts";

const migrationUrl = new URL(
  "../supabase/migrations/20260823050000_conversational_trading_continuity.sql",
  import.meta.url
);
const schemaUrl = new URL("../supabase/schema.sql", import.meta.url);
const allowedSymbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"];

function executableSql(sql: string): string {
  return sql.replace(/--[^\r\n]*/g, "");
}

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
  const migrationSql = executableSql(migration);
  const schemaSql = executableSql(schema);

  const migrationClauses = [
    /alter\s+table\s+tasks\s+add\s+column\s+if\s+not\s+exists\s+origin\s+text\s+not\s+null\s+default\s+'API'/i,
    /alter\s+table\s+tasks\s+add\s+constraint\s+tasks_origin_check\s+check\s*\(\s*origin\s+in\s*\(\s*'MANUAL_CHAT'\s*,\s*'AUTONOMOUS'\s*,\s*'API'\s*\)\s*\)/i,
    /alter\s+table\s+tasks\s+add\s+constraint\s+tasks_status_check\s+check\s*\(\s*status\s+in\s*\(\s*'PENDING'\s*,\s*'RUNNING'\s*,\s*'COMPLETED'\s*,\s*'FAILED'\s*,\s*'STOPPED'\s*\)\s*\)/i,
    /alter\s+table\s+agents\s+add\s+column\s+if\s+not\s+exists\s+preferred_trading_symbols\s+text\[\]\s+not\s+null\s+default\s+'\{\}'/i,
    /alter\s+table\s+agents\s+add\s+constraint\s+agents_preferred_trading_symbols_check\s+check\s*\(\s*preferred_trading_symbols\s*<@\s*array\s*\[\s*'BTCUSDT'\s*,\s*'ETHUSDT'\s*,\s*'BNBUSDT'\s*,\s*'SOLUSDT'\s*\]::text\[\]\s*\)/i,
  ];
  const schemaClauses = [
    /origin\s+text\s+not\s+null\s+default\s+'API'\s+constraint\s+tasks_origin_check\s+check\s*\(\s*origin\s+in\s*\(\s*'MANUAL_CHAT'\s*,\s*'AUTONOMOUS'\s*,\s*'API'\s*\)\s*\)/i,
    /status\s+text\s+not\s+null\s+default\s+'PENDING'\s+constraint\s+tasks_status_check\s+check\s*\(\s*status\s+in\s*\(\s*'PENDING'\s*,\s*'RUNNING'\s*,\s*'COMPLETED'\s*,\s*'FAILED'\s*,\s*'STOPPED'\s*\)\s*\)/i,
    /preferred_trading_symbols\s+text\[\]\s+not\s+null\s+default\s+'\{\}'\s+constraint\s+agents_preferred_trading_symbols_check\s+check\s*\(\s*preferred_trading_symbols\s*<@\s*array\s*\[\s*'BTCUSDT'\s*,\s*'ETHUSDT'\s*,\s*'BNBUSDT'\s*,\s*'SOLUSDT'\s*\]::text\[\]\s*\)/i,
  ];
  const indexClauses = [
    /create\s+index\s+if\s+not\s+exists\s+idx_tasks_manual_history\s+on\s+tasks\s*\(\s*agent_id\s*,\s*created_at\s+desc\s*\)\s+where\s+origin\s*=\s*'MANUAL_CHAT'/i,
    /create\s+unique\s+index\s+if\s+not\s+exists\s+idx_events_one_agent_trade_per_task\s+on\s+events\s*\(\s*task_id\s*\)\s+where\s+event_type\s*=\s*'trade_requested'\s+and\s+details\s*->>\s*'requestSource'\s*=\s*'AGENT_TASK'/i,
    /create\s+unique\s+index\s+if\s+not\s+exists\s+position_watches_source_order_unique\s+on\s+position_watches\s*\(\s*agent_id\s*,\s*source_order_id\s*\)/i,
  ];

  for (const clause of migrationClauses) {
    assert.match(migrationSql, clause);
  }
  for (const clause of schemaClauses) {
    assert.match(schemaSql, clause);
  }
  for (const clause of indexClauses) {
    assert.match(migrationSql, clause);
    assert.match(schemaSql, clause);
  }
});

test("complete structured trading defaults skip onboarding even when notes are absent", () => {
  const prompt = buildSystemPrompt({
    dailyBudget: "1",
    approvalThreshold: "0.5",
    defaultStopLossPct: "10",
    defaultTakeProfitPct: "15",
    preferredTradingSymbols: ["ETHUSDT"],
    tradingNotes: null,
  });

  assert.match(prompt, /SL 10%/);
  assert.match(prompt, /TP 15%/);
  assert.match(prompt, /ETHUSDT/);
  assert.doesNotMatch(prompt, /Before your first Binance trade/i);
  assert.match(prompt, /ask only for missing required fields/i);
  assert.match(prompt, /notes are optional/i);
  assert.match(prompt, /short confirmations continue the last proposal/i);
  assert.match(prompt, /preserve the dominant language/i);
  assert.match(prompt, /do not introduce KAI again or enumerate capabilities during a pending intent/i);
  assert.match(prompt, /never expose internal tool names to the user/i);
  assert.match(prompt, /an explicit current symbol overrides saved symbols/i);
  assert.match(prompt, /execute a complete Testnet buy without a second conversational confirmation/i);
  assert.match(prompt, /one Binance order maximum per task/i);
  assert.match(prompt, /0\.10 without %.*ratio.*10%/i);
});
