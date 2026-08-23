# Conversational Trading Continuity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make KAI preserve manual-chat context, execute one safe Binance Spot Testnet order when all required information is known, support both USDT quote amounts and base-asset quantities, and create/reconcile the requested SL/TP watch.

**Architecture:** Persist manual turns as classified `tasks` rows and reconstruct a bounded server-side history for every new manual message. Keep trading units and thresholds explicit at tool boundaries, reserve one deterministic Binance client order ID per task, create watches in the same buy handler, and reconcile interrupted streams without resubmitting an order. Extract pure history, threshold, and stream-state helpers so the critical behavior is testable without starting Next.js or Binance services.

**Tech Stack:** Next.js 16.3.2 App Router route handlers, React 19, TypeScript 5, Zod 4, Supabase/Postgres, Anthropic-compatible tool schemas, Binance Spot Testnet REST, Node `node:test` through `tsx`.

**Spec:** `docs/superpowers/specs/2026-08-23-conversational-trading-continuity-design.md`

## Global Constraints

- Do not start the frontend or backend; verification uses unit tests, ESLint, TypeScript, and static inspection only.
- Binance remains Spot Testnet-only with the existing symbols and server-side `BINANCE_MAX_TRADE_USDT` policy.
- A task can reserve and send at most one Binance order; interrupted financial actions are never retried automatically.
- Manual history is server-owned: maximum 6 exchanges, 6,000 characters total, and 1,200 assistant characters per exchange.
- `STOPPED` is terminal and neutral; only confirmed failures use destructive/error presentation.
- A buy accepts exactly one of `amountUSDT` or `quantity`.
- Preserve unrelated changes in the existing dirty worktree and commit only task-scoped files.
- Before editing any Next.js route handler, follow the installed Next.js 16.3.2 route-handler documentation under `node_modules/next/dist/docs/`.

---

### Task 1: Persist task origin, stopped status, and structured trading symbols

**Files:**

- Create: `supabase/migrations/20260823050000_conversational_trading_continuity.sql`
- Modify: `supabase/schema.sql`
- Modify: `lib/types.ts`
- Modify: `lib/dashboard-data.ts`
- Create: `tests/conversation-continuity.test.mts`
- Modify: `package.json`

**Interfaces:**

- Produces:

```ts
export type TaskOrigin = "MANUAL_CHAT" | "AUTONOMOUS" | "API";
export type TaskStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "STOPPED";

export interface Task {
  origin: TaskOrigin;
}

export interface Agent {
  preferred_trading_symbols: string[];
}

export async function updateTradingDefaults(
  agentId: string,
  input: {
    defaultStopLossPct?: string | null;
    defaultTakeProfitPct?: string | null;
    preferredTradingSymbols?: string[];
    tradingNotes?: string | null;
  }
): Promise<void>;
```

- Later tasks consume these types and the new database columns.

- [ ] **Step 1: Write the failing schema-contract test**

Add assertions in `tests/conversation-continuity.test.mts` that read the new migration and `supabase/schema.sql` and require all of the following literals: `MANUAL_CHAT`, `AUTONOMOUS`, `API`, `STOPPED`, `preferred_trading_symbols`, the four allowed symbols, and a unique index for one `trade_requested` event per task. Also instantiate typed `Task` and `Agent` fixtures containing `origin` and `preferred_trading_symbols` so `npm run typecheck` checks the TypeScript contract.

```ts
test("conversation schema persists origin, STOPPED, symbols, and trade reservation", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20260823050000_conversational_trading_continuity.sql", import.meta.url), "utf8");
  for (const value of ["MANUAL_CHAT", "AUTONOMOUS", "API", "STOPPED", "preferred_trading_symbols"]) {
    assert.match(migration, new RegExp(value));
  }
  assert.match(migration, /unique index[^;]+trade_requested/is);
});
```

- [ ] **Step 2: Run the new test and verify the red state**

Run: `npx tsx --test tests/conversation-continuity.test.mts`

Expected: FAIL because the migration and new TypeScript properties do not exist.

- [ ] **Step 3: Add the idempotent migration and mirror it in the base schema**

The migration must perform these exact changes:

