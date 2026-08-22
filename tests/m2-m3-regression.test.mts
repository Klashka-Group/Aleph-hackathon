import assert from "node:assert/strict";
import test from "node:test";
import { domainMatches } from "../lib/guardrails.ts";
import { PaymentPolicyError } from "../lib/wallet.ts";
import { AGENT_TOOLS } from "../lib/agent-tools.ts";
import { buildSystemPrompt } from "../lib/system-prompt.ts";
import { createExecutionContext } from "../lib/agent-tools-handlers.ts";

test("M2: domainMatches — exact, suffix, case-insensitive, and empty-list behavior", () => {
  assert.equal(domainMatches("evil.com", ["evil.com"]), true);
  assert.equal(domainMatches("EVIL.com", ["evil.COM"]), true);
  assert.equal(domainMatches("sub.evil.com", ["evil.com"]), true);
  assert.equal(domainMatches("deep.sub.evil.com", ["evil.com"]), true);
  assert.equal(domainMatches("evilcom", ["evil.com"]), false);
  assert.equal(domainMatches("notevil.com", ["evil.com"]), false);
  assert.equal(domainMatches("evil.com", []), false);
  assert.equal(domainMatches("", ["evil.com"]), false);
  assert.equal(domainMatches("evil.com", [""]), false);
});

test("M2: PaymentPolicyError carries the rejection reason separately from the message", () => {
  const error = new PaymentPolicyError("Payment denied: Domain is blocked by policy.", "Domain is blocked by policy.");
  assert.ok(error instanceof Error);
  assert.equal(error.name, "PaymentPolicyError");
  assert.equal(error.reason, "Domain is blocked by policy.");
  assert.match(error.message, /Domain is blocked by policy\.$/);
});

test("M3: send_payment's description matches the real REQUIRES_APPROVAL behavior, not a rejection", () => {
  const sendPayment = AGENT_TOOLS.find(({ name }) => name === "send_payment");
  assert.ok(sendPayment);
  assert.doesNotMatch(sendPayment.description ?? "", /will be rejected/i);
  assert.match(sendPayment.description ?? "", /creates a pending approval and pauses the task/i);
});

test("M3: system prompt instructs the model to pass domain on x402 check_policy calls", () => {
  const prompt = buildSystemPrompt({ dailyBudget: "0.50", approvalThreshold: "0.10" });
  assert.match(prompt, /x402_payment actions, always pass domain/i);
  // Must not disturb the M0-pinned assertions in tests/milestone-regression.test.mts.
  assert.match(prompt, /ALWAYS call check_policy before send_payment/);
});

test("M3: createExecutionContext starts with an empty pendingX402 map", () => {
  const context = createExecutionContext("agent-1", "task-1", "http://localhost:3000");
  assert.equal(context.agentId, "agent-1");
  assert.equal(context.taskId, "task-1");
  assert.equal(context.allowedOrigin, "http://localhost:3000");
  assert.equal(context.pendingX402.size, 0);
});
