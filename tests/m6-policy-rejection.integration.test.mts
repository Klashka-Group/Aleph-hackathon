import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { createExecutionContext, dispatchToolCall } from "../lib/agent-tools-handlers.ts";
import { evaluatePaymentPolicy } from "../lib/payment-policy.ts";
import { PaymentPolicyError, sendUsdtPayment } from "../lib/wallet.ts";

const url = process.env.SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const integrationTest = url && secret ? test : test.skip;

integrationTest("M6: daily-limit rejection blocks x402 payment and is auditable", async () => {
  const db = createClient(url!, secret!, { auth: { persistSession: false } });
  const agentId = randomUUID();
  const taskId = randomUUID();
  const recipient = "0x000000000000000000000000000000000000dEaD";

  try {
    for (const [table, row] of [
      [
        "agents",
        {
          id: agentId,
          name: "M6 policy rejection integration test",
          status: "IDLE",
          daily_budget: "0.10",
          approval_threshold: "1.00",
        },
      ],
      [
        "policies",
        {
          agent_id: agentId,
          daily_limit: "0.10",
          per_tx_limit: "1.00",
          approval_threshold: "1.00",
          blocked_domains: [],
          allowed_domains: [],
          blocked_recipients: [],
          allowed_recipients: [],
        },
      ],
      [
        "tasks",
        {
          id: taskId,
          agent_id: agentId,
          title: "M6 policy rejection integration test task",
          status: "RUNNING",
        },
      ],
      [
        "transactions",
        {
          agent_id: agentId,
          type: "x402_payment",
          amount: "0.08",
          recipient,
          status: "SUCCESS",
        },
      ],
    ] as const) {
      const { error } = await db.from(table).insert(row);
      assert.equal(error, null, `Could not create ${table} test data: ${error?.message}`);
    }

    const decision = await evaluatePaymentPolicy({
      agentId,
      recipient,
      amountBaseUnits: 50_000n,
      decimals: 6,
      domain: "localhost",
    });
    assert.deepEqual(decision, { decision: "REJECTED", reason: "Daily budget exceeded." });

    const toolResult = await dispatchToolCall(
      {
        type: "tool_use",
        id: "m6-policy-check",
        name: "check_policy",
        input: { action: "x402_payment", amount: "0.05", recipient, domain: "localhost" },
      } as never,
      createExecutionContext(agentId, taskId, "http://localhost:3000")
    );
    assert.equal(toolResult.haltReason, undefined, "A rejection must not pause or fail the task loop.");
    assert.deepEqual(JSON.parse(String(toolResult.result.content)), decision);

    await assert.rejects(
      () =>
        sendUsdtPayment({
          agentId,
          recipient,
          amount: "0.05",
          type: "x402_payment",
          domain: "localhost",
        }),
      (error: unknown) => error instanceof PaymentPolicyError && error.reason === "Daily budget exceeded."
    );

    const { data: events, error: eventsError } = await db
      .from("events")
      .select("event_type, details")
      .eq("agent_id", agentId);
    assert.equal(eventsError, null, eventsError?.message);
    assert.ok(events?.some((event) => event.event_type === "policy_rejected"));

    const { data: transactions, error: transactionsError } = await db
      .from("transactions")
      .select("type, amount, status")
      .eq("agent_id", agentId);
    assert.equal(transactionsError, null, transactionsError?.message);
    assert.equal(transactions?.length, 1, "A rejected payment must not create a transaction.");
    assert.deepEqual(transactions?.[0], { type: "x402_payment", amount: 0.08, status: "SUCCESS" });
  } finally {
    const { error } = await db.from("agents").delete().eq("id", agentId);
    assert.equal(error, null, `Could not remove M6 test data: ${error?.message}`);
  }
});