```sql
alter table tasks add column if not exists origin text not null default 'API';
alter table tasks drop constraint if exists tasks_origin_check;
alter table tasks add constraint tasks_origin_check
  check (origin in ('MANUAL_CHAT', 'AUTONOMOUS', 'API'));

alter table tasks drop constraint if exists tasks_status_check;
alter table tasks add constraint tasks_status_check
  check (status in ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'STOPPED'));

alter table agents add column if not exists preferred_trading_symbols text[] not null default '{}';
alter table agents drop constraint if exists agents_preferred_trading_symbols_check;
alter table agents add constraint agents_preferred_trading_symbols_check
  check (preferred_trading_symbols <@ array['BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT']::text[]);

create index if not exists idx_tasks_manual_history
  on tasks(agent_id, created_at desc) where origin = 'MANUAL_CHAT';

create unique index if not exists idx_events_one_agent_trade_per_task
  on events(task_id)
  where event_type = 'trade_requested' and details->>'requestSource' = 'AGENT_TASK';

create unique index if not exists position_watches_source_order_unique
  on position_watches(agent_id, source_order_id);
```

Mirror the columns, checks, and indexes in `supabase/schema.sql`. Because that base schema does not yet contain the untracked watch migration's table, first mirror the complete `position_watches` table and RLS definition from `20260823020000_binance_position_watches.sql`, then declare its indexes. Keep the pre-existing unique constraint in that migration; `create unique index if not exists` is the forward-compatible guard.

- [ ] **Step 4: Update shared types and all dashboard selects**

Add the contracts above to `lib/types.ts`. Add `origin` to task selects and `preferred_trading_symbols` to agent selects in `getAgentByOwner`, `getAgentById`, and `createAgent`. Extend `updateTradingDefaults` so the update record accepts `string | string[] | null` and writes `preferred_trading_symbols` only when provided.

- [ ] **Step 5: Register and rerun the test**

Append `tests/conversation-continuity.test.mts` to the existing `test` script in `package.json` without removing any current test file.

Run: `npx tsx --test tests/conversation-continuity.test.mts && npm run typecheck`

Expected: PASS.

- [ ] **Step 6: Commit only the persistence contract**

```bash
git add supabase/migrations/20260823050000_conversational_trading_continuity.sql supabase/schema.sql lib/types.ts lib/dashboard-data.ts tests/conversation-continuity.test.mts package.json
git commit -m "feat: persist conversational trading state"
```

---

### Task 2: Normalize SL/TP units and make onboarding state structural

**Files:**

- Create: `lib/trading-thresholds.ts`
- Create: `tests/trading-thresholds.test.mts`
- Modify: `lib/agent-tools.ts`
- Modify: `lib/agent-tools-handlers.ts`
- Modify: `lib/system-prompt.ts`
- Modify: `lib/agent.ts`
- Modify: `tests/conversation-continuity.test.mts`
- Modify: `tests/milestone-regression.test.mts`
- Modify: `package.json`

**Interfaces:**

- Consumes: `Agent.preferred_trading_symbols` and `updateTradingDefaults` from Task 1.
- Produces:

```ts
export type TradingThresholdInput = {
  value: number;
  unit: "PERCENT" | "RATIO";
};

export function normalizeTradingThreshold(
  input: TradingThresholdInput,
  kind: "STOP_LOSS" | "TAKE_PROFIT"
): number;
```

`buildSystemPrompt` gains `preferredTradingSymbols?: string[] | null`. `save_trading_preferences` gains `symbols?: string[]` and structured `stopLoss`/`takeProfit`; `set_stop_loss_take_profit` uses the same structured threshold objects.

- [ ] **Step 1: Write failing threshold tests**

In `tests/trading-thresholds.test.mts`, assert:

```ts
assert.equal(normalizeTradingThreshold({ value: 0.10, unit: "RATIO" }, "STOP_LOSS"), 10);
assert.equal(normalizeTradingThreshold({ value: 0.15, unit: "RATIO" }, "TAKE_PROFIT"), 15);
assert.equal(normalizeTradingThreshold({ value: 0.10, unit: "PERCENT" }, "STOP_LOSS"), 0.10);
assert.throws(() => normalizeTradingThreshold({ value: 0, unit: "PERCENT" }, "STOP_LOSS"));
assert.throws(() => normalizeTradingThreshold({ value: 1.01, unit: "RATIO" }, "STOP_LOSS"));
```

