import { getSupabaseClient } from "@/lib/supabase-client";
import type { Agent, AgentEvent, Task } from "@/lib/types";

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

/** Returns the first agent (by creation order) — this MVP assumes a single demo agent, matching supabase/seed.sql. */
export async function getPrimaryAgent(): Promise<Agent | null> {
  const { data, error } = await getSupabaseClient()
    .from("agents")
    .select("id, name, status, wallet_address, daily_budget, approval_threshold, created_at")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load agent: ${error.message}`);
  return (data as Agent | null) ?? null;
}

export async function getAgentById(agentId: string): Promise<Agent | null> {
  const { data, error } = await getSupabaseClient()
    .from("agents")
    .select("id, name, status, wallet_address, daily_budget, approval_threshold, created_at")
    .eq("id", agentId)
    .maybeSingle();
  if (error) throw new Error(`Could not load agent: ${error.message}`);
  return (data as Agent | null) ?? null;
}

export async function createAgent(input: {
  name: string;
  dailyBudget: string;
  approvalThreshold: string;
}): Promise<Agent> {
  const { data, error } = await getSupabaseClient()
    .from("agents")
    .insert({
      name: input.name,
      status: "IDLE",
      daily_budget: input.dailyBudget,
      approval_threshold: input.approvalThreshold,
    })
    .select("id, name, status, wallet_address, daily_budget, approval_threshold, created_at")
    .single();
  if (error || !data) throw new Error(`Could not create agent: ${error?.message ?? "no record returned"}`);
  return data as Agent;
}

export async function getTasks(agentId: string, limit = 50): Promise<Task[]> {
  const { data, error } = await getSupabaseClient()
    .from("tasks")
    .select("id, agent_id, title, status, created_at, completed_at, result")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load tasks: ${error.message}`);
  return (data ?? []) as Task[];
}

export async function getTask(taskId: string): Promise<Task | null> {
  const { data, error } = await getSupabaseClient()
    .from("tasks")
    .select("id, agent_id, title, status, created_at, completed_at, result")
    .eq("id", taskId)
    .maybeSingle();
  if (error) throw new Error(`Could not load task: ${error.message}`);
  return (data as Task | null) ?? null;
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
