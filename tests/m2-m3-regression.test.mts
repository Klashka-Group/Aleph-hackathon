import assert from "node:assert/strict";
import test from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { domainMatches } from "../lib/guardrails.ts";
import { PaymentPolicyError } from "../lib/wallet.ts";
import { AGENT_TOOLS } from "../lib/agent-tools.ts";
import { buildSystemPrompt } from "../lib/system-prompt.ts";
import {
  createExecutionContext,
  dispatchToolCall,
  type AgentToolDependencies,
} from "../lib/agent-tools-handlers.ts";
import { evaluatePaymentPolicyRules } from "../lib/payment-policy.ts";
import { makeX402Request, retryX402Payment } from "../lib/x402/service.ts";
import { registerDemoPayment, resetDemoState } from "../lib/x402/store.ts";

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

test("M6: full human-approved x402 flow pays, resumes, retries, and leaves an observable event trail", async () => {
  const startedAt = performance.now();
  const agentId = "00000000-0000-4000-8000-000000000001";
  const taskId = "00000000-0000-4000-8000-000000000002";
  const recipient = "0x000000000000000000000000000000000000dEaD";
  const paidUrl = "https://market.example.com/crypto";
  const requirementId = "00000000-0000-4000-8000-000000000003";
  const txHash = `0x${"a".repeat(64)}`;
  const events: string[] = ["task_started"];
  let paymentInput: Parameters<AgentToolDependencies["sendUsdtPayment"]>[0] | undefined;
  let retryInput: Parameters<AgentToolDependencies["retryX402Payment"]>[0] | undefined;

  const fakeSupabase = {
    from(table: string) {
      assert.equal(table, "events");
      return {
        async insert(row: { event_type: string }) {
          events.push(row.event_type);
          return { error: null };
        },
      };
    },
  };

  const dependencies = {
    getSupabaseClient: (() => fakeSupabase) as unknown as AgentToolDependencies["getSupabaseClient"],
    evaluatePaymentPolicy: async (input) =>
      evaluatePaymentPolicyRules({
        ...input,
        guardrails: {
          agentId,
          dailyLimit: "0.50",
          perTxLimit: "0.10",
          approvalThreshold: "0.10",
          blockedDomains: [],
          allowedDomains: ["market.example.com"],
          blockedRecipients: [],
          allowedRecipients: [recipient],
        },
        spentBaseUnits: 0n,
      }),
    getDailySpending: async () => ({
      spentBaseUnits: 0n,
      spentDisplay: "0",
      dailyLimitBaseUnits: 500_000n,
      dailyLimitDisplay: "0.50",
      remainingBaseUnits: 500_000n,
      remainingDisplay: "0.50",
    }),
    getUsdtBalance: async () => ({
      address: recipient,
      network: "sepolia",
      tokenAddress: recipient,
      tokenSymbol: "USD₮" as const,
      decimals: 6,
      balance: "1",
      balanceBaseUnits: "1000000",
      fetchedAt: new Date().toISOString(),
    }),
    sendUsdtPayment: async (input) => {
      paymentInput = input;
      events.push("approval_requested");
      return {
        status: "AWAITING_APPROVAL" as const,
        transactionId: "00000000-0000-4000-8000-000000000004",
        approvalId: "00000000-0000-4000-8000-000000000005",
        reason: "Every payment requires human approval before it executes.",
      };
    },
    makeX402Request: async (input) => {
      events.push("http_402_received");
      return {
        status: 402,
        paymentRequired: {
          id: requirementId,
          amount: "0.03",
          recipient,
          reason: "Real-time crypto market data",
          requestUrl: input.url,
          requestMethod: "GET" as const,
          requestHeaders: {},
          agentId,
          taskId,
          status: "UNPAID" as const,
          createdAt: new Date().toISOString(),
        },
      };
    },
    retryX402Payment: async (input) => {
      retryInput = input;
      events.push("x402_retry_succeeded", "data_received");
      return {
        status: 200,
        data: { symbol: "ETH", priceUsd: "4200.00" },
        requirementId,
      };
    },
  } satisfies AgentToolDependencies;

  const context = createExecutionContext(agentId, taskId, "https://market.example.com");
  const firstRequest = await dispatchToolCall(
    toolUse("http-1", "make_http_request", { url: paidUrl }),
    context,
    dependencies
  );
  assert.deepEqual(JSON.parse(textResult(firstRequest)), {
    status: 402,
    paymentRequired: {
      amount: "0.03",
      recipient,
      reason: "Real-time crypto market data",
    },
  });

  const policy = await dispatchToolCall(
    toolUse("policy-1", "check_policy", {
      action: "x402_payment",
      amount: "0.03",
      recipient,
      domain: "market.example.com",
    }),
    context,
    dependencies
  );
  assert.deepEqual(JSON.parse(textResult(policy)), {
    decision: "REQUIRES_APPROVAL",
    reason: "Every payment requires human approval before it executes.",
  });

  const payment = await dispatchToolCall(
    toolUse("payment-1", "send_payment", {
      amount: "0.03",
      recipient,
      reason: "Crypto research API",
    }),
    context,
    dependencies
  );
  assert.equal(paymentInput?.type, "x402_payment");
  assert.equal(paymentInput?.domain, "market.example.com");
  assert.equal(payment.haltReason, "AWAITING_APPROVAL");

  // Simulate the immutable human approval plus the WDK execution performed
  // by decideApproval before the persisted agent checkpoint is resumed.
  events.push("approval_granted", "payment_started", "payment_confirmed");
  const pendingRequirement = context.pendingX402.get(paidUrl);
  assert.ok(pendingRequirement);
  pendingRequirement.paymentTxHash = txHash;

  const retried = await dispatchToolCall(
    toolUse("http-2", "make_http_request", { url: paidUrl }),
    context,
    dependencies
  );
  assert.deepEqual(JSON.parse(textResult(retried)), {
    status: 200,
    data: { symbol: "ETH", priceUsd: "4200.00" },
  });
  assert.deepEqual(retryInput, { originalRequestId: requirementId, paymentTxHash: txHash });
  assert.equal(context.pendingX402.size, 0);

  events.push("task_completed");
  assert.deepEqual(events, [
    "task_started",
    "http_402_received",
    "policy_evaluation_started",
    "policy_requires_approval",
    "approval_requested",
    "approval_granted",
    "payment_started",
    "payment_confirmed",
    "x402_retry_succeeded",
    "data_received",
    "task_completed",
  ]);
  assert.ok(performance.now() - startedAt < 60_000, "The full flow must finish in under one minute.");
});