Add prompt assertions showing that SL `10`, TP `15`, symbols `['ETHUSDT']`, and `tradingNotes: null` count as complete onboarding.

- [ ] **Step 2: Run targeted tests and verify failure**

Run: `npx tsx --test tests/trading-thresholds.test.mts tests/conversation-continuity.test.mts`

Expected: FAIL because the normalizer and prompt parameter are absent.

- [ ] **Step 3: Implement strict threshold normalization**

Implement `normalizeTradingThreshold` with finite positive validation, `RATIO * 100`, unchanged `PERCENT`, `STOP_LOSS <= 100`, and stable decimal output. Reject unknown units at runtime even though TypeScript narrows them.

- [ ] **Step 4: Replace ambiguous numeric tool fields**

Define a reusable JSON-schema fragment in `lib/agent-tools.ts`:

```ts
const THRESHOLD_SCHEMA = {
  type: "object",
  properties: {
    value: { type: "number", exclusiveMinimum: 0 },
    unit: { type: "string", enum: ["PERCENT", "RATIO"] },
  },
  required: ["value", "unit"],
  additionalProperties: false,
} as const;
```

Use it for `stopLoss` and `takeProfit` in preference, buy, and watch tools. Add `symbols` as an array limited to the four Testnet pairs. In handlers, normalize values before persistence/watch creation, uppercase and deduplicate symbols, and allow notes to remain absent.

- [ ] **Step 5: Make the system prompt deterministic about missing fields**

Update `buildSystemPrompt` and `AgentRow`/agent select in `lib/agent.ts`. Onboarding is complete only when both defaults are non-null and `preferredTradingSymbols.length > 0`. The generated prompt must explicitly say: ask only for missing required fields; notes are optional; short confirmations continue the last proposal; preserve dominant language; do not introduce KAI again or enumerate capabilities during a pending intent; never expose internal tool names to the user; an explicit current symbol overrides saved symbols; execute a complete Testnet buy without a second conversational confirmation; one Binance order maximum per task; `0.10` without `%` in SL/TP is a ratio displayed as `10%`.

- [ ] **Step 6: Run prompt, threshold, and legacy guardrail tests**

Run: `npx tsx --test tests/trading-thresholds.test.mts tests/conversation-continuity.test.mts tests/milestone-regression.test.mts`

Expected: PASS, including the existing payment-policy prompt assertions.

- [ ] **Step 7: Commit the threshold and onboarding behavior**

```bash
git add lib/trading-thresholds.ts lib/agent-tools.ts lib/agent-tools-handlers.ts lib/system-prompt.ts lib/agent.ts tests/trading-thresholds.test.mts tests/conversation-continuity.test.mts tests/milestone-regression.test.mts package.json
git commit -m "fix: preserve structured trading preferences"
```

---

### Task 3: Reconstruct durable manual history and isolate autonomous sessions

**Files:**

- Create: `lib/conversation-history.ts`
- Modify: `lib/autonomous-sessions.ts`
- Modify: `app/api/agent/task/stream/route.ts`
- Modify: `app/api/agent/task/stop/route.ts`
- Modify: `app/api/agent/task/route.ts`
- Modify: `tests/conversation-continuity.test.mts`
- Create: `tests/autonomous-sessions.test.mts`
- Modify: `package.json`

**Interfaces:**

- Consumes: `TaskOrigin` and `TaskStatus` from Task 1.
- Produces:

```ts
export const MANUAL_HISTORY_MAX_EXCHANGES = 6;
export const MANUAL_HISTORY_MAX_CHARS = 6_000;
export const MANUAL_HISTORY_MAX_ASSISTANT_CHARS = 1_200;

export function buildManualConversationMessages(
  rowsNewestFirst: ConversationTaskRow[]
): Anthropic.MessageParam[];

export async function loadManualConversationHistory(
  agentId: string,
  beforeCreatedAt: string,
  supabase?: SupabaseClient
): Promise<Anthropic.MessageParam[]>;
```

Autonomous-session calls become `getSessionMessages(agentId, sessionId)`, `saveSessionMessages(agentId, sessionId, messages)`, `registerSessionTask(agentId, sessionId, taskId, controller)`, `clearSessionTask(agentId, sessionId, taskId)`, `getCurrentSessionTaskId(agentId, sessionId)`, and `stopSession(agentId, sessionId)`.

