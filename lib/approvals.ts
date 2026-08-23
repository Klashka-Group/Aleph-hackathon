import { getSupabaseClient } from "@/lib/supabase-client";
import { executeApprovedTransfer } from "@/lib/wallet";
import type { ApprovalStatus, TransactionStatus, TransactionType } from "@/lib/types";
import { resumeApprovalTask } from "@/lib/task-resumer";

export interface PendingApproval {
  id: string;
  transactionId: string;
  status: ApprovalStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  memo: string | null;
  createdAt: string;
  transaction: {
    agentId: string;
    taskId: string | null;
    type: TransactionType;
    amount: string;
    recipient: string | null;
    status: TransactionStatus;
    txHash: string | null;
    timestamp: string;
  };
}

export class ApprovalNotFoundError extends Error {}
export class ApprovalAlreadyDecidedError extends Error {}

const APPROVAL_SELECT =
  "id, transaction_id, status, approved_by, approved_at, memo, created_at, transactions!inner(agent_id, task_id, type, amount, recipient, status, tx_hash, timestamp)";

interface ApprovalRow {
  id: string;
  transaction_id: string;
  status: ApprovalStatus;
  approved_by: string | null;
  approved_at: string | null;
  memo: string | null;
  created_at: string;
  transactions: {
    agent_id: string;
    task_id: string | null;
    type: TransactionType;
    amount: string | number;
    recipient: string | null;
    status: TransactionStatus;
    tx_hash: string | null;
    timestamp: string;
  };
}

function toPendingApproval(row: ApprovalRow): PendingApproval {
  return {
    id: row.id,
    transactionId: row.transaction_id,
    status: row.status,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    memo: row.memo,
    createdAt: row.created_at,
    transaction: {
      agentId: row.transactions.agent_id,
      taskId: row.transactions.task_id,
      type: row.transactions.type,
      amount: String(row.transactions.amount),
      recipient: row.transactions.recipient,
      status: row.transactions.status,
      txHash: row.transactions.tx_hash,
      timestamp: row.transactions.timestamp,
    },
  };
}

/** Lists approvals, joined with their transaction, newest first. Defaults to status=PENDING. */
export async function listApprovals(filter: {
  agentId?: string;
  status?: ApprovalStatus;
} = {}): Promise<PendingApproval[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from("approvals")
    .select(APPROVAL_SELECT)
    .order("created_at", { ascending: false });
  query = query.eq("status", filter.status ?? "PENDING");
  if (filter.agentId) query = query.eq("transactions.agent_id", filter.agentId);
  const { data, error } = await query;
  if (error) throw new Error(`Could not list approvals: ${error.message}`);
  return ((data ?? []) as unknown as ApprovalRow[]).map(toPendingApproval);
}

export async function getApproval(approvalId: string): Promise<PendingApproval | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("approvals")
    .select(APPROVAL_SELECT)
    .eq("id", approvalId)
    .maybeSingle();
  if (error) throw new Error(`Could not read approval: ${error.message}`);
  return data ? toPendingApproval(data as unknown as ApprovalRow) : null;
}

async function logEvent(agentId: string, eventType: string, details: Record<string, unknown>) {
  const { error } = await getSupabaseClient().from("events").insert({
    agent_id: agentId,
    event_type: eventType,
    details,
  });
  if (error) throw new Error(`Could not write approval audit event: ${error.message}`);
}

export interface DecideApprovalResult {
  approvalId: string;
  transactionId: string;
  approvalStatus: "APPROVED" | "REJECTED";
  transactionStatus: "SUCCESS" | "FAILED";
  hash?: string;
  confirmedAt?: string;
  failureReason?: string;
}

/**
 * Approves or rejects a pending approval. Double-click-safe: throws
 * ApprovalAlreadyDecidedError if the approval isn't still PENDING, so two
 * concurrent decisions on the same approval can't both execute.
 */
