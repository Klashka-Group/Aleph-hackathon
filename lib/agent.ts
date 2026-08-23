import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase-client";
import { createAgentCompletionStream, type LlmOverride, type LlmProvider, type StreamDelta } from "@/lib/llm-client";
import { AGENT_TOOLS } from "@/lib/agent-tools";
import { buildSystemPrompt } from "@/lib/system-prompt";
import {
  createExecutionContext,
  dispatchToolCall,
  type PendingX402Requirement,
} from "@/lib/agent-tools-handlers";
import { logAgentEvent, setAgentStatus } from "@/lib/agent-events";
import { decryptSecret } from "@/lib/crypto";
import type { AgentStatus } from "@/lib/types";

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
  checkpoint: unknown;
}

interface AgentRow {
  id: string;
  status: AgentStatus;
  daily_budget: string | number;
  approval_threshold: string | number;
  default_stop_loss_pct: string | number | null;
  default_take_profit_pct: string | number | null;
  preferred_trading_symbols: string[];
  trading_notes: string | null;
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
  await logAgentEvent({ agentId, taskId, eventType, details });
}

export interface ApprovalResumeContext {
  approvalId: string;
  decision: "APPROVED" | "REJECTED";
  transactionStatus: "SUCCESS" | "FAILED";
  transactionId: string;
  hash?: string;
  failureReason?: string;
}

export interface RunAgentTaskOptions {
  allowedOrigin?: string;
  onDelta?: (delta: StreamDelta) => void;
  priorMessages?: Anthropic.MessageParam[];
  onMessagesFinal?: (messages: Anthropic.MessageParam[]) => void;
  resume?: ApprovalResumeContext;
  /** Lets a caller (the streaming route, on client-initiated stop) cancel the in-flight LLM call. */
  signal?: AbortSignal;
}

export interface AgentCheckpoint {
  version: 1;
  approvalId: string;
  transactionId: string;
  allowedOrigin?: string;
  messages: Anthropic.MessageParam[];
  pendingX402: Array<[string, PendingX402Requirement]>;
}

export function parseAgentCheckpoint(value: unknown): AgentCheckpoint | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const checkpoint = value as Partial<AgentCheckpoint>;
  if (
    checkpoint.version !== 1 ||
    typeof checkpoint.approvalId !== "string" ||
    typeof checkpoint.transactionId !== "string" ||
    (checkpoint.allowedOrigin !== undefined && typeof checkpoint.allowedOrigin !== "string") ||
    !Array.isArray(checkpoint.messages) ||
    !Array.isArray(checkpoint.pendingX402)
  ) {
    return null;
  }
  return checkpoint as AgentCheckpoint;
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
  options: RunAgentTaskOptions = {}
): Promise<AgentLoopOutcome> {
  const supabase = getSupabaseClient();
  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select("id, agent_id, title, status, checkpoint")
    .eq("id", taskId)
    .maybeSingle();
  if (taskError || !task) return { outcome: "FAILED", reason: "Task was not found." };
  if (task.status === "COMPLETED" || task.status === "FAILED") {
    return { outcome: "FAILED", reason: `Task is already ${task.status.toLowerCase()}.` };
  }

  const { data: agent, error: agentError } = await supabase
    .from("agents")
    .select(
      "id, status, daily_budget, approval_threshold, default_stop_loss_pct, default_take_profit_pct, preferred_trading_symbols, trading_notes, llm_provider, llm_api_key_encrypted"
    )
    .eq("id", task.agent_id)
    .maybeSingle();
  if (agentError || !agent) return { outcome: "FAILED", reason: "Agent was not found." };
  throwIfStopped(options.signal);

  if (task.status === "PENDING") {
    const { error } = await supabase.from("tasks").update({ status: "RUNNING" }).eq("id", taskId);
    if (error) return { outcome: "FAILED", reason: `Could not start task: ${error.message}` };
    await setAgentStatus(
      {
        agentId: task.agent_id,
        taskId,
        status: "RUNNING",
        previousStatus: (agent as AgentRow).status,
        reason: "task_started",
      },
      supabase
    );
    await logEvent(task.agent_id, taskId, "task_started", { title: task.title });
  }

  try {
    return await runLoop(supabase, task as TaskRow, agent as AgentRow, taskId, options);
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
    await supabase.from("tasks").update({ status: "FAILED", result: reason, checkpoint: null }).eq("id", taskId);
    await logEvent(task.agent_id, taskId, "task_failed", { reason }).catch(() => undefined);
    await setAgentStatus(
      {
        agentId: task.agent_id,
        taskId,
        status: "ERROR",
        previousStatus: "RUNNING",
        reason: "task_failed",
      },
      supabase
    ).catch(() => undefined);
    return { outcome: "FAILED", reason };
  }
}