- [ ] **Step 1: Write failing pure history tests**

Build newest-first fixtures covering `COMPLETED`, `FAILED`, `STOPPED`, `RUNNING`, `PENDING`, `AUTONOMOUS`, and `API`. Assert chronological user/assistant pairs, exclusion rules, exactly six exchanges, exactly 6,000 total characters, assistant truncation ending in `\n[Respuesta anterior truncada]`, and the fixed uncertain-result marker:

```text
La solicitud anterior no terminó con un resultado confirmado. Verifica el estado antes de repetir una acción financiera.
```

Include the transcript prefix `0.10 en loss y 0.15 en profit → ETHUSDT → its okay` and verify the first two exchanges appear immediately before the current confirmation.

- [ ] **Step 2: Write failing session-ownership tests**

In `tests/autonomous-sessions.test.mts`, use the same `sessionId` for agents A and B. Assert B cannot read or stop A's messages/controller and that clear/save operations affect only the matching `{agentId, sessionId}`.

- [ ] **Step 3: Run both tests and verify failure**

Run: `npx tsx --test tests/conversation-continuity.test.mts tests/autonomous-sessions.test.mts`

Expected: FAIL because the history module is absent and session functions lack `agentId`.

- [ ] **Step 4: Implement the pure history builder and bounded query**

Query only the validated agent's `MANUAL_CHAT` tasks before the current task timestamp, in terminal statuses, newest first, limited to six. Defensively re-filter in `buildManualConversationMessages`, truncate assistant text including the marker inside its 1,200-character allowance, stop before exceeding 6,000 characters, then reverse accepted exchanges.

- [ ] **Step 5: Key autonomous sessions by both identifiers**

Use `JSON.stringify([agentId, sessionId])` as the map key and update every exported session function signature. Do not expose or accept model history from the browser.

- [ ] **Step 6: Wire origins and history into routes**

In the stream route, insert and select:

```ts
{
  agent_id: body.agentId,
  title: body.title,
  status: "PENDING",
  origin: body.sessionId ? "AUTONOMOUS" : "MANUAL_CHAT",
}
// select "id, created_at"
```

For manual chat call `loadManualConversationHistory(body.agentId, task.created_at)` and pass it to `runAgentTask`. For autonomous mode use the agent-scoped session calls. In the internal route insert `origin: "API"`. In stop route validate the wallet's agent before looking up or stopping its scoped session.

- [ ] **Step 7: Run the focused tests and route typecheck**

Run: `npx tsx --test tests/conversation-continuity.test.mts tests/autonomous-sessions.test.mts && npm run typecheck`

Expected: PASS.

- [ ] **Step 8: Commit the continuity layer**

```bash
git add lib/conversation-history.ts lib/autonomous-sessions.ts app/api/agent/task/stream/route.ts app/api/agent/task/stop/route.ts app/api/agent/task/route.ts tests/conversation-continuity.test.mts tests/autonomous-sessions.test.mts package.json
git commit -m "feat: preserve manual agent conversations"
```

---

### Task 4: Support quote and base quantities in the Binance client

**Files:**

- Create: `lib/binance/order-id.ts`
- Modify: `lib/binance/client.ts`
- Modify: `lib/agent-tools.ts`
- Modify: `tests/binance-testnet.test.mts`

**Interfaces:**

- Produces:

```ts
export type MarketBuyInput =
  | { quoteAmountUSDT: string; baseQuantity?: never; clientOrderId: string }
  | { quoteAmountUSDT?: never; baseQuantity: string; clientOrderId: string };

export function buildBinanceClientOrderId(taskId: string, side: "BUY" | "SELL"): string;

BinanceTestnetClient.placeMarketBuy(symbol: string, input: MarketBuyInput): Promise<BinanceOrder>;
BinanceTestnetClient.getOrderByClientOrderId(symbol: string, clientOrderId: string): Promise<BinanceOrder>;
```

- Task 5 consumes these interfaces.

- [ ] **Step 1: Add failing client tests for both buy units**

Extend `tests/binance-testnet.test.mts` with separate mocked requests. Quote mode must send `quoteOrderQty=25`, no `quantity`, and `newClientOrderId`. Base mode must send `quantity=0.001`, no `quoteOrderQty`, validate `MARKET_LOT_SIZE`, validate estimated notional, and include the deterministic ID. Assert the generated ID matches `/^kai_(buy|sell)_[a-f0-9]{24}$/` and length is at most 33.