test("M6: real x402 service parses HTTP 402 and replays the request exactly once after proof", async () => {
  const originalFetch = globalThis.fetch;
  const databaseEnvironment = [
    "SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
  ] as const;
  const previousEnvironment = new Map(databaseEnvironment.map((key) => [key, process.env[key]]));
  const recipient = "0x000000000000000000000000000000000000dEaD";
  const paidUrl = "https://paid.example.com/market";
  const txHash = `0x${"b".repeat(64)}`;
  let requests = 0;

  for (const key of databaseEnvironment) delete process.env[key];
  globalThis.fetch = async (_input, init) => {
    requests += 1;
    const headers = new Headers(init?.headers);
    if (headers.get("x-payment-proof") === txHash) {
      return Response.json({ paid: true, data: { symbol: "BTC", trend: "up" } });
    }

    const requirement = {
      x402Version: 2,
      resource: { url: paidUrl, description: "Market data" },
      accepts: [
        {
          scheme: "exact",
          network: "eip155:11155111",
          amount: "30000",
          asset: recipient,
          payTo: recipient,
          extra: { decimals: 6, displayAmount: "0.03" },
        },
      ],
    };
    return Response.json(
      { error: "Payment required", paymentRequired: requirement },
      {
        status: 402,
        headers: { "payment-required": Buffer.from(JSON.stringify(requirement)).toString("base64") },
      }
    );
  };

  try {
    await resetDemoState();
    const first = await makeX402Request(
      { url: paidUrl, agentId: "agent-m6", taskId: "task-m6" },
      "https://paid.example.com"
    );
    assert.equal(first.status, 402);
    assert.equal(first.paymentRequired?.amount, "0.03");
    assert.equal(first.paymentRequired?.recipient, recipient);

    registerDemoPayment({
      txHash,
      amount: "0.03",
      recipient,
      agentId: "agent-m6",
    });
    const replay = await retryX402Payment({
      originalRequestId: first.paymentRequired!.id,
      paymentTxHash: txHash,
    });
    assert.equal(replay.status, 200);
    assert.deepEqual(replay.data, { paid: true, data: { symbol: "BTC", trend: "up" } });
    assert.equal(requests, 2);
  } finally {
    globalThis.fetch = originalFetch;
    await resetDemoState();
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

function toolUse(id: string, name: string, input: Record<string, unknown>): Anthropic.ToolUseBlock {
  return { type: "tool_use", id, name, input, caller: { type: "direct" } };
}

function textResult(dispatch: Awaited<ReturnType<typeof dispatchToolCall>>): string {
  const content = dispatch.result.content;
  if (typeof content !== "string") throw new Error("Expected a textual tool result.");
  return content;
}
