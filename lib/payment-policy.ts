import { getSupabaseClient } from "@/lib/supabase-client";

export type PaymentPolicyDecision = "APPROVED" | "REQUIRES_APPROVAL" | "REJECTED";

/** Evaluates only trusted database policy data. Any missing or malformed state is rejected. */
export async function evaluatePaymentPolicy(input: {
  agentId: string;
  recipient: string;
  amountBaseUnits: bigint;
  decimals: number;
}): Promise<{ decision: PaymentPolicyDecision; reason: string }> {
  const supabase = getSupabaseClient();
  const [{ data: agent, error: agentError }, { data: policy, error: policyError }] = await Promise.all([
    supabase.from("agents").select("id, daily_budget, approval_threshold").eq("id", input.agentId).maybeSingle(),
    supabase.from("policies").select("daily_limit, per_tx_limit, approval_threshold, blocked_recipients, allowed_recipients").eq("agent_id", input.agentId).maybeSingle(),
  ]);
  if (agentError || policyError || !agent || !policy) return { decision: "REJECTED", reason: "No valid policy exists for this agent." };

  const scale = 10n ** BigInt(input.decimals);
  const parse = (value: string) => {
    const [whole, fraction = ""] = value.split(".");
    if (!/^\d+(?:\.\d+)?$/.test(value) || fraction.length > input.decimals) return null;
    return BigInt(whole) * scale + BigInt((fraction + "0".repeat(input.decimals)).slice(0, input.decimals));
  };
  const perTx = parse(String(policy.per_tx_limit));
  const dailyLimit = parse(String(policy.daily_limit));
  const approvalThreshold = parse(String(policy.approval_threshold ?? agent.approval_threshold));
  if (perTx === null || dailyLimit === null || approvalThreshold === null) return { decision: "REJECTED", reason: "Policy contains invalid monetary values." };
  const recipient = input.recipient.toLowerCase();
  const blockedRecipients = (policy.blocked_recipients ?? []) as string[];
  const allowedRecipients = (policy.allowed_recipients ?? []) as string[];
  const blocked = blockedRecipients.some((entry: string) => entry.toLowerCase() === recipient);
  if (blocked || (allowedRecipients.length > 0 && !allowedRecipients.some((entry: string) => entry.toLowerCase() === recipient))) {
    return { decision: "REJECTED", reason: "Recipient is not permitted by policy." };
  }
  if (input.amountBaseUnits > perTx) return { decision: "REJECTED", reason: "Per-transaction limit exceeded." };

  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const { data: payments, error: paymentsError } = await supabase
    .from("transactions")
    .select("amount")
    .eq("agent_id", input.agentId)
    .eq("status", "SUCCESS")
    .in("type", ["direct_transfer", "x402_payment"])
    .gte("timestamp", start.toISOString());
  if (paymentsError) return { decision: "REJECTED", reason: "Could not verify daily budget." };
  const spent = (payments ?? []).reduce<bigint>((total, payment) => total + (parse(String(payment.amount)) ?? (dailyLimit + 1n)), 0n);
  if (spent + input.amountBaseUnits > dailyLimit) return { decision: "REJECTED", reason: "Daily budget exceeded." };
  if (input.amountBaseUnits >= approvalThreshold) return { decision: "REQUIRES_APPROVAL", reason: "Human approval is required." };
  return { decision: "APPROVED", reason: "Approved by current policy." };
}
