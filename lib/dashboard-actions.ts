"use server";

import { revalidatePath } from "next/cache";
import { createAgent } from "@/lib/dashboard-data";
import { runAgentTask } from "@/lib/agent";
import { ApprovalAlreadyDecidedError, ApprovalNotFoundError } from "@/lib/approvals";
import { decideApprovalAndResume } from "@/lib/approval-workflow";
import { updateGuardrails } from "@/lib/guardrails";
import { getSupabaseClient } from "@/lib/supabase-client";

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

/** Creates the demo agent + its default guardrails. Used by the dashboard's empty state when no agent exists yet. */
export async function createAgentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const name = String(formData.get("name") ?? "").trim();
  const dailyBudget = String(formData.get("dailyBudget") ?? "");
  const approvalThreshold = String(formData.get("approvalThreshold") ?? "");

  if (!name) return { ok: false, error: "Name is required." };
  if (!DECIMAL.test(dailyBudget)) return { ok: false, error: "Daily budget must be a decimal value." };
  if (!DECIMAL.test(approvalThreshold)) return { ok: false, error: "Approval threshold must be a decimal value." };

  try {
    const agent = await createAgent({ name, dailyBudget, approvalThreshold });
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

/**
 * Creates a task and synchronously runs it to completion/pause/failure.
 * This blocks the form submission for the full agent loop duration (same
 * known limitation as POST /api/agent/task — no background-job infra exists
 * in this MVP).
 */
export async function startTaskAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const agentId = String(formData.get("agentId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!agentId) return { ok: false, error: "Missing agent." };
  if (!title) return { ok: false, error: "Task description is required." };
  if (title.length > 500) return { ok: false, error: "Task description is too long (max 500 characters)." };

  try {
    const supabase = getSupabaseClient();
    const { data: task, error } = await supabase
      .from("tasks")
      .insert({ agent_id: agentId, title, status: "PENDING" })
      .select("id")
      .single();
    if (error || !task) return { ok: false, error: `Could not create task: ${error?.message ?? "unknown error"}` };

    const outcome = await runAgentTask(task.id);
    revalidatePath("/dashboard", "layout");
    if (outcome.outcome === "FAILED") {
      return { ok: false, error: `Task failed: ${outcome.reason}` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function decideApprovalAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const approvalId = String(formData.get("approvalId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const approvedBy = String(formData.get("approvedBy") ?? "").trim() || "dashboard-user";
  const memo = String(formData.get("memo") ?? "").trim() || undefined;

  if (!approvalId) return { ok: false, error: "Missing approval id." };
  if (decision !== "APPROVED" && decision !== "REJECTED") return { ok: false, error: "Invalid decision." };

  try {
    const result = await decideApprovalAndResume({ approvalId, decision, approvedBy, memo });
    revalidatePath("/dashboard", "layout");
    if (result.transactionStatus === "FAILED" && result.failureReason) {
      return { ok: false, error: `Approved, but execution failed: ${result.failureReason}` };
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
  const agentId = String(formData.get("agentId") ?? "");
  if (!agentId) return { ok: false, error: "Missing agent." };

  const dailyLimit = String(formData.get("dailyLimit") ?? "");
  const perTxLimit = String(formData.get("perTxLimit") ?? "");
  const approvalThreshold = String(formData.get("approvalThreshold") ?? "");
  for (const [label, value] of [
    ["Daily limit", dailyLimit],
    ["Per-transaction limit", perTxLimit],
    ["Approval threshold", approvalThreshold],
  ]) {
    if (!DECIMAL.test(value)) return { ok: false, error: `${label} must be a non-negative decimal value.` };
  }

  try {
    await updateGuardrails(agentId, {
      dailyLimit,
      perTxLimit,
      approvalThreshold,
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
