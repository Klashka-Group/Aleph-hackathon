import type Anthropic from "@anthropic-ai/sdk";
import { getSupabaseClient } from "@/lib/supabase-client";
import { toBaseUnits } from "@/lib/wdk-client";
import { evaluatePaymentPolicy } from "@/lib/payment-policy";
import { getDailySpending } from "@/lib/guardrails";
import { getUsdtBalance, sendUsdtPayment } from "@/lib/wallet";
import { makeX402Request, retryX402Payment } from "@/lib/x402/service";
import { amountsEqual } from "@/lib/x402/parser";
import type { X402RequestMethod } from "@/lib/x402/types";

/**
 * Dispatches the 6 tools defined in lib/agent-tools.ts to real wallet/policy/
 * x402 logic. Never throws — every error becomes an `is_error` tool_result
 * fed back to the model, per lib/system-prompt.ts's guidance, so a policy
 * rejection or a flaky upstream API keeps the task loop alive instead of
 * crashing it.
 */

const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const DECIMAL_AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const USDT_DECIMALS = Number(process.env.USDT_DECIMALS ?? "6");

export interface PendingX402Requirement {
  requirementId: string;
  amount: string;
  recipient: string;
  createdAt: string;
}

/** One per task run. Tracks unpaid x402 requirements per URL so make_http_request can transparently retry after payment. */
export interface AgentExecutionContext {
  agentId: string;
  taskId: string;
  allowedOrigin?: string;
  pendingX402: Map<string, PendingX402Requirement>;
}

export function createExecutionContext(
  agentId: string,
  taskId: string,
  allowedOrigin?: string
): AgentExecutionContext {
  return { agentId, taskId, allowedOrigin, pendingX402: new Map() };
}

export interface ToolDispatchResult {
  result: Anthropic.ToolResultBlockParam;
  haltReason?: "AWAITING_APPROVAL";
  approvalInfo?: { transactionId: string; approvalId: string };
}

export async function dispatchToolCall(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext
): Promise<ToolDispatchResult> {
  try {
    switch (toolUse.name) {
      case "get_wallet_balance":
        return await handleGetWalletBalance(toolUse, context);
      case "check_policy":
        return await handleCheckPolicy(toolUse, context);
      case "send_payment":
        return await handleSendPayment(toolUse, context);
      case "make_http_request":
        return await handleMakeHttpRequest(toolUse, context);
      case "log_event":
        return await handleLogEvent(toolUse, context);
      case "get_task_context":
        return await handleGetTaskContext(toolUse, context);
      default:
        return { result: toolResult(toolUse.id, `Unknown tool: ${toolUse.name}`, true) };
    }
  } catch (error) {
    return { result: toolResult(toolUse.id, error instanceof Error ? error.message : String(error), true) };
  }
}

function toolResult(toolUseId: string, content: string, isError = false): Anthropic.ToolResultBlockParam {
  return { type: "tool_result", tool_use_id: toolUseId, content, is_error: isError };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Tool input must be an object.");
  }
  return value as Record<string, unknown>;
}

function requireString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`"${key}" is required and must be a non-empty string.`);
  }
  return value;
}

function optionalString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error(`"${key}" must be a string.`);
  return value;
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
  if (error) throw new Error(`Could not write event: ${error.message}`);
}

async function handleGetWalletBalance(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext
): Promise<ToolDispatchResult> {
  const balance = await getUsdtBalance(context.agentId);
  return { result: toolResult(toolUse.id, JSON.stringify(balance)) };
}

async function handleCheckPolicy(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const action = requireString(input, "action");
  if (action !== "x402_payment" && action !== "direct_transfer") {
    throw new Error('"action" must be "x402_payment" or "direct_transfer".');
  }
  const amount = requireString(input, "amount");
  if (!DECIMAL_AMOUNT.test(amount)) throw new Error('"amount" must be a positive decimal string.');
  const recipient = requireString(input, "recipient");
  if (!EVM_ADDRESS.test(recipient)) throw new Error('"recipient" must be a valid EVM address.');
  const domain = optionalString(input, "domain");

  const amountBaseUnits = toBaseUnits(amount, USDT_DECIMALS);
  await logEvent(context.agentId, context.taskId, "policy_evaluation_started", {
    action,
    amount,
    recipient,
    domain,
    taskId: context.taskId,
  });
  const policy = await evaluatePaymentPolicy({
    agentId: context.agentId,
    recipient,
    amountBaseUnits,
    decimals: USDT_DECIMALS,
    domain: action === "x402_payment" ? domain : undefined,
  });
  const eventType =
    policy.decision === "APPROVED"
      ? "policy_approved"
      : policy.decision === "REJECTED"
        ? "policy_rejected"
        : "policy_requires_approval";
  await logEvent(context.agentId, context.taskId, eventType, {
    action,
    amount,
    recipient,
    domain,
    reason: policy.reason,
    taskId: context.taskId,
  });
  return { result: toolResult(toolUse.id, JSON.stringify(policy)) };
}