- [ ] **Step 2: Add failing lookup/error tests**

Assert `getOrderByClientOrderId('BTCUSDT', id)` sends `origClientOrderId=id`; Binance code `-2013` becomes `ORDER_NOT_FOUND`; a duplicate client-order response becomes `DUPLICATE_CLIENT_ORDER_ID` without leaking Binance's raw body.

- [ ] **Step 3: Run the client tests and verify failure**

Run: `npx tsx --test tests/binance-testnet.test.mts`

Expected: FAIL on the old `placeMarketBuy(symbol, amount)` signature.

- [ ] **Step 4: Implement the discriminated request and deterministic ID**

`placeMarketBuy` must reject impossible runtime inputs, send exactly one of `quoteOrderQty`/`quantity`, and always send `newClientOrderId`. In base mode, reuse the client's symbol/filter helpers for `MARKET_LOT_SIZE`; fetch a reference price when needed for notional validation. Add the client-order lookup and normalized categories.

- [ ] **Step 5: Update the tool contract**

Give `buy_crypto_testnet` optional positive `amountUSDT` and `quantity` properties and document that the server requires exactly one. Add optional structured `stopLoss` and `takeProfit` from Task 2. The handler remains authoritative because the provider's supported JSON-schema subset cannot be trusted to enforce `oneOf` consistently.

- [ ] **Step 6: Run client tests and typecheck**

Run: `npx tsx --test tests/binance-testnet.test.mts && npm run typecheck`

Expected: PASS after updating existing client call sites.

- [ ] **Step 7: Commit the client contract**

```bash
git add lib/binance/order-id.ts lib/binance/client.ts lib/agent-tools.ts tests/binance-testnet.test.mts
git commit -m "feat: support quote and base testnet buys"
```

---

### Task 5: Reserve one trade per task and create the watch with the fill

**Files:**

- Create: `lib/binance/trade-requests.ts`
- Modify: `lib/agent-tools-handlers.ts`
- Modify: `lib/binance/position-watches.ts`
- Create: `tests/binance-trade-execution.test.mts`
- Modify: `tests/binance-position-watch.test.mts`
- Modify: `package.json`

**Interfaces:**

- Consumes: `normalizeTradingThreshold`, `MarketBuyInput`, `buildBinanceClientOrderId`, and the unique indexes from Tasks 1/2/4.
- Produces:

```ts
export interface PersistedTradeRequest {
  version: 1;
  requestSource: "AGENT_TASK";
  action: "BUY" | "SELL";
  symbol: string;
  amountMode: "QUOTE_USDT" | "BASE_ASSET";
  amountValue: string;
  estimatedTradeValueUSDT: string;
  clientOrderId: string;
  stopLossPct?: string;
  takeProfitPct?: string;
}

export async function reserveTaskTradeRequest(
  agentId: string,
  taskId: string,
  request: PersistedTradeRequest
): Promise<{ created: boolean; request: PersistedTradeRequest }>;

export async function ensurePositionWatch(
  input: CreatePositionWatchInput
): Promise<{ watch: PositionWatch; created: boolean }>;

export async function getPositionWatchBySourceOrder(
  agentId: string,
  sourceOrderId: string
): Promise<PositionWatch | null>;
```

- [ ] **Step 1: Write failing handler tests with injected dependencies**

Create `tests/binance-trade-execution.test.mts`. Use fakes for Binance, policy, event reservation, defaults, and watch creation. Cover exactly-one input validation, `25 USDT` quote mode, `0.001 BTC` base mode, `0.05 BTC × 76,000 = 3,800 USDT` policy rejection with zero order POSTs, and persisted `amountMode`/requested/estimated values.

- [ ] **Step 2: Add failing idempotency/watch tests**

Assert two dispatches with the same `taskId` reserve once and submit once; a duplicate client ID queries the existing order; a filled buy derives entry price from `cummulativeQuoteQty / executedQty`, creates one watch using explicit thresholds or saved defaults, and starts the watcher. Assert a watch-creation failure returns `TESTNET_TRADE_EXECUTED_WITHOUT_WATCH` with a warning and never makes a second buy.

