import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase-client";
import { createAgentCompletionStream, type LlmOverride, type LlmProvider, type StreamDelta } from "@/lib/llm-client";
import { AGENT_TOOLS } from "@/lib/agent-tools";
import { buildSystemPrompt } from "@/lib/system-prompt";
import { createExecutionContext, dispatchToolCall } from "@/lib/agent-tools-handlers";
import { decryptSecret } from "@/lib/crypto";

const MAX_ITERATIONS = 50;
const MAX_LLM_RETRIES = 3;

export type AgentLoopOutcome =
  | { outcome: "COMPLETED"; result: string }
  | { outcome: "AWAITING_APPROVAL"; transactionId: string; approvalId: string }
  | { outcome: "STOPPED"; reason: string }
  | { outcome: "MAX_ITERATIONS_REACHED" }
  | { outcome: "FAILED"; reason: string };

interface TaskRow {
  id: string;
  agent_id: string;
  title: string;
  status: string;
}

interface AgentRow {
  id: string;
  daily_budget: string | number;
  approval_threshold: string | number;
  llm_provider: LlmProvider | null;
  llm_api_key_encrypted: string | null;
}

class AgentTaskStoppedError extends Error {
  constructor() {
    super("Task stopped by user.");
    this.name = "AgentTaskStoppedError";
  }
}

function throwIfStopped(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AgentTaskStoppedError();
}

/** Decrypts this agent's Settings-configured LLM key, if any — falls back to the shared .env key when unset. */
function resolveLlmOverride(agent: AgentRow): LlmOverride | undefined {
  if (!agent.llm_provider || !agent.llm_api_key_encrypted) return undefined;
  try {
    return { provider: agent.llm_provider, apiKey: decryptSecret(agent.llm_api_key_encrypted) };
  } catch {
    // A misconfigured/rotated ENCRYPTION_KEY shouldn't hard-fail the task —
    // just fall back to the server's own default provider/key.
    return undefined;
  }
}

async function logEvent(
  agentId: string,
  taskId: string,
  eventType: string,
  details: Record<string, unknown>
): Promise<void> {
  const { error } = await getSupabaseClient().from("events").insert({
    agent_id: agentId,
    task_id: taskId,
    event_type: eventType,
    details,
  });
  if (error) throw new Error(`Could not write agent event: ${error.message}`);
}

