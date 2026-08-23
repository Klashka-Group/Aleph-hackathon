import { getSupabaseClient } from "@/lib/supabase-client";
import { fromBaseUnits } from "@/lib/wdk-client";

/**
 * Single source of truth for guardrail data access and the daily-spend
 * calculation, so the policy engine (lib/payment-policy.ts) and the
 * guardrails API never compute "spent today" two different ways.
 *
 * Decision logic itself (what to APPROVE/REJECT/REQUIRE_APPROVAL for) stays
 * in lib/payment-policy.ts — this module is data access + pure matching only.
 */

const DEFAULT_DECIMALS = Number(process.env.USDT_DECIMALS ?? "6");

export interface Guardrails {
  agentId: string;
  dailyLimit: string;
  perTxLimit: string;
  approvalThreshold: string;
  blockedDomains: string[];
  allowedDomains: string[];
  blockedRecipients: string[];
  allowedRecipients: string[];
}

export interface DailySpending {
  spentBaseUnits: bigint;
  spentDisplay: string;
  dailyLimitBaseUnits: bigint;
  dailyLimitDisplay: string;
  remainingBaseUnits: bigint;
  remainingDisplay: string;
}

const DECIMAL_PATTERN = /^\d+(?:\.\d+)?$/;

/** Parses a trusted decimal string into base units; returns null (not a throw) on malformed input so callers can fail closed. */
export function parseDecimalToBaseUnits(value: string, decimals: number): bigint | null {
  if (!DECIMAL_PATTERN.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) return null;
  const scale = 10n ** BigInt(decimals);
  return BigInt(whole) * scale + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals));
}

/** True if `hostname` exactly matches an entry, or is a subdomain of one (e.g. "sub.evil.com" matches "evil.com"). */
export function domainMatches(hostname: string, entries: string[]): boolean {
  const normalized = hostname.trim().toLowerCase();
  return entries.some((entry) => {
    const normalizedEntry = entry.trim().toLowerCase();
    if (!normalizedEntry) return false;
    return normalized === normalizedEntry || normalized.endsWith(`.${normalizedEntry}`);
  });
}

function toGuardrails(
  agentId: string,
  agent: { approval_threshold: string | number },
  policy: {
    daily_limit: string | number;
    per_tx_limit: string | number;
    approval_threshold: string | number | null;
    blocked_domains: string[] | null;
    allowed_domains: string[] | null;
    blocked_recipients: string[] | null;
    allowed_recipients: string[] | null;
  }
): Guardrails {
  return {
    agentId,
    dailyLimit: String(policy.daily_limit),
    perTxLimit: String(policy.per_tx_limit),
    approvalThreshold: String(policy.approval_threshold ?? agent.approval_threshold),
    blockedDomains: policy.blocked_domains ?? [],
    allowedDomains: policy.allowed_domains ?? [],
    blockedRecipients: policy.blocked_recipients ?? [],
    allowedRecipients: policy.allowed_recipients ?? [],
  };
}

/** Loads the merged agent+policy guardrails for one agent. Returns null if either row is missing. */
export async function loadGuardrails(agentId: string): Promise<Guardrails | null> {
  const supabase = getSupabaseClient();
  const [{ data: agent, error: agentError }, { data: policy, error: policyError }] = await Promise.all([
    supabase.from("agents").select("id, approval_threshold").eq("id", agentId).maybeSingle(),
    supabase
      .from("policies")
      .select(
        "daily_limit, per_tx_limit, approval_threshold, blocked_domains, allowed_domains, blocked_recipients, allowed_recipients"
      )
      .eq("agent_id", agentId)
      .maybeSingle(),
  ]);
  if (agentError || policyError || !agent || !policy) return null;
  return toGuardrails(agentId, agent, policy);
}

export interface GuardrailOverrides {
  dailyLimit?: string;
  perTxLimit?: string;
  approvalThreshold?: string;
  blockedDomains?: string[];
  allowedDomains?: string[];
  blockedRecipients?: string[];
  allowedRecipients?: string[];
}

