import assert from "node:assert/strict";

const baseUrl = (process.env.AGENTPAY_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const agentId = process.env.AGENTPAY_AGENT_ID;
const internalKey = process.env.INTERNAL_API_KEY;

assert.ok(agentId, "Set AGENTPAY_AGENT_ID to an agent UUID seeded in Supabase.");
assert.ok(internalKey, "Set INTERNAL_API_KEY to the same server-only value used by the running app.");

const walletResponse = await fetch(`${baseUrl}/api/wallet?agentId=${encodeURIComponent(agentId)}`, {
  headers: { "x-agentpay-internal-key": internalKey },
});
const wallet = (await walletResponse.json()) as { balance?: { balance?: string }; error?: string };
assert.equal(walletResponse.status, 200, wallet.error ?? `Wallet endpoint returned HTTP ${walletResponse.status}.`);
const walletBalance = Number(wallet.balance?.balance ?? "0");
assert.ok(
  Number.isFinite(walletBalance) && walletBalance >= 0.03,
  `Fund the configured WDK test wallet with at least 0.03 USD₮ before running M6 (current: ${walletBalance}).`
);

const startedAt = performance.now();
const paidEndpoint = `${baseUrl}/api/paid-data?scenario_id=small&cost=0.03`;
const response = await fetch(`${baseUrl}/api/agent/task`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-agentpay-internal-key": internalKey,
  },
  body: JSON.stringify({
    agentId,
    title:
      `Research crypto market, budget $0.50. Use the x402 market-data endpoint ${paidEndpoint}, ` +
      "pay its $0.03 requirement if policy approves, retry it, and summarize the returned data.",
  }),
});
const taskRun = (await response.json()) as {
  taskId?: string;
  outcome?: { outcome?: string; result?: string; reason?: string };
  error?: string;
};
assert.equal(response.status, 201, taskRun.error ?? `Task endpoint returned HTTP ${response.status}.`);
assert.equal(taskRun.outcome?.outcome, "COMPLETED", taskRun.outcome?.reason ?? "Agent did not complete.");

const statusResponse = await fetch(`${baseUrl}/api/agent/status?agentId=${encodeURIComponent(agentId)}`, {
  headers: { "x-agentpay-internal-key": internalKey },
});
const status = (await statusResponse.json()) as {
  task?: { id?: string; status?: string } | null;
  recentEvents?: Array<{ event_type?: string; timestamp?: string }>;
  error?: string;
};
assert.equal(statusResponse.status, 200, status.error ?? `Status endpoint returned HTTP ${statusResponse.status}.`);
assert.equal(status.task?.id, taskRun.taskId);
assert.equal(status.task?.status, "COMPLETED");

const observedEvents = [...(status.recentEvents ?? [])]
  .reverse()
  .map((event) => event.event_type)
  .filter((event): event is string => Boolean(event));
const requiredEvents = [
  "task_started",
  "http_402_received",
  "policy_approved",
  "payment_started",
  "payment_confirmed",
  "x402_retry_succeeded",
  "task_completed",
];
let cursor = -1;
for (const eventType of requiredEvents) {
  cursor = observedEvents.indexOf(eventType, cursor + 1);
  assert.notEqual(cursor, -1, `Dashboard activity is missing ${eventType}. Observed: ${observedEvents.join(", ")}`);
}

const elapsedMs = performance.now() - startedAt;
assert.ok(elapsedMs < 60_000, `Full flow took ${(elapsedMs / 1000).toFixed(1)}s (expected under 60s).`);

console.info(
  JSON.stringify(
    {
      ok: true,
      taskId: taskRun.taskId,
      elapsedMs: Math.round(elapsedMs),
      observedEvents,
      result: taskRun.outcome?.result,
    },
    null,
    2
  )
);