async function runLoop(
  supabase: SupabaseClient,
  task: TaskRow,
  agent: AgentRow,
  taskId: string,
  options: RunAgentTaskOptions
): Promise<AgentLoopOutcome> {
  const system = buildSystemPrompt({
    dailyBudget: String(agent.daily_budget),
    approvalThreshold: String(agent.approval_threshold),
    defaultStopLossPct: agent.default_stop_loss_pct !== null ? String(agent.default_stop_loss_pct) : null,
    defaultTakeProfitPct: agent.default_take_profit_pct !== null ? String(agent.default_take_profit_pct) : null,
    preferredTradingSymbols: agent.preferred_trading_symbols,
    tradingNotes: agent.trading_notes,
  });

  const checkpoint = parseAgentCheckpoint(task.checkpoint);
  if (options.resume && (!checkpoint || checkpoint.approvalId !== options.resume.approvalId)) {
    throw new Error("The approval checkpoint no longer matches this task.");
  }
  if (!options.resume && checkpoint) {
    throw new Error("Task is awaiting its recorded approval decision.");
  }

  // Approval resumes restore the exact paused conversation and x402 state.
  // Autonomous rounds append their new title to the in-memory prior turns.
  const messages: Anthropic.MessageParam[] = checkpoint
    ? structuredClone(checkpoint.messages)
    : options.priorMessages
      ? [...options.priorMessages, { role: "user", content: task.title }]
      : [{ role: "user", content: task.title }];
  const context = createExecutionContext(task.agent_id, taskId, options.allowedOrigin ?? checkpoint?.allowedOrigin);
  if (checkpoint) context.pendingX402 = new Map(checkpoint.pendingX402);
  const llmOverride = resolveLlmOverride(agent);

  if (options.resume) {
    const note = buildApprovalResumeNote(options.resume);
    const lastMessage = messages.at(-1);
    if (lastMessage?.role === "user" && Array.isArray(lastMessage.content)) {
      lastMessage.content = [...lastMessage.content, { type: "text", text: note }];
    } else {
      messages.push({ role: "user", content: note });
    }
    await logEvent(task.agent_id, taskId, "task_resumed", {
      approvalId: options.resume.approvalId,
      transactionId: options.resume.transactionId,
      decision: options.resume.decision,
      transactionStatus: options.resume.transactionStatus,
    });
  }

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
    if (options.signal?.aborted) throw new Error("Task stopped by user.");
    const response = await withRetry(() =>
      createAgentCompletionStream(
        {
          system,
          messages,
          tools: AGENT_TOOLS,
        },
        options.onDelta ?? (() => {}),
        llmOverride,
        options.signal
      )
    );
    throwIfStopped(options.signal);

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
        .update({ status: "COMPLETED", completed_at: new Date().toISOString(), result: text, checkpoint: null })
        .eq("id", taskId);
      await logEvent(task.agent_id, taskId, "task_completed", { result: text });
      await setAgentStatus(
        { agentId: task.agent_id, taskId, status: "IDLE", previousStatus: "RUNNING", reason: "task_completed" },
        supabase
      );
      options.onMessagesFinal?.(messages);
      return { outcome: "COMPLETED", result: text };
    }

    const toolUseBlocks = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
    );
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    let halted: { transactionId: string; approvalId: string } | undefined;

    for (const toolUse of toolUseBlocks) {
      throwIfStopped(options.signal);
      const dispatch = await dispatchToolCall(toolUse, context);
      throwIfStopped(options.signal);
      toolResults.push(dispatch.result);
      if (dispatch.haltReason === "AWAITING_APPROVAL" && dispatch.approvalInfo) {
        halted = dispatch.approvalInfo;
      }
    }

    messages.push({ role: "user", content: toolResults });

    if (halted) {
      const agentCheckpoint: AgentCheckpoint = {
        version: 1,
        approvalId: halted.approvalId,
        transactionId: halted.transactionId,
        allowedOrigin: context.allowedOrigin,
        messages,
        pendingX402: Array.from(context.pendingX402.entries()),
      };
      const { error } = await supabase.from("tasks").update({ checkpoint: agentCheckpoint }).eq("id", taskId);
      if (error) throw new Error(`Could not save approval checkpoint: ${error.message}`);
      options.onMessagesFinal?.(messages);
      return { outcome: "AWAITING_APPROVAL", transactionId: halted.transactionId, approvalId: halted.approvalId };
    }
  }

  await supabase
    .from("tasks")
    .update({ status: "FAILED", result: "Reached maximum tool-call iterations (50) without completing.", checkpoint: null })
    .eq("id", taskId);
  await logEvent(task.agent_id, taskId, "task_failed", { reason: "max_iterations_reached" });
  await setAgentStatus(
    { agentId: task.agent_id, taskId, status: "IDLE", previousStatus: "RUNNING", reason: "max_iterations_reached" },
    supabase
  );
  options.onMessagesFinal?.(messages);
  return { outcome: "MAX_ITERATIONS_REACHED" };
}

export function buildApprovalResumeNote(resume: ApprovalResumeContext): string {
  if (resume.decision === "REJECTED") {
    return `Human approval ${resume.approvalId} was REJECTED. Do not retry transaction ${resume.transactionId} or submit the same payment again. Continue the original task without that payment, or explain why it cannot be completed.`;
  }
  if (resume.transactionStatus === "SUCCESS") {
    return `Human approval ${resume.approvalId} was APPROVED and transaction ${resume.transactionId} succeeded${resume.hash ? ` with hash ${resume.hash}` : ""}. Do not submit that payment again. Continue the original task; for an x402 request, retry the same make_http_request so the saved payment proof can unlock it.`;
  }
  return `Human approval ${resume.approvalId} was APPROVED, but transaction ${resume.transactionId} FAILED${resume.failureReason ? `: ${resume.failureReason}` : "."} Do not submit the same payment again. Continue safely or explain why the original task cannot be completed.`;
}