async function withRetry<T>(
  operation: () => Promise<T>,
  attempts = MAX_LLM_RETRIES,
  signal?: AbortSignal
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      throwIfStopped(signal);
      return await operation();
    } catch (error) {
      if (signal?.aborted || error instanceof AgentTaskStoppedError) throw new AgentTaskStoppedError();
      lastError = error;
      if (attempt + 1 < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

/**
 * Runs one task to completion, pause, iteration cap, or failure. Loads the
 * task+agent, builds the system prompt with the agent's real budget/
 * threshold, then calls the configured LLM (lib/llm-client.ts — Anthropic,
 * Groq, or OpenAI, per LLM_PROVIDER) with AGENT_TOOLS in a loop, dispatching
 * each tool_use block via lib/agent-tools-handlers.ts. Stops the moment any
 * tool dispatch reports AWAITING_APPROVAL — the agent's own status was
 * already flipped inside lib/wallet.ts's sendUsdtPayment; this function just
 * returns without calling the model again. Otherwise continues until the
 * model stops requesting tools (COMPLETED) or the iteration cap is hit.
 *
 * Everything from the first completion call onward runs inside one
 * try/catch (see runLoop below) so that ANY unexpected failure — not just an
 * LLM API error — reliably marks the task FAILED / agent ERROR instead of
 * leaving a task stuck RUNNING forever with no audit trail.
 */
export async function runAgentTask(
  taskId: string,
  allowedOrigin?: string,
  onDelta?: (delta: StreamDelta) => void,
  priorMessages?: Anthropic.MessageParam[],
  onMessagesFinal?: (messages: Anthropic.MessageParam[]) => void,
  signal?: AbortSignal
): Promise<AgentLoopOutcome> {
  const supabase = getSupabaseClient();
  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select("id, agent_id, title, status")
    .eq("id", taskId)
    .maybeSingle();
  if (taskError || !task) return { outcome: "FAILED", reason: "Task was not found." };
  if (task.status === "COMPLETED" || task.status === "FAILED") {
    return { outcome: "FAILED", reason: `Task is already ${task.status.toLowerCase()}.` };
  }

  const { data: agent, error: agentError } = await supabase
    .from("agents")
    .select("id, daily_budget, approval_threshold, llm_provider, llm_api_key_encrypted")
    .eq("id", task.agent_id)
    .maybeSingle();
  if (agentError || !agent) return { outcome: "FAILED", reason: "Agent was not found." };
  throwIfStopped(signal);

  if (task.status === "PENDING") {
    await supabase.from("tasks").update({ status: "RUNNING" }).eq("id", taskId);
    await logEvent(task.agent_id, taskId, "task_started", { title: task.title });
  }

  try {
    return await runLoop(
      supabase,
      task as TaskRow,
      agent as AgentRow,
      taskId,
      allowedOrigin,
      onDelta,
      priorMessages,
      onMessagesFinal,
      signal
    );
  } catch (error) {
    if (error instanceof AgentTaskStoppedError) {
      const reason = error.message;
      await supabase
        .from("tasks")
        .update({ status: "FAILED", result: reason, completed_at: new Date().toISOString() })
        .eq("id", taskId);
      await logEvent(task.agent_id, taskId, "task_failed", { reason: "stopped_by_user" }).catch(() => undefined);
      await supabase.from("agents").update({ status: "IDLE" }).eq("id", task.agent_id);
      return { outcome: "STOPPED", reason };
    }
    const reason = error instanceof Error ? error.message : String(error);
    await supabase.from("tasks").update({ status: "FAILED", result: reason }).eq("id", taskId);
    await logEvent(task.agent_id, taskId, "task_failed", { reason }).catch(() => undefined);
    await supabase.from("agents").update({ status: "ERROR" }).eq("id", task.agent_id);
    return { outcome: "FAILED", reason };
  }
}

async function runLoop(
  supabase: SupabaseClient,
  task: TaskRow,
  agent: AgentRow,
  taskId: string,
  allowedOrigin?: string,
  onDelta?: (delta: StreamDelta) => void,
  priorMessages?: Anthropic.MessageParam[],
  onMessagesFinal?: (messages: Anthropic.MessageParam[]) => void,
  signal?: AbortSignal
): Promise<AgentLoopOutcome> {
  const system = buildSystemPrompt({
    dailyBudget: String(agent.daily_budget),
    approvalThreshold: String(agent.approval_threshold),
  });

  // Autonomous-mode continuity: when prior turns are supplied, this round's
  // title is appended as the next user turn onto that growing conversation
  // instead of starting a fresh one — the model can see everything it
  // already decided/did in earlier rounds. See lib/autonomous-sessions.ts.
  const messages: Anthropic.MessageParam[] = priorMessages
    ? [...priorMessages, { role: "user", content: task.title }]
    : [{ role: "user", content: task.title }];
  const context = createExecutionContext(task.agent_id, taskId, allowedOrigin);
  const llmOverride = resolveLlmOverride(agent);

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
    throwIfStopped(signal);
    const response = await withRetry(
      () =>
        createAgentCompletionStream(
          {
            system,
            messages,
            tools: AGENT_TOOLS,
          },
          onDelta ?? (() => {}),
          llmOverride,
          signal
        ),
      MAX_LLM_RETRIES,
      signal
    );
    throwIfStopped(signal);

    messages.push({ role: "assistant", content: response.content });

    for (const block of response.content) {
      if (block.type === "tool_use") {
        await logEvent(task.agent_id, taskId, "tool_call_executed", { tool: block.name, input: block.input });
      }
    }

    if (response.stop_reason !== "tool_use") {
      const text = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("\n");
      await supabase
        .from("tasks")
        .update({ status: "COMPLETED", completed_at: new Date().toISOString(), result: text })
        .eq("id", taskId);
      await logEvent(task.agent_id, taskId, "task_completed", { result: text });
      await supabase.from("agents").update({ status: "IDLE" }).eq("id", task.agent_id);
      onMessagesFinal?.(messages);
      return { outcome: "COMPLETED", result: text };
    }

    const toolUseBlocks = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
    );
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    let halted: { transactionId: string; approvalId: string } | undefined;

    for (const toolUse of toolUseBlocks) {
      throwIfStopped(signal);
      const dispatch = await dispatchToolCall(toolUse, context);
      throwIfStopped(signal);
      toolResults.push(dispatch.result);
      if (dispatch.haltReason === "AWAITING_APPROVAL" && dispatch.approvalInfo) {
        halted = dispatch.approvalInfo;
      }
    }

    messages.push({ role: "user", content: toolResults });

    if (halted) {
      onMessagesFinal?.(messages);
      return { outcome: "AWAITING_APPROVAL", transactionId: halted.transactionId, approvalId: halted.approvalId };
    }
  }

  await supabase
    .from("tasks")
    .update({ status: "FAILED", result: "Reached maximum tool-call iterations (50) without completing." })
    .eq("id", taskId);
  await logEvent(task.agent_id, taskId, "task_failed", { reason: "max_iterations_reached" });
  await supabase.from("agents").update({ status: "IDLE" }).eq("id", task.agent_id);
  onMessagesFinal?.(messages);
  return { outcome: "MAX_ITERATIONS_REACHED" };
}
