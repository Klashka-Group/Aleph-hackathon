import { getSupabaseClient } from "@/lib/supabase-client";
import type { Agent, AgentEvent, Task } from "@/lib/types";
import type { LlmProvider } from "@/lib/llm-client";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto";

export interface LlmSettings {
  provider: LlmProvider | null;
  /** Never the real key — last 4 chars only, or null if none is configured. */
  maskedKey: string | null;
}

/**
 * Server-side data-reading helpers for the dashboard (M5).
 *
 * Deliberate architecture choice: the dashboard's Server Components import
 * these functions (and lib/wallet.ts, lib/guardrails.ts, lib/approvals.ts)
 * directly, in-process, rather than fetching the existing internal-key-gated
 * API routes (/api/wallet, /api/guardrails, /api/approvals, /api/agent/*)
 * over HTTP. Those routes require INTERNAL_API_KEY — a browser-side
 * fetch() would have to embed that secret in client JS, defeating its
 * purpose as a server-only credential. Server Components run only on the
 * server, so calling the same underlying lib/ functions directly is both
 * simpler and strictly more secure. Mutations use Server Actions
 * (lib/dashboard-actions.ts) for the same reason.
 */

/**
 * Returns the agent owned by this wallet address, or null if this wallet
 * hasn't created one yet. Every human dashboard session is scoped to
 * exactly one agent this way — tasks/events/transactions/policies are
 * already scoped by agent_id via foreign keys, so this is the one place
 * per-wallet isolation actually happens (see
 * supabase/migrations/20260822230000_agent_owner_isolation.sql).
 */
export async function getAgentByOwner(ownerAddress: string): Promise<Agent | null> {
  const { data, error } = await getSupabaseClient()
    .from("agents")
    .select(
      "id, name, status, wallet_address, daily_budget, approval_threshold, default_stop_loss_pct, default_take_profit_pct, preferred_trading_symbols, trading_notes, created_at"
    )
    .eq("owner_address", ownerAddress.toLowerCase())
    .maybeSingle();
  if (error) throw new Error(`Could not load agent: ${error.message}`);
  return (data as Agent | null) ?? null;
}

export async function getAgentById(agentId: string): Promise<Agent | null> {
  const { data, error } = await getSupabaseClient()
    .from("agents")
    .select(
      "id, name, status, wallet_address, daily_budget, approval_threshold, default_stop_loss_pct, default_take_profit_pct, preferred_trading_symbols, trading_notes, created_at"
    )
    .eq("id", agentId)
    .maybeSingle();
  if (error) throw new Error(`Could not load agent: ${error.message}`);
  return (data as Agent | null) ?? null;
}

export async function createAgent(input: {
  name: string;
  dailyBudget: string;
  approvalThreshold: string;
  ownerAddress: string;
}): Promise<Agent> {
  const { data, error } = await getSupabaseClient()
    .from("agents")
    .insert({
      name: input.name,
      status: "IDLE",
      daily_budget: input.dailyBudget,
      approval_threshold: input.approvalThreshold,
      owner_address: input.ownerAddress.toLowerCase(),
    })
    .select(
      "id, name, status, wallet_address, daily_budget, approval_threshold, default_stop_loss_pct, default_take_profit_pct, preferred_trading_symbols, trading_notes, created_at"
    )
    .single();
  if (error || !data) throw new Error(`Could not create agent: ${error?.message ?? "no record returned"}`);
  return data as Agent;
}

export async function getTasks(agentId: string, limit = 50): Promise<Task[]> {
  const { data, error } = await getSupabaseClient()
    .from("tasks")
    .select("id, agent_id, title, status, origin, created_at, completed_at, result")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load tasks: ${error.message}`);
  return (data ?? []) as Task[];
}

export async function getTask(taskId: string): Promise<Task | null> {
  const { data, error } = await getSupabaseClient()
    .from("tasks")
    .select("id, agent_id, title, status, origin, created_at, completed_at, result")
    .eq("id", taskId)
    .maybeSingle();
  if (error) throw new Error(`Could not load task: ${error.message}`);
  return (data as Task | null) ?? null;
}

/** Reads Settings' stored LLM config for display — decrypts only to compute a masked hint, never returns the real key. */
export async function getLlmSettings(agentId: string): Promise<LlmSettings> {
  const { data, error } = await getSupabaseClient()
    .from("agents")
    .select("llm_provider, llm_api_key_encrypted")
    .eq("id", agentId)
    .maybeSingle();
  if (error) throw new Error(`Could not load LLM settings: ${error.message}`);
  if (!data?.llm_api_key_encrypted) return { provider: data?.llm_provider ?? null, maskedKey: null };
  try {
    return { provider: data.llm_provider, maskedKey: maskSecret(decryptSecret(data.llm_api_key_encrypted)) };
  } catch {
    return { provider: data.llm_provider, maskedKey: "••••????" };
  }
}

/** Encrypts and stores this agent's own LLM provider + API key. Pass apiKey: null to clear it (falls back to the server's .env key). */
export async function updateLlmSettings(
  agentId: string,
  input: { provider: LlmProvider; apiKey: string | null }
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("agents")
    .update({
      llm_provider: input.provider,
      llm_api_key_encrypted: input.apiKey ? encryptSecret(input.apiKey) : null,
    })
    .eq("id", agentId);
  if (error) throw new Error(`Could not save LLM settings: ${error.message}`);
}

/**
 * Stores this agent's default stop-loss/take-profit percentages, and
 * optionally its free-form trading notes (preferred symbols, risk
 * tolerance, anything else important the user told KAI in chat — see the
 * save_trading_preferences tool in lib/agent-tools-handlers.ts). These are
 * included in the system prompt (see lib/system-prompt.ts) so the agent
 * applies them automatically after a Testnet BUY unless the user's own
 * instruction specifies different thresholds for that trade. Pass null to
 * clear a field, or omit it (undefined) to leave it unchanged — the Settings
 * form always passes both stop-loss/take-profit explicitly, while the
 * save_trading_preferences tool only passes whichever fields the user
 * actually answered.
 */
export async function updateTradingDefaults(
  agentId: string,
  input: {
    defaultStopLossPct?: string | null;
    defaultTakeProfitPct?: string | null;
    preferredTradingSymbols?: string[];
    tradingNotes?: string | null;
  }
): Promise<void> {
  const update: Record<string, string | string[] | null> = {};
  if (input.defaultStopLossPct !== undefined) update.default_stop_loss_pct = input.defaultStopLossPct;
  if (input.defaultTakeProfitPct !== undefined) update.default_take_profit_pct = input.defaultTakeProfitPct;
  if (input.preferredTradingSymbols !== undefined) update.preferred_trading_symbols = input.preferredTradingSymbols;
  if (input.tradingNotes !== undefined) update.trading_notes = input.tradingNotes;
  if (Object.keys(update).length === 0) return;
  const { error } = await getSupabaseClient().from("agents").update(update).eq("id", agentId);
  if (error) throw new Error(`Could not save trading defaults: ${error.message}`);
}

export async function getRecentEvents(agentId: string, limit = 20): Promise<AgentEvent[]> {
  const { data, error } = await getSupabaseClient()
    .from("events")
    .select("id, agent_id, task_id, event_type, details, timestamp")
    .eq("agent_id", agentId)
    .order("timestamp", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load events: ${error.message}`);
  return (data ?? []) as AgentEvent[];
}
