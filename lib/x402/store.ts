import { getSupabaseClient } from "@/lib/supabase-client";
import type {
  StoredX402Requirement,
  VerifiedPayment,
  X402Attempt,
} from "./types";

interface X402MemoryState {
  requirements: Map<string, StoredX402Requirement>;
  demoPayments: Map<string, VerifiedPayment>;
  attempts: X402Attempt[];
}

const globalForX402 = globalThis as typeof globalThis & {
  __agentPayX402?: X402MemoryState;
};

const memory =
  globalForX402.__agentPayX402 ??
  (globalForX402.__agentPayX402 = {
    requirements: new Map(),
    demoPayments: new Map(),
    attempts: [] as X402Attempt[],
  });

function hasDatabase(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export async function saveRequirement(
  requirement: StoredX402Requirement
): Promise<void> {
  if (!hasDatabase()) {
    if (memory.requirements.get(requirement.id)?.status === "CONSUMED") return;
    memory.requirements.set(requirement.id, requirement);
    return;
  }

  const row = {
      id: requirement.id,
      agent_id: requirement.agentId ?? null,
      task_id: requirement.taskId ?? null,
      request_url: requirement.requestUrl,
      request_method: requirement.requestMethod,
      request_headers: requirement.requestHeaders,
      request_body: requirement.requestBody ?? null,
      amount: requirement.amount,
      amount_atomic: requirement.amountAtomic ?? null,
      recipient: requirement.recipient,
      reason: requirement.reason,
      asset: requirement.asset ?? null,
      network: requirement.network ?? null,
      scheme: requirement.scheme ?? null,
      x402_version: requirement.x402Version ?? null,
      raw_requirement: requirement.raw ?? null,
      scenario_id: requirement.scenarioId ?? null,
      status: requirement.status,
  };
  const supabase = getSupabaseClient();
  const { error: insertError } = await supabase
    .from("x402_requirements")
    .upsert(row, { onConflict: "id", ignoreDuplicates: true });
  if (insertError) {
    throw new Error(`Unable to store x402 requirement: ${insertError.message}`);
  }

  const mutableFields: Partial<typeof row> = { ...row };
  delete mutableFields.id;
  delete mutableFields.status;
  const { error: updateError } = await supabase
    .from("x402_requirements")
    .update(mutableFields)
    .eq("id", requirement.id)
    .eq("status", "UNPAID");
  if (updateError) {
    throw new Error(`Unable to update x402 requirement: ${updateError.message}`);
  }
}

export async function getRequirement(
  id: string
): Promise<StoredX402Requirement | null> {
  if (!hasDatabase()) return memory.requirements.get(id) ?? null;

  const { data, error } = await getSupabaseClient()
    .from("x402_requirements")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Unable to read x402 requirement: ${error.message}`);
  return data ? fromDatabase(data as Record<string, unknown>) : null;
}

export async function consumeRequirement(
  id: string,
  payment: VerifiedPayment
): Promise<StoredX402Requirement | null> {
  if (!hasDatabase()) {
    const current = memory.requirements.get(id);
    if (!current || current.status !== "UNPAID") return null;
    const consumed: StoredX402Requirement = {
      ...current,
      status: "CONSUMED",
      paymentTxHash: payment.txHash,
      walletAddress: payment.walletAddress,
      consumedAt: new Date().toISOString(),
    };
    memory.requirements.set(id, consumed);
    return consumed;
  }

  const consumedAt = new Date().toISOString();
  const { data, error } = await getSupabaseClient()
    .from("x402_requirements")
    .update({
      status: "CONSUMED",
      payment_tx_hash: payment.txHash,
      wallet_address: payment.walletAddress ?? null,
      consumed_at: consumedAt,
    })
    .eq("id", id)
    .eq("status", "UNPAID")
    .is("payment_tx_hash", null)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`Unable to consume x402 requirement: ${error.message}`);
  return data ? fromDatabase(data as Record<string, unknown>) : null;
}

export async function verifyPayment(
  txHash: string
): Promise<VerifiedPayment | null> {
  const demo = memory.demoPayments.get(txHash);
  if (demo) return demo;
  if (!hasDatabase()) return null;

  const { data, error } = await getSupabaseClient()
    .from("transactions")
    .select("agent_id, amount, recipient, status, tx_hash")
    .eq("tx_hash", txHash)
    .eq("status", "SUCCESS")
    .maybeSingle();
  if (error) throw new Error(`Unable to verify payment: ${error.message}`);
  if (!data) return null;
  return {
    txHash: String(data.tx_hash),
    amount: String(data.amount),
    recipient: String(data.recipient ?? ""),
    agentId: String(data.agent_id),
  };
}

export async function proofGrantsAccess(
  requirementId: string,
  txHash: string
): Promise<boolean> {
  const requirement = await getRequirement(requirementId);
  return Boolean(
    requirement?.status === "CONSUMED" && requirement.paymentTxHash === txHash
  );
}

export function registerDemoPayment(payment: VerifiedPayment): void {
  memory.demoPayments.set(payment.txHash, payment);
}

export async function resetDemoState(scenarioId?: string): Promise<void> {
  memory.demoPayments.clear();
  if (!hasDatabase()) {
    for (const [id, requirement] of memory.requirements) {
      if (!scenarioId || requirement.scenarioId === scenarioId) {
        memory.requirements.delete(id);
      }
    }
    return;
  }

  let query = getSupabaseClient()
    .from("x402_requirements")
    .delete()
    .not("id", "is", null);
  if (scenarioId) query = query.eq("scenario_id", scenarioId);
  const { error } = await query;
  if (error) throw new Error(`Unable to reset x402 demo state: ${error.message}`);
}

export async function logAttempt(attempt: X402Attempt): Promise<void> {
  memory.attempts.push(attempt);
  if (!hasDatabase()) return;

  const supabase = getSupabaseClient();
  const { error } = await supabase.from("x402_attempts").insert({
    requirement_id: attempt.requirementId ?? null,
    agent_id: attempt.agentId ?? null,
    task_id: attempt.taskId ?? null,
    event_type: attempt.eventType,
    outcome: attempt.outcome,
    details: attempt.details ?? null,
  });
  if (error) throw new Error(`Unable to log x402 attempt: ${error.message}`);

  if (attempt.agentId) {
    const { error: eventError } = await supabase.from("events").insert({
      agent_id: attempt.agentId,
      task_id: attempt.taskId ?? null,
      event_type: attempt.eventType,
      details: { outcome: attempt.outcome, ...attempt.details },
    });
    if (eventError) throw new Error(`Unable to log agent event: ${eventError.message}`);
  }
}

function fromDatabase(row: Record<string, unknown>): StoredX402Requirement {
  return {
    id: String(row.id),
    agentId: row.agent_id ? String(row.agent_id) : undefined,
    taskId: row.task_id ? String(row.task_id) : undefined,
    requestUrl: String(row.request_url),
    requestMethod: String(row.request_method) as StoredX402Requirement["requestMethod"],
    requestHeaders: (row.request_headers ?? {}) as Record<string, string>,
    requestBody: row.request_body ? String(row.request_body) : undefined,
    amount: String(row.amount),
    amountAtomic: row.amount_atomic ? String(row.amount_atomic) : undefined,
    recipient: String(row.recipient),
    reason: String(row.reason),
    asset: row.asset ? String(row.asset) : undefined,
    network: row.network ? String(row.network) : undefined,
    scheme: row.scheme ? String(row.scheme) : undefined,
    x402Version:
      typeof row.x402_version === "number" ? row.x402_version : undefined,
    raw: (row.raw_requirement ?? undefined) as Record<string, unknown> | undefined,
    scenarioId: row.scenario_id ? String(row.scenario_id) : undefined,
    status: String(row.status) as StoredX402Requirement["status"],
    paymentTxHash: row.payment_tx_hash ? String(row.payment_tx_hash) : undefined,
    walletAddress: row.wallet_address ? String(row.wallet_address) : undefined,
    createdAt: String(row.created_at),
    consumedAt: row.consumed_at ? String(row.consumed_at) : undefined,
  };
}
