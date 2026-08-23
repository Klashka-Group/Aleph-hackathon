import assert from "node:assert/strict";
import test from "node:test";
import {
  createExecutionContext,
  restoreExecutionContext,
  serializeExecutionContext,
} from "../lib/agent-tools-handlers.ts";
import { resumeApprovalTask } from "../lib/task-resumer.ts";

test("M6: approval checkpoint preserves an x402 requirement and confirmed payment proof", () => {
  const original = createExecutionContext("agent-m6", "task-m6", "https://app.example.com");
  original.pendingX402.set("https://api.example.com/market", {
    requirementId: "requirement-m6",
    amount: "2.00",
    recipient: "0x000000000000000000000000000000000000dEaD",
    domain: "api.example.com",
    createdAt: "2026-08-23T00:00:00.000Z",
  });

  const checkpoint = serializeExecutionContext(original);
  checkpoint.pendingX402["https://api.example.com/market"].paymentTxHash = `0x${"a".repeat(64)}`;

  const resumed = createExecutionContext("agent-m6", "task-m6", "https://app.example.com");
  restoreExecutionContext(resumed, checkpoint);
  assert.deepEqual(
    resumed.pendingX402.get("https://api.example.com/market"),
    checkpoint.pendingX402["https://api.example.com/market"]
  );
});

test("M6: a claimed approval resumes its paused task exactly once after payment", async () => {
  const events: string[] = [];
  let receivedContinuation = "";
  let receivedPaymentHash: string | undefined;
  const result = await resumeApprovalTask(
    {
      approvalId: "approval-m6",
      decision: "APPROVED",
      payment: { hash: `0x${"b".repeat(64)}`, confirmedAt: "2026-08-23T00:00:00.000Z" },
    },
    {
      claimApprovalCheckpoint: async () => ({
        taskId: "task-m6",
        agentId: "agent-m6",
        approvalId: "approval-m6",
        messages: [{ role: "user", content: "Pay for the required data." }],
        executionContext: {
          pendingX402: {
            "https://api.example.com/market": {
              requirementId: "requirement-m6",
              amount: "2.00",
              recipient: "0x000000000000000000000000000000000000dEaD",
              domain: "api.example.com",
              createdAt: "2026-08-23T00:00:00.000Z",
            },
          },
        },
        allowedOrigin: "https://app.example.com",
        state: "RESUMING",
      }),
      async markRunning() {
        events.push("running");
      },
      async runAgentTask(_taskId, _origin, _delta, _messages, _onMessages, continuation, context) {
        receivedContinuation = continuation ?? "";
        receivedPaymentHash = context?.pendingX402["https://api.example.com/market"].paymentTxHash;
        return { outcome: "COMPLETED", result: "Data received." };
      },
      async finishApprovalCheckpoint(_taskId, state) {
        events.push(state);
      },
    }
  );

  assert.deepEqual(result.outcome, { outcome: "COMPLETED", result: "Data received." });
  assert.match(receivedContinuation, /payment was confirmed/i);
  assert.equal(receivedPaymentHash, `0x${"b".repeat(64)}`);
  assert.deepEqual(events, ["running", "COMPLETED"]);
});