- [ ] **Step 3: Run the focused tests and verify failure**

Run: `npx tsx --test tests/binance-trade-execution.test.mts tests/binance-position-watch.test.mts`

Expected: FAIL because reservations, automatic protection, and dependency seams are absent.

- [ ] **Step 4: Implement atomic trade reservation**

`reserveTaskTradeRequest` inserts the `trade_requested` event with the full `PersistedTradeRequest`. On Postgres `23505`, load and return the existing event instead of inserting or submitting. The handler must compare the existing reservation and return its reconciliation-safe result; it must never replace it with a new symbol or amount in the same task.

- [ ] **Step 5: Resolve amount and protection before policy/submission**

Require exactly one positive `amountUSDT` or `quantity`. Quote mode uses the value directly. Base mode gets current price and multiplies exact decimal strings to compute `estimatedTradeValueUSDT` before `evaluateBinanceTradePolicy`. Resolve explicit normalized thresholds first; otherwise load the agent's persisted defaults. Reserve the request before sending to Binance.

- [ ] **Step 6: Submit once and create protection in the same handler**

Use the deterministic client ID. On duplicate ID, call `getOrderByClientOrderId`; do not submit again. For a `FILLED` buy with at least one threshold, derive entry and quantity only from Binance's order record, call `ensurePositionWatch`, start the watcher, log `position_watch_created`, and include the watch in the tool result. Return a non-error executed-without-watch warning if protection cannot be created after the fill.

- [ ] **Step 7: Make watch creation idempotent under races**

Implement `getPositionWatchBySourceOrder`. `ensurePositionWatch` returns an existing row first; on an insert `23505`, fetches the winner and returns `{ created: false }`. It must not overwrite an existing watch's thresholds.

- [ ] **Step 8: Run focused and existing Binance tests**

Run: `npx tsx --test tests/binance-trade-execution.test.mts tests/binance-position-watch.test.mts tests/binance-testnet.test.mts`

Expected: PASS.

- [ ] **Step 9: Commit execution and watch atomicity**

```bash
git add lib/binance/trade-requests.ts lib/agent-tools-handlers.ts lib/binance/position-watches.ts tests/binance-trade-execution.test.mts tests/binance-position-watch.test.mts package.json
git commit -m "fix: execute and protect one testnet trade"
```

---

### Task 6: Reconcile interrupted orders without resubmission

**Files:**

- Create: `lib/binance/reconciliation.ts`
- Create: `app/api/agent/task/reconcile/route.ts`
- Create: `tests/binance-reconciliation.test.mts`
- Modify: `package.json`

**Interfaces:**

- Consumes: persisted trade requests and idempotent watches from Task 5.
- Produces:

```ts
export type TradeReconciliationResult =
  | { status: "EXECUTED"; order: ReconciledOrder }
  | { status: "EXECUTED_WITH_WATCH"; order: ReconciledOrder; watch: PositionWatch; repaired: boolean }
  | { status: "EXECUTED_WITHOUT_WATCH"; order: ReconciledOrder; warning: string }
  | { status: "NOT_EXECUTED" }
  | { status: "UNKNOWN"; warning: string };

export async function reconcileTestnetTrade(input: {
  agentId: string;
  taskId: string;
}): Promise<TradeReconciliationResult>;
```

`POST /api/agent/task/reconcile` accepts the strict body `{ taskId: z.uuid() }`.

- [ ] **Step 1: Write failing service tests for all five states**

Use injected fake request storage, Binance lookup, and watch storage. Cover `EXECUTED`, existing and repaired `EXECUTED_WITH_WATCH`, failed repair `EXECUTED_WITHOUT_WATCH`, Binance `ORDER_NOT_FOUND` as `NOT_EXECUTED`, and timeout/network/ambiguous errors as `UNKNOWN`. Assert no branch exposes or invokes `placeMarketBuy`/`placeMarketSell`.

- [ ] **Step 2: Write failing route contract/ownership tests**

Assert the route requires the dashboard session, same-origin request, strict UUID body, a task owned by the wallet's agent, and returns `403` for a foreign task. Route code should delegate only after ownership succeeds.

- [ ] **Step 3: Run the reconciliation test and verify failure**

Run: `npx tsx --test tests/binance-reconciliation.test.mts`

