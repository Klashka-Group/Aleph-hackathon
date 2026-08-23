import { getSupabaseClient } from "@/lib/supabase-client";

/**
 * Pure Supabase data-access layer for stop-loss/take-profit position
 * watches (mirrors lib/wallet.ts / lib/approvals.ts's separation of DB
 * access from tool dispatch). lib/binance/position-watcher.ts is the only
 * caller that mutates watch status; this file just wraps the SQL.
 */

export type PositionWatchStatus =
  | "OPEN"
  | "TRIGGERED_SELLING"
  | "CLOSED_STOP_LOSS"
  | "CLOSED_TAKE_PROFIT"
  | "CLOSED_MANUAL"
  | "CLOSED_ERROR";

export interface PositionWatch {
  id: string;
  agentId: string;
  taskId: string | null;
  symbol: string;
  sourceOrderId: string;
  entryPrice: string;
  quantity: string;
  stopLossPct: string | null;
  takeProfitPct: string | null;
  status: PositionWatchStatus;
  consecutiveFailures: number;
  lastError: string | null;
  triggeredAt: string | null;
  closedAt: string | null;
  closeOrderId: string | null;
  closePrice: string | null;
  createdAt: string;
  updatedAt: string;
}

/** After this many consecutive trigger failures, a watch gives up instead of retrying forever. */
export const WATCH_FAILURE_THRESHOLD = 3;

/** Pure decision used by revertWatchToOpen — kept separate so it's unit-testable without Supabase. */
export function shouldCloseAfterFailure(consecutiveFailures: number): boolean {
  return consecutiveFailures >= WATCH_FAILURE_THRESHOLD;
}

// A single literal (not a `+` concatenation) so TS infers a string-literal
// type for this const — supabase-js's .select() overloads need that to
// type-check the returned row shape instead of falling back to an
// unresolvable GenericStringError.
const COLUMNS =
  "id, agent_id, task_id, symbol, source_order_id, entry_price, quantity, stop_loss_pct, take_profit_pct, status, consecutive_failures, last_error, triggered_at, closed_at, close_order_id, close_price, created_at, updated_at";

interface PositionWatchRow {
  id: string;
  agent_id: string;
  task_id: string | null;
  symbol: string;
  source_order_id: string;
  entry_price: string;
  quantity: string;
  stop_loss_pct: string | null;
  take_profit_pct: string | null;
  status: PositionWatchStatus;
  consecutive_failures: number;
  last_error: string | null;
  triggered_at: string | null;
  closed_at: string | null;
  close_order_id: string | null;
  close_price: string | null;
  created_at: string;
  updated_at: string;
}

function fromRow(row: PositionWatchRow): PositionWatch {
  return {
    id: row.id,
    agentId: row.agent_id,
    taskId: row.task_id,
    symbol: row.symbol,
    sourceOrderId: row.source_order_id,
    entryPrice: row.entry_price,
    quantity: row.quantity,
    stopLossPct: row.stop_loss_pct,
    takeProfitPct: row.take_profit_pct,
    status: row.status,
    consecutiveFailures: row.consecutive_failures,
    lastError: row.last_error,
    triggeredAt: row.triggered_at,
    closedAt: row.closed_at,
    closeOrderId: row.close_order_id,
    closePrice: row.close_price,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createPositionWatch(input: {
  agentId: string;
  taskId?: string;
  symbol: string;
  sourceOrderId: string;
  entryPrice: string;
  quantity: string;
  stopLossPct?: string;
  takeProfitPct?: string;
}): Promise<PositionWatch> {
  const { data, error } = await getSupabaseClient()
    .from("position_watches")
    .insert({
      agent_id: input.agentId,
      task_id: input.taskId ?? null,
      symbol: input.symbol,
      source_order_id: input.sourceOrderId,
      entry_price: input.entryPrice,
      quantity: input.quantity,
      stop_loss_pct: input.stopLossPct ?? null,
      take_profit_pct: input.takeProfitPct ?? null,
    })
    .select(COLUMNS)
    .single();
  if (error || !data) throw new Error(`Could not create position watch: ${error?.message ?? "no record returned"}`);
  return fromRow(data as PositionWatchRow);
}

export async function listPositionWatches(agentId: string): Promise<PositionWatch[]> {
  const { data, error } = await getSupabaseClient()
    .from("position_watches")
    .select(COLUMNS)
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load position watches: ${error.message}`);
  return (data ?? []).map((row) => fromRow(row as PositionWatchRow));
}

/** Used by the watcher's poll loop — every OPEN watch across every agent. */
export async function getOpenPositionWatches(): Promise<PositionWatch[]> {
  const { data, error } = await getSupabaseClient()
    .from("position_watches")
    .select(COLUMNS)
    .eq("status", "OPEN");
  if (error) throw new Error(`Could not load open position watches: ${error.message}`);
  return (data ?? []).map((row) => fromRow(row as PositionWatchRow));
}

/**
 * Optimistic claim: flips OPEN -> TRIGGERED_SELLING only if it's still OPEN.
 * If two poll ticks race on the same watch, only one UPDATE matches a row —
 * the loser gets back an empty array and must not sell.
 */
export async function claimWatchForTrigger(id: string): Promise<PositionWatch | null> {
  const { data, error } = await getSupabaseClient()
    .from("position_watches")
    .update({ status: "TRIGGERED_SELLING", triggered_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "OPEN")
    .select(COLUMNS);
  if (error) throw new Error(`Could not claim position watch: ${error.message}`);
  const row = (data ?? [])[0] as PositionWatchRow | undefined;
  return row ? fromRow(row) : null;
}

/**
 * A claimed watch failed to sell (policy rejection or a submit error).
 * Increments consecutive_failures; below WATCH_FAILURE_THRESHOLD it reverts
 * to OPEN so the next poll retries, at/above it gives up as CLOSED_ERROR
 * instead of retrying forever.
 */
export async function revertWatchToOpen(id: string, reason: string): Promise<{ closed: boolean }> {
  const supabase = getSupabaseClient();
  const { data: current, error: readError } = await supabase
    .from("position_watches")
    .select("consecutive_failures")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw new Error(`Could not read position watch: ${readError.message}`);
  const nextFailures = (current?.consecutive_failures ?? 0) + 1;
  const closed = shouldCloseAfterFailure(nextFailures);
  const { error } = await supabase
    .from("position_watches")
    .update({
      status: closed ? "CLOSED_ERROR" : "OPEN",
      consecutive_failures: nextFailures,
      last_error: reason,
      closed_at: closed ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw new Error(`Could not update position watch after failure: ${error.message}`);
  return { closed };
}

export async function closePositionWatch(input: {
  id: string;
  status: "CLOSED_STOP_LOSS" | "CLOSED_TAKE_PROFIT";
  closeOrderId: string;
  closePrice: string;
}): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("position_watches")
    .update({
      status: input.status,
      close_order_id: input.closeOrderId,
      close_price: input.closePrice,
      closed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id);
  if (error) throw new Error(`Could not close position watch: ${error.message}`);
}

/** Ownership-checked manual cancel — only cancels a watch that still belongs to this agent and is still OPEN. */
export async function cancelPositionWatch(id: string, agentId: string): Promise<PositionWatch | null> {
  const { data, error } = await getSupabaseClient()
    .from("position_watches")
    .update({ status: "CLOSED_MANUAL", closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("agent_id", agentId)
    .eq("status", "OPEN")
    .select(COLUMNS);
  if (error) throw new Error(`Could not cancel position watch: ${error.message}`);
  const row = (data ?? [])[0] as PositionWatchRow | undefined;
  return row ? fromRow(row) : null;
}