export async function decideApproval(input: {
  approvalId: string;
  decision: "APPROVED" | "REJECTED";
  approvedBy: string;
  memo?: string;
}): Promise<DecideApprovalResult> {
  const approval = await getApproval(input.approvalId);
  if (!approval) throw new ApprovalNotFoundError("Approval was not found.");
  if (approval.status !== "PENDING") {
    throw new ApprovalAlreadyDecidedError(`Approval was already ${approval.status.toLowerCase()}.`);
  }

  const supabase = getSupabaseClient();
  const decidedAt = new Date().toISOString();
  const { agentId, taskId, recipient, amount } = approval.transaction;
  const nextAgentStatus = taskId ? "RUNNING" : "IDLE";

  if (input.decision === "REJECTED") {
    const { data: claimedApproval, error: approvalError } = await supabase
      .from("approvals")
      .update({ status: "REJECTED", approved_by: input.approvedBy, approved_at: decidedAt, memo: input.memo ?? null })
      .eq("id", input.approvalId)
      .eq("status", "PENDING")
      .select("id")
      .maybeSingle();
    if (approvalError) throw new Error(`Could not record rejection: ${approvalError.message}`);
    if (!claimedApproval) throw new ApprovalAlreadyDecidedError("Approval was already decided.");
    const { error: txError } = await supabase
      .from("transactions")
      .update({ status: "FAILED" })
      .eq("id", approval.transactionId);
    if (txError) throw new Error(`Could not update transaction after rejection: ${txError.message}`);
    await logEvent(agentId, "approval_denied", {
      transactionId: approval.transactionId,
      approvalId: input.approvalId,
      approvedBy: input.approvedBy,
      memo: input.memo,
    });
    const resumed = taskId
      ? await resumeApprovalTask({ approvalId: input.approvalId, decision: "REJECTED" })
      : { resumed: false };
    if (!resumed.resumed) {
      await supabase.from("agents").update({ status: nextAgentStatus }).eq("id", agentId);
    }
    return {
      approvalId: input.approvalId,
      transactionId: approval.transactionId,
      approvalStatus: "REJECTED",
      transactionStatus: "FAILED",
    };
  }

  const { data: claimedApproval, error: approvalError } = await supabase
    .from("approvals")
    .update({ status: "APPROVED", approved_by: input.approvedBy, approved_at: decidedAt, memo: input.memo ?? null })
    .eq("id", input.approvalId)
    .eq("status", "PENDING")
    .select("id")
    .maybeSingle();
  if (approvalError) throw new Error(`Could not record approval: ${approvalError.message}`);
  if (!claimedApproval) throw new ApprovalAlreadyDecidedError("Approval was already decided.");
  await logEvent(agentId, "approval_granted", {
    transactionId: approval.transactionId,
    approvalId: input.approvalId,
    approvedBy: input.approvedBy,
    memo: input.memo,
  });

  if (!recipient) throw new Error("Approved transaction is missing a recipient.");

  let payment: { hash: string; confirmedAt: string };
  try {
    payment = await executeApprovedTransfer({
      transactionId: approval.transactionId,
      agentId,
      recipient,
      amount,
    });
  } catch (error) {
    // The human's APPROVED decision stands regardless of execution outcome —
    // executeApprovedTransfer already marked the transaction FAILED and
    // logged payment_failed; only the agent's status needs to be released here.
    const resumed = taskId
      ? await resumeApprovalTask({ approvalId: input.approvalId, decision: "FAILED" })
      : { resumed: false };
    if (!resumed.resumed) {
      await supabase.from("agents").update({ status: nextAgentStatus }).eq("id", agentId);
    }
    return {
      approvalId: input.approvalId,
      transactionId: approval.transactionId,
      approvalStatus: "APPROVED",
      transactionStatus: "FAILED",
      failureReason: error instanceof Error ? error.message : String(error),
    };
  }

  // A completed transfer is never reclassified as failed just because the
  // follow-up agent loop has an error. The loop records its own task failure.
  const resumed = taskId
    ? await resumeApprovalTask({
        approvalId: input.approvalId,
        decision: "APPROVED",
        payment,
      })
    : { resumed: false };
  if (!resumed.resumed) {
    await supabase.from("agents").update({ status: nextAgentStatus }).eq("id", agentId);
  }
  return {
    approvalId: input.approvalId,
    transactionId: approval.transactionId,
    approvalStatus: "APPROVED",
    transactionStatus: "SUCCESS",
    hash: payment.hash,
    confirmedAt: payment.confirmedAt,
  };
}