Expected: FAIL because neither service nor route exists.

- [ ] **Step 4: Implement the dependency-injected reconciliation service**

Load the task's saved reservation, query Binance only with `origClientOrderId`, and map the result exactly. For a filled protected BUY, load the watch by `{agentId, sourceOrderId}` and call `ensurePositionWatch` when absent. If repair fails, return the explicit warning state while keeping the trade classified as executed.

- [ ] **Step 5: Implement the authenticated POST route**

Follow the existing stream route's `getSessionAddress`, `requireSameOrigin`, rate-limit, strict Zod parse, and `getAgentByOwner` patterns. Query `tasks` by `taskId`, verify `task.agent_id === ownAgent.id`, call the service, and return `noStoreJson`. Do not accept `agentId`, symbol, amount, or title from the browser.

- [ ] **Step 6: Run reconciliation, type, and lint checks**

Run: `npx tsx --test tests/binance-reconciliation.test.mts && npm run typecheck && npx eslint app/api/agent/task/reconcile/route.ts lib/binance/reconciliation.ts`

Expected: PASS.

- [ ] **Step 7: Commit reconciliation**

```bash
git add lib/binance/reconciliation.ts app/api/agent/task/reconcile/route.ts tests/binance-reconciliation.test.mts package.json
git commit -m "feat: reconcile interrupted testnet trades"
```

---

### Task 7: Persist STOPPED and give interrupted streams a safe UI state

**Files:**

- Create: `lib/agent-chat-stream.ts`
- Modify: `lib/agent.ts`
- Modify: `app/api/agent/task/stop/route.ts`
- Modify: `components/dashboard/agent-chat.tsx`
- Modify: `app/dashboard/tasks/page.tsx`
- Modify: `components/dashboard/event-row.tsx`
- Modify: `components/dashboard/activity-feed.tsx`
- Create: `tests/agent-chat-stream.test.mts`
- Modify: `tests/conversation-continuity.test.mts`
- Modify: `package.json`

**Interfaces:**

- Consumes: `STOPPED`, `task_stopped`, and `TradeReconciliationResult`.
- Produces:

```ts
export const INTERRUPTED_TASK_COPY = "La conexión se interrumpió. Estoy verificando el estado de la tarea; no la repetiré automáticamente.";
export const STOPPED_TASK_COPY = "Solicitud detenida.";

export function isAbortLikeError(error: unknown): boolean;
export async function readTaskEventStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: TaskStreamEvent) => void
): Promise<{ receivedDone: boolean }>;
export async function reconcileInterruptedTask(
  taskId: string,
  fetchImpl?: typeof fetch
): Promise<TradeReconciliationResult>;
```

- [ ] **Step 1: Write failing stream-helper tests**

Cover `DOMException`/`Error` named `AbortError`, messages containing `aborted`, `abort`, `canceled`, or `cancelled`, and a non-abort `boom`. Feed NDJSON split across chunks, a terminal event without a trailing newline, and EOF after text without `done`; assert the parser returns `receivedDone: false` only for the last case.

- [ ] **Step 2: Write failing reconciliation-client tests**

Assert exactly one `POST /api/agent/task/reconcile`, `cache: 'no-store'`, a ten-second timeout signal, and a JSON body containing only `{ taskId }`. Assert the helper never calls the streaming route and has no `title` parameter.

- [ ] **Step 3: Run the stream test and verify failure**

Run: `npx tsx --test tests/agent-chat-stream.test.mts`

Expected: FAIL because the helper module is absent.

- [ ] **Step 4: Implement the stream and presentation helpers**

Parse complete buffered lines and the final non-newline line. Export pure presentation mapping so `STOPPED` uses `Solicitud detenida.` with neutral tone, `FAILED` alone is destructive, and each reconciliation status has explicit Spanish copy. `EXECUTED_WITHOUT_WATCH` must direct the user to repair protection; `UNKNOWN` must require a new explicit instruction and never offer automatic retry.

- [ ] **Step 5: Persist STOPPED through the agent and stop route**

Make `AgentTaskStoppedError` reachable for every abort by keeping `throwIfStopped` inside the classified `try`. Persist `{ status: 'STOPPED', result: 'Task stopped by user.', completed_at, checkpoint: null }`, emit `task_stopped`, and set the agent to `IDLE`. Treat already stopped tasks as terminal. The stop route updates only `PENDING`/`RUNNING` to `STOPPED`, never `FAILED`.

