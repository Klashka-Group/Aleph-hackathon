import assert from "node:assert/strict";
import test from "node:test";
import { containsApiKey, detectApiKey, findApiKeys } from "../lib/api-key-detector.ts";

test("detects supported provider keys without returning their value", () => {
  const anthropic = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz123456";
  const groq = "gsk_abcdefghijklmnopqrstuvwxyz1234567890";
  const openai = "sk-proj-abcdefghijklmnopqrstuvwxyz1234567890";

  assert.deepEqual(detectApiKey(anthropic), { isLikelyApiKey: true, provider: "anthropic" });
  assert.deepEqual(detectApiKey(groq), { isLikelyApiKey: true, provider: "groq" });
  assert.deepEqual(detectApiKey(openai), { isLikelyApiKey: true, provider: "openai" });
  assert.deepEqual(detectApiKey(`OPENAI_API_KEY=${openai}`), { isLikelyApiKey: false, provider: null });
});

test("detects keys embedded in user text and only exposes metadata", () => {
  const key = "sk-proj-abcdefghijklmnopqrstuvwxyz1234567890";
  const matches = findApiKeys(`Please use this api_key: ${key}`);

  assert.equal(containsApiKey(`Please use this api_key: ${key}`), true);
  assert.equal(matches.length, 1);
  assert.equal(matches[0]?.provider, "openai");
  assert.equal("value" in matches[0], false);
});

test("detects generic assigned secrets even when the provider is unknown", () => {
  const matches = findApiKeys("api_key=abcdefghijklmnopqrstuvwxyz1234567890");

  assert.equal(matches.length, 1);
  assert.equal(matches[0]?.provider, "generic");
});

test("does not flag ordinary prompts or short key-like values", () => {
  assert.equal(containsApiKey("Check my wallet balance."), false);
  assert.equal(containsApiKey("api_key=short-value"), false);
  assert.deepEqual(detectApiKey("not-a-real-key"), { isLikelyApiKey: false, provider: null });
});
