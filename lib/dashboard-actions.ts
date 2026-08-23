"use server";

import { revalidatePath } from "next/cache";
import {
  createAgent,
  getAgentByOwner,
  getLlmSettings,
  updateLlmSettings,
  updateTradingDefaults,
} from "@/lib/dashboard-data";
import { ApprovalAlreadyDecidedError, ApprovalNotFoundError, getApproval } from "@/lib/approvals";
import { decideApprovalAndResume } from "@/lib/approval-workflow";
import { getSessionAddress } from "@/lib/auth";
import { updateGuardrails } from "@/lib/guardrails";
import { getSupabaseClient } from "@/lib/supabase-client";
import type { LlmProvider } from "@/lib/llm-client";
import { cancelPositionWatch } from "@/lib/binance/position-watches";

export interface ActionResult {
  ok: boolean;
  error?: string;
}

const DECIMAL = /^\d+(?:\.\d+)?$/;

function parseListField(value: FormDataEntryValue | null): string[] {
  if (typeof value !== "string" || value.trim().length === 0) return [];
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * Creates the agent owned by the currently logged-in wallet, plus its
 * default guardrails. Used by the dashboard's empty state when this wallet
 * doesn't have an agent yet. The owner is always the session's own address
 * — never a client-supplied value — so one wallet can't create an agent on
 * another's behalf.
 */
export async function createAgentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ownerAddress = await getSessionAddress();
  if (!ownerAddress) return { ok: false, error: "Not logged in." };

  const name = String(formData.get("name") ?? "").trim();
  const dailyBudget = String(formData.get("dailyBudget") ?? "");
  const approvalThreshold = String(formData.get("approvalThreshold") ?? "");

  if (!name) return { ok: false, error: "Name is required." };
  if (!DECIMAL.test(dailyBudget)) return { ok: false, error: "Daily budget must be a decimal value." };
  if (!DECIMAL.test(approvalThreshold)) return { ok: false, error: "Approval threshold must be a decimal value." };

  try {
    const agent = await createAgent({ name, dailyBudget, approvalThreshold, ownerAddress });
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("policies").insert({
      agent_id: agent.id,
      daily_limit: dailyBudget,
      per_tx_limit: approvalThreshold,
      approval_threshold: approvalThreshold,
      blocked_domains: [],
      allowed_domains: [],
      blocked_recipients: [],
      allowed_recipients: [],
    });
    if (error) return { ok: false, error: `Agent created but guardrails failed: ${error.message}` };
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function decideApprovalAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const sessionAddress = await getSessionAddress();
  if (!sessionAddress) return { ok: false, error: "Not logged in." };

  const approvalId = String(formData.get("approvalId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const memo = String(formData.get("memo") ?? "").trim() || undefined;

  if (!approvalId) return { ok: false, error: "Missing approval id." };
  if (decision !== "APPROVED" && decision !== "REJECTED") return { ok: false, error: "Invalid decision." };

  try {
    // Ownership check: a wallet can only decide approvals for its own
    // agent — without this, anyone could act on another user's pending
    // payment just by knowing/guessing its approvalId.
    const [approval, ownAgent] = await Promise.all([getApproval(approvalId), getAgentByOwner(sessionAddress)]);
    if (!approval) return { ok: false, error: "Approval was not found." };
    if (!ownAgent || approval.transaction.agentId !== ownAgent.id) {
      return { ok: false, error: "This approval does not belong to your agent." };
    }

    const result = await decideApprovalAndResume({
      approvalId,
      decision,
      approvedBy: sessionAddress,
      memo,
    });
    revalidatePath("/dashboard", "layout");
    if (result.transactionStatus === "FAILED" && result.failureReason) {
      return { ok: false, error: `Approved, but execution failed: ${result.failureReason}` };
    }
    if (result.resumeOutcome?.outcome === "FAILED") {
      return { ok: false, error: `Approval saved, but the task could not resume: ${result.resumeOutcome.reason}` };
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof ApprovalNotFoundError) return { ok: false, error: "Approval was not found." };
    if (error instanceof ApprovalAlreadyDecidedError) return { ok: false, error: error.message };
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function updateGuardrailsAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const sessionAddress = await getSessionAddress();
  if (!sessionAddress) return { ok: false, error: "Not logged in." };

  const agentId = String(formData.get("agentId") ?? "");
  if (!agentId) return { ok: false, error: "Missing agent." };

  // Ownership check: the submitted agentId must be this wallet's own agent
  // — otherwise a tampered hidden field could edit another user's policy.
  const ownAgent = await getAgentByOwner(sessionAddress);
  if (!ownAgent || ownAgent.id !== agentId) return { ok: false, error: "This agent does not belong to you." };

  const dailyLimit = String(formData.get("dailyLimit") ?? "");
  const perTxLimit = String(formData.get("perTxLimit") ?? "");
  for (const [label, value] of [
    ["Daily limit", dailyLimit],
    ["Per-transaction limit", perTxLimit],
  ]) {
    if (!DECIMAL.test(value)) return { ok: false, error: `${label} must be a non-negative decimal value.` };
  }

  try {
    // approvalThreshold is intentionally not editable here — every payment
    // always requires human approval (see lib/payment-policy.ts), so the
    // stored value is display-only and left untouched by this form.
    await updateGuardrails(agentId, {
      dailyLimit,
      perTxLimit,
      blockedDomains: parseListField(formData.get("blockedDomains")),
      allowedDomains: parseListField(formData.get("allowedDomains")),
      blockedRecipients: parseListField(formData.get("blockedRecipients")),
      allowedRecipients: parseListField(formData.get("allowedRecipients")),
    });
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

const PERCENT = /^\d+(?:\.\d+)?$/;

function parsePercentField(value: FormDataEntryValue | null, label: string): string | null {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;
  if (!PERCENT.test(trimmed) || Number(trimmed) <= 0 || Number(trimmed) > 100) {
    throw new Error(`${label} must be a decimal between 0 and 100.`);
  }
  return trimmed;
}

/**
 * Saves this agent's default stop-loss/take-profit percentages. When set,
 * KAI applies them automatically after a Testnet BUY unless the user's own
 * instruction gives different thresholds for that trade (see
 * lib/system-prompt.ts). Leaving a field blank clears that default.
 */
export async function updateTradingDefaultsAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const sessionAddress = await getSessionAddress();
  if (!sessionAddress) return { ok: false, error: "Not logged in." };

  const ownAgent = await getAgentByOwner(sessionAddress);
  if (!ownAgent) return { ok: false, error: "You don't have an agent yet." };

  try {
    const defaultStopLossPct = parsePercentField(formData.get("defaultStopLossPct"), "Default stop-loss");
    const defaultTakeProfitPct = parsePercentField(formData.get("defaultTakeProfitPct"), "Default take-profit");
    await updateTradingDefaults(ownAgent.id, { defaultStopLossPct, defaultTakeProfitPct });
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Cancels an OPEN stop-loss/take-profit watch without selling. The agentId
 * passed to cancelPositionWatch always comes from the session's own agent
 * (never a client-supplied field) so one wallet can't cancel another's watch.
 */
export async function cancelPositionWatchAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const sessionAddress = await getSessionAddress();
  if (!sessionAddress) return { ok: false, error: "Not logged in." };

  const watchId = String(formData.get("watchId") ?? "");
  if (!watchId) return { ok: false, error: "Missing watch id." };

  const ownAgent = await getAgentByOwner(sessionAddress);
  if (!ownAgent) return { ok: false, error: "You don't have an agent yet." };

  try {
    const watch = await cancelPositionWatch(watchId, ownAgent.id);
    if (!watch) {
      return { ok: false, error: "Watch was not found, already closed, or does not belong to your agent." };
    }
    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

const LLM_PROVIDERS: LlmProvider[] = ["anthropic", "groq", "openai"];

/**
 * Saves this wallet's own agent to use a specific LLM provider + API key
 * (encrypted at rest — see lib/crypto.ts) instead of the server's shared
 * .env key. Leaving the key field blank keeps whatever is already stored;
 * checking "use server default" clears it so the agent falls back to the
 * shared key.
 */
export async function updateLlmSettingsAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const sessionAddress = await getSessionAddress();
  if (!sessionAddress) return { ok: false, error: "Not logged in." };

  const ownAgent = await getAgentByOwner(sessionAddress);
  if (!ownAgent) return { ok: false, error: "You don't have an agent yet." };

  const provider = String(formData.get("provider") ?? "");
  if (!LLM_PROVIDERS.includes(provider as LlmProvider)) {
    return { ok: false, error: "Choose a valid provider." };
  }

  const useDefault = formData.get("useDefault") === "on";
  const apiKeyInput = String(formData.get("apiKey") ?? "").trim();

  try {
    if (useDefault) {
      await updateLlmSettings(ownAgent.id, { provider: provider as LlmProvider, apiKey: null });
    } else if (apiKeyInput) {
      await updateLlmSettings(ownAgent.id, { provider: provider as LlmProvider, apiKey: apiKeyInput });
    } else {
      // Blank key field with "use my own key" still checked: keep the
      // existing stored key (if any) and just update the provider choice.
      const current = await getLlmSettings(ownAgent.id);
      if (!current.maskedKey) {
        return { ok: false, error: "Enter an API key, or check “use server default”." };
      }
      await getSupabaseClient().from("agents").update({ llm_provider: provider }).eq("id", ownAgent.id);
    }
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