- [ ] **Step 6: Replace chat booleans with terminal-aware phases**

Represent local exchanges as `STREAMING | VERIFYING | COMPLETED | STOPPED | FAILED | UNCONFIRMED`. Keep the form disabled while reconciling. If EOF arrives without `done`, or an abort-like transport error occurs after `task_created`, set `VERIFYING`, show `INTERRUPTED_TASK_COPY`, call reconciliation once, map its result, refresh, and then unlock. If no real task ID arrived, show the safe copy and refresh without calling reconciliation. Never recursively call `submit`.

- [ ] **Step 7: Render stopped tasks and events neutrally**

Persisted manual and autonomous displays must not put `STOPPED` into their error field. Add neutral `STOPPED` badge/copy on the tasks page and add `task_stopped` to `EventType`, `event-row`, and the Tasks category in `activity-feed`.

- [ ] **Step 8: Run focused UI/state tests and static checks**

Run: `npx tsx --test tests/agent-chat-stream.test.mts tests/conversation-continuity.test.mts && npm run typecheck && npx eslint components/dashboard/agent-chat.tsx app/dashboard/tasks/page.tsx components/dashboard/event-row.tsx components/dashboard/activity-feed.tsx lib/agent-chat-stream.ts`

Expected: PASS; static source assertions confirm no raw abort copy and no `FAILED` write in the stop route.

- [ ] **Step 9: Commit the safe interruption UX**

```bash
git add lib/agent-chat-stream.ts lib/agent.ts app/api/agent/task/stop/route.ts components/dashboard/agent-chat.tsx app/dashboard/tasks/page.tsx components/dashboard/event-row.tsx components/dashboard/activity-feed.tsx tests/agent-chat-stream.test.mts tests/conversation-continuity.test.mts package.json
git commit -m "fix: reconcile interrupted agent tasks safely"
```

---

### Task 8: Lock the supplied transcript as an acceptance regression

**Files:**

- Create: `tests/conversational-trading.test.mts`
- Modify: `package.json`
- Modify: `docs/superpowers/specs/2026-08-23-conversational-trading-continuity-design.md`

**Interfaces:**

- Consumes all prior public helpers and contracts; produces no new runtime interface.

- [ ] **Step 1: Write the full deterministic transcript test**

Use completed `MANUAL_CHAT` rows for the exact progression: ratio thresholds, `ETHUSDT`, short confirmation, then `Compra 25 USDT de BTC en Binance testnet`. Assert the history alternates user/assistant in order, the short confirmation sees the immediately preceding proposal, and the prompt marks symbols + SL + TP complete with notes null. Add a second branch for `Compra 0.05 BTC ...`: assert the tool schema supports `quantity` and policy evaluation receives the base quantity's estimated USDT value.

- [ ] **Step 2: Assert behavioral prompt invariants**

Check that the system input explicitly covers `sí`, `ok`, `okay`, `its okay`, `confirmo`, `i confirm it`; preserves the dominant language; asks only missing fields; hides internal tool names in user-facing prose; executes a complete order without another conversational confirmation; and allows only one Binance order per task. Do not make a live LLM/network call—the deterministic contract and history supplied to it are the regression boundary.

- [ ] **Step 3: Run the acceptance test and resolve only genuine contract gaps**

Run: `npx tsx --test tests/conversational-trading.test.mts`

Expected: PASS after Tasks 1–7. If it fails, change the relevant production helper, not the expected transcript semantics.

- [ ] **Step 4: Register every new test and run the complete static verification suite**

Ensure `package.json` includes all new test files exactly once. Run, without starting either app:

```bash
npm test
npm run typecheck
npm run lint
git diff --check
```

Expected: all commands exit 0. Inspect `git status --short` and confirm every remaining unrelated dirty file is untouched.

- [ ] **Step 5: Update the spec status and commit acceptance coverage**

Change the spec status to `Implementado y verificado` only after the complete suite passes.

```bash
git add tests/conversational-trading.test.mts package.json docs/superpowers/specs/2026-08-23-conversational-trading-continuity-design.md
git commit -m "test: cover conversational trading continuity"
```
