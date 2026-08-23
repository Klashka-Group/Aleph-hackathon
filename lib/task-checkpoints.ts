import type Anthropic from "@anthropic-ai/sdk";
import type { SerializedAgentExecutionContext } from "@/lib/agent-tools-handlers";
import { getSupabaseClient } from "@/lib/supabase-client";

export type CheckpointState = "PENDING" | "RESUMING" | "COMPLETED" | "FAILED";

export interface AgentTaskCheckpoint {
  taskId: string;
  agentId: string;
  approvalId: string | null;
  messages: Anthropic.MessageParam[];
  executionContext: SerializedAgentExecutionContext;
  allowedOrigin: string | null;
  state: CheckpointState;
}

interface CheckpointRow {
  task_id: string;
  agent_id: string;
  approval_id: string | null;
  messages: unknown;
  execution_context: unknown;
  allowed_origin: string | null;
  state: CheckpointState;
}

function asMessages(value: unknown): Anthropic.MessageParam[] | null {
  return Array.isArray(value) ? (value as Anthropic.MessageParam[]) : null;
}

function asExecutionContext(value: unknown): SerializedAgentExecutionContext {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { pendingX402: {} };
  const pendingX402 = (value as { pendingX402?: unknown }).pendingX402;
  return pendingX402 && typeof pendingX402 === "object" && !Array.isArray(pendingX402)
    ? { pendingX402: pendingX402 as SerializedAgentExecutionContext["pendingX402"] }
    : { pendingX402: {} };
}

function toCheckpoint(row: CheckpointRow): AgentTaskCheckpoint | null {
  const messages = asMessages(row.messages);
  if (!messages) return null;
  return {
    taskId: row.task_id,
    agentId: row.agent_id,
    approvalId: row.approval_id,
    messages,
    executionContext: asExecutionContext(row.execution_context),
    allowedOrigin: row.allowed_origin,
    state: row.state,
  };
}

/** Persists the exact LLM/tool state before the agent yields for a human decision. */
export async function saveApprovalCheckpoint(input: {
  taskId: string;
  agentId: string;
  approvalId: string;
  messages: Anthropic.MessageParam[];
  executionContext: SerializedAgentExecutionContext;
  allowedOrigin?: string;
}): Promise<void> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();
  const { error: checkpointError } = await supabase.from("agent_task_checkpoints").upsert({
    task_id: input.taskId,
    agent_id: input.agentId,
    approval_id: input.approvalId,
    messages: input.messages,
    execution_context: input.executionContext,
    allowed_origin: input.allowedOrigin ?? null,
    state: "PENDING",
    updated_at: now,
  });
  if (checkpointError) throw new Error(`Could not save approval checkpoint: ${checkpointError.message}`);

  const { error: taskError } = await supabase
    .from("tasks")
    .update({ status: "AWAITING_APPROVAL" })
    .eq("id", input.taskId);
  if (taskError) throw new Error(`Could not pause task for approval: ${taskError.message}`);
}

export async function claimApprovalCheckpoint(approvalId: string): Promise<AgentTaskCheckpoint | null> {
  const { data, error } = await getSupabaseClient()
    .from("agent_task_checkpoints")
    .update({ state: "RESUMING", updated_at: new Date().toISOString() })
    .eq("approval_id", approvalId)
    .eq("state", "PENDING")
    .select("task_id, agent_id, approval_id, messages, execution_context, allowed_origin, state")
    .maybeSingle();
  if (error) throw new Error(`Could not claim approval checkpoint: ${error.message}`);
  return data ? toCheckpoint(data as CheckpointRow) : null;
}

export async function finishApprovalCheckpoint(taskId: string, state: "COMPLETED" | "FAILED"): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("agent_task_checkpoints")
    .update({ state, updated_at: new Date().toISOString() })
    .eq("task_id", taskId)
    .eq("state", "RESUMING");
  if (error) throw new Error(`Could not finalize approval checkpoint: ${error.message}`);
}