/** Creates a policies row with sane defaults for a new agent. No-ops (returns the existing row) if one already exists. */
export async function initializeDefaultGuardrails(
  agentId: string,
  overrides?: GuardrailOverrides
): Promise<Guardrails> {
  const supabase = getSupabaseClient();
  const row = {
    agent_id: agentId,
    daily_limit: overrides?.dailyLimit ?? "1.00",
    per_tx_limit: overrides?.perTxLimit ?? "0.50",
    approval_threshold: overrides?.approvalThreshold ?? "0.50",
    blocked_domains: overrides?.blockedDomains ?? [],
    allowed_domains: overrides?.allowedDomains ?? [],
    blocked_recipients: overrides?.blockedRecipients ?? [],
    allowed_recipients: overrides?.allowedRecipients ?? [],
  };
  const { error } = await supabase
    .from("policies")
    .upsert(row, { onConflict: "agent_id", ignoreDuplicates: true });
  if (error) throw new Error(`Could not initialize guardrails: ${error.message}`);
  const guardrails = await loadGuardrails(agentId);
  if (!guardrails) throw new Error("Guardrails were not created — does the agent exist?");
  return guardrails;
}

function assertValidDecimal(label: string, value: string): void {
  if (!DECIMAL_PATTERN.test(value) || Number(value) < 0) {
    throw new Error(`${label} must be a non-negative decimal value.`);
  }
}

/** Partial update of an agent's guardrails. Validates monetary fields before writing; array fields are replaced wholesale when provided. */
export async function updateGuardrails(
  agentId: string,
  patch: Partial<Omit<Guardrails, "agentId">>
): Promise<Guardrails> {
  const update: Record<string, unknown> = {};
  if (patch.dailyLimit !== undefined) {
    assertValidDecimal("dailyLimit", patch.dailyLimit);
    update.daily_limit = patch.dailyLimit;
  }
  if (patch.perTxLimit !== undefined) {
    assertValidDecimal("perTxLimit", patch.perTxLimit);
    update.per_tx_limit = patch.perTxLimit;
  }
  if (patch.approvalThreshold !== undefined) {
    assertValidDecimal("approvalThreshold", patch.approvalThreshold);
    update.approval_threshold = patch.approvalThreshold;
  }
  if (patch.blockedDomains !== undefined) update.blocked_domains = patch.blockedDomains;
  if (patch.allowedDomains !== undefined) update.allowed_domains = patch.allowedDomains;
  if (patch.blockedRecipients !== undefined) update.blocked_recipients = patch.blockedRecipients;
  if (patch.allowedRecipients !== undefined) update.allowed_recipients = patch.allowedRecipients;

  if (Object.keys(update).length > 0) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("policies").update(update).eq("agent_id", agentId);
    if (error) throw new Error(`Could not update guardrails: ${error.message}`);
  }

  const guardrails = await loadGuardrails(agentId);
  if (!guardrails) throw new Error("Agent has no guardrails to update.");
  return guardrails;
}

/** #13: standalone daily-spend tracker — same UTC-midnight/SUCCESS-only query the policy engine uses, extracted so it's independently queryable. */
export async function getDailySpending(agentId: string, decimals = DEFAULT_DECIMALS): Promise<DailySpending> {
  const guardrails = await loadGuardrails(agentId);
  if (!guardrails) throw new Error("No guardrails found for this agent.");
  const dailyLimitBaseUnits = parseDecimalToBaseUnits(guardrails.dailyLimit, decimals);
  if (dailyLimitBaseUnits === null) throw new Error("Policy contains an invalid daily limit.");

  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const supabase = getSupabaseClient();
  const { data: payments, error } = await supabase
    .from("transactions")
    .select("amount")
    .eq("agent_id", agentId)
    .eq("status", "SUCCESS")
    .in("type", ["direct_transfer", "x402_payment"])
    .gte("timestamp", start.toISOString());
  if (error) throw new Error(`Could not read today's transactions: ${error.message}`);

  const spentBaseUnits = (payments ?? []).reduce<bigint>(
    (total, payment) =>
      total + (parseDecimalToBaseUnits(String(payment.amount), decimals) ?? dailyLimitBaseUnits + 1n),
    0n
  );
  const remainingBaseUnits = spentBaseUnits >= dailyLimitBaseUnits ? 0n : dailyLimitBaseUnits - spentBaseUnits;

  return {
    spentBaseUnits,
    spentDisplay: fromBaseUnits(spentBaseUnits, decimals),
    dailyLimitBaseUnits,
    dailyLimitDisplay: fromBaseUnits(dailyLimitBaseUnits, decimals),
    remainingBaseUnits,
    remainingDisplay: fromBaseUnits(remainingBaseUnits, decimals),
  };
}
