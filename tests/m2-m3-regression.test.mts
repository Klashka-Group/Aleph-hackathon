import assert from "node:assert/strict";
import test from "node:test";
import { domainMatches } from "../lib/guardrails.ts";
import { PaymentPolicyError } from "../lib/wallet.ts";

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