async function handleSendPayment(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const recipient = requireString(input, "recipient");
  const amount = requireString(input, "amount");
  const reason = optionalString(input, "reason");

  const result = await sendUsdtPayment({
    agentId: context.agentId,
    recipient,
    amount,
    taskId: context.taskId,
    type: "direct_transfer",
    reason,
  });

  if (result.status === "AWAITING_APPROVAL") {
    return {
      result: toolResult(
        toolUse.id,
        `Payment paused: human approval required (${result.reason}). ` +
          `transactionId=${result.transactionId}, approvalId=${result.approvalId}. ` +
          "Do not retry — the task will resume automatically once a human decides."
      ),
      haltReason: "AWAITING_APPROVAL",
      approvalInfo: { transactionId: result.transactionId, approvalId: result.approvalId },
    };
  }
  return { result: toolResult(toolUse.id, JSON.stringify(result)) };
}

async function findConfirmedPayment(
  agentId: string,
  recipient: string,
  amount: string,
  sinceIso: string
): Promise<string | null> {
  const { data, error } = await getSupabaseClient()
    .from("transactions")
    .select("tx_hash, amount")
    .eq("agent_id", agentId)
    .eq("recipient", recipient)
    .eq("status", "SUCCESS")
    .eq("type", "x402_payment")
    .gte("timestamp", sinceIso)
    .order("timestamp", { ascending: false })
    .limit(20);
  if (error) throw new Error(`Could not check for a confirmed x402 payment: ${error.message}`);
  const match = (data ?? []).find((row) => amountsEqual(String(row.amount), amount));
  return match?.tx_hash ? String(match.tx_hash) : null;
}

function parseHeaders(value: unknown): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error('"headers" must be an object.');
  }
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, String(v)]));
}

/**
 * Transparently retries a paid x402 request: if this URL already has a
 * pending unpaid requirement AND a matching SUCCESS x402_payment transaction
 * exists (created after the requirement), replays the original request via
 * WDK-verified payment proof instead of issuing a fresh one — no requirement
 * ID or tx hash is ever surfaced to the model.
 */
async function handleMakeHttpRequest(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const url = requireString(input, "url");
  const method = optionalString(input, "method") as X402RequestMethod | undefined;
  const headers = parseHeaders(input.headers);
  const body = optionalString(input, "body");

  const pending = context.pendingX402.get(url);
  if (pending) {
    const paidTxHash = await findConfirmedPayment(
      context.agentId,
      pending.recipient,
      pending.amount,
      pending.createdAt
    );
    if (paidTxHash) {
      const retried = await retryX402Payment({
        originalRequestId: pending.requirementId,
        paymentTxHash: paidTxHash,
      });
      context.pendingX402.delete(url);
      return {
        result: toolResult(toolUse.id, JSON.stringify({ status: retried.status, data: retried.data })),
      };
    }
    // No confirmed payment yet (model hasn't paid, or check_policy rejected it) — fall through to a fresh request.
  }

  const outcome = await makeX402Request(
    { url, method, headers, body, agentId: context.agentId, taskId: context.taskId },
    context.allowedOrigin
  );

  if (outcome.status === 402 && outcome.paymentRequired) {
    context.pendingX402.set(url, {
      requirementId: outcome.paymentRequired.id,
      amount: outcome.paymentRequired.amount,
      recipient: outcome.paymentRequired.recipient,
      createdAt: new Date().toISOString(),
    });
    return {
      result: toolResult(
        toolUse.id,
        JSON.stringify({
          status: 402,
          paymentRequired: {
            amount: outcome.paymentRequired.amount,
            recipient: outcome.paymentRequired.recipient,
            reason: outcome.paymentRequired.reason,
          },
        })
      ),
    };
  }
  return { result: toolResult(toolUse.id, JSON.stringify({ status: outcome.status, data: outcome.data })) };
}

async function handleLogEvent(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext
): Promise<ToolDispatchResult> {
  const input = asRecord(toolUse.input);
  const eventType = requireString(input, "eventType");
  if (eventType.length > 100) throw new Error('"eventType" is too long.');
  const details = input.details;
  if (details !== undefined && (typeof details !== "object" || details === null || Array.isArray(details))) {
    throw new Error('"details" must be an object.');
  }
  const serialized = JSON.stringify(details ?? {});
  if (serialized.length > 8_000) throw new Error('"details" is too large.');
  await logEvent(context.agentId, context.taskId, eventType, (details ?? {}) as Record<string, unknown>);
  return { result: toolResult(toolUse.id, "Event logged.") };
}

async function handleGetTaskContext(
  toolUse: Anthropic.ToolUseBlock,
  context: AgentExecutionContext
): Promise<ToolDispatchResult> {
  const supabase = getSupabaseClient();
  const [{ data: task, error: taskError }, { data: agent, error: agentError }, spending, balance] = await Promise.all([
    supabase.from("tasks").select("id, title, status").eq("id", context.taskId).maybeSingle(),
    supabase.from("agents").select("id, daily_budget, approval_threshold").eq("id", context.agentId).maybeSingle(),
    getDailySpending(context.agentId),
    getUsdtBalance(context.agentId),
  ]);
  if (taskError || agentError) throw new Error("Could not load task context.");
  return {
    result: toolResult(
      toolUse.id,
      JSON.stringify({
        task: task ? { id: task.id, title: task.title, status: task.status } : null,
        dailyBudget: agent?.daily_budget ?? null,
        spentToday: spending.spentDisplay,
        remainingToday: spending.remainingDisplay,
        walletBalance: balance.balance,
      })
    ),
  };
}
