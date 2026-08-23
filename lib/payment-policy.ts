import {
  domainMatches,
  getDailySpending,
  loadGuardrails,
  parseDecimalToBaseUnits,
  type Guardrails,
} from "@/lib/guardrails";

export type PaymentPolicyDecision = "APPROVED" | "REQUIRES_APPROVAL" | "REJECTED";

/**
 * Evaluates only trusted database policy data. Any missing or malformed
 * state is rejected. `domain` should be supplied for x402_payment actions
 * (the hostname of the API being paid) so domain guardrails can be
 * enforced; direct transfers have no domain concept and omit it.
 *
 * Payments at or above the configured approval threshold pause for a human
 * decision. Smaller payments that pass every hard guardrail are approved for
 * the autonomous x402 flow.
 */
export async function evaluatePaymentPolicy(input: {
  agentId: string;
  recipient: string;
  amountBaseUnits: bigint;
  decimals: number;
  domain?: string;
}): Promise<{ decision: PaymentPolicyDecision; reason: string }> {
  const guardrails = await loadGuardrails(input.agentId);
  if (!guardrails) return { decision: "REJECTED", reason: "No valid policy exists for this agent." };

  const withoutExistingSpend = evaluatePaymentPolicyRules({
    ...input,
    guardrails,
    spentBaseUnits: 0n,
  });
  if (withoutExistingSpend.decision === "REJECTED") return withoutExistingSpend;

  const spending = await getDailySpending(input.agentId, input.decimals);
  return evaluatePaymentPolicyRules({
    ...input,
    guardrails,
    spentBaseUnits: spending.spentBaseUnits,
  });
}

/**
 * Pure policy decision used by the runtime and deterministic integration
 * tests. Database reads stay in evaluatePaymentPolicy; every guardrail and
 * monetary comparison lives here so the tested rules are the production
 * rules.
 */
export function evaluatePaymentPolicyRules(input: {
  recipient: string;
  amountBaseUnits: bigint;
  decimals: number;
  domain?: string;
  guardrails: Guardrails;
  spentBaseUnits: bigint;
}): { decision: PaymentPolicyDecision; reason: string } {
  const { guardrails } = input;

  const perTx = parseDecimalToBaseUnits(guardrails.perTxLimit, input.decimals);
  const dailyLimit = parseDecimalToBaseUnits(guardrails.dailyLimit, input.decimals);
  const approvalThreshold = parseDecimalToBaseUnits(guardrails.approvalThreshold, input.decimals);
  if (perTx === null || dailyLimit === null || approvalThreshold === null) {
    return { decision: "REJECTED", reason: "Policy contains invalid monetary values." };
  }

  const recipient = input.recipient.toLowerCase();
  const blocked = guardrails.blockedRecipients.some((entry) => entry.toLowerCase() === recipient);
  if (
    blocked ||
    (guardrails.allowedRecipients.length > 0 &&
      !guardrails.allowedRecipients.some((entry) => entry.toLowerCase() === recipient))
  ) {
    return { decision: "REJECTED", reason: "Recipient is not permitted by policy." };
  }

  if (domainMatches(input.domain ?? "", guardrails.blockedDomains)) {
    return { decision: "REJECTED", reason: "Domain is blocked by policy." };
  }
  if (guardrails.allowedDomains.length > 0) {
    if (!input.domain) {
      return { decision: "REJECTED", reason: "Domain is required to evaluate this agent's domain allow-list." };
    }
    if (!domainMatches(input.domain, guardrails.allowedDomains)) {
      return { decision: "REJECTED", reason: "Domain is not permitted by policy." };
    }
  }

  if (input.amountBaseUnits > perTx) return { decision: "REJECTED", reason: "Per-transaction limit exceeded." };

  if (input.spentBaseUnits + input.amountBaseUnits > dailyLimit) {
    return { decision: "REJECTED", reason: "Daily budget exceeded." };
  }

  if (input.amountBaseUnits >= approvalThreshold) {
    return { decision: "REQUIRES_APPROVAL", reason: "Human approval is required." };
  }

  return { decision: "APPROVED", reason: "Approved by current policy." };
}
