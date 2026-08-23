import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { POST as startTask } from "../app/api/agent/task/route.ts";
import { GET as getStatus } from "../app/api/agent/status/route.ts";
import { GET as getEvents } from "../app/api/events/route.ts";
import { POST as decideApproval } from "../app/api/approvals/[id]/route.ts";
import { buildApprovalResumeNote, parseAgentCheckpoint } from "../lib/agent.ts";
import { decideApprovalAndResume } from "../lib/approval-workflow.ts";
import { InvalidEventQueryError, newestEventCursor, parseEventQuery } from "../lib/events.ts";
import type { AgentEvent } from "../lib/types.ts";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const AGENT_ID = "123e4567-e89b-42d3-a456-426614174000";
const TASK_ID = "123e4567-e89b-42d3-a456-426614174001";
const APPROVAL_ID = "123e4567-e89b-42d3-a456-426614174002";
const TRANSACTION_ID = "123e4567-e89b-42d3-a456-426614174003";

test("M6: event query supports recent reads and incremental polling", () => {
  assert.deepEqual(
    parseEventQuery(new URL(`http://localhost/api/events?agentId=${AGENT_ID}`)),
    { agentId: AGENT_ID, taskId: undefined, after: undefined, limit: 50 }
  );
  assert.deepEqual(
    parseEventQuery(
      new URL(`http://localhost/api/events?agentId=${AGENT_ID}&taskId=${TASK_ID}&after=2026-08-22T10:00:00Z&limit=25`)
    ),
    { agentId: AGENT_ID, taskId: TASK_ID, after: "2026-08-22T10:00:00.000Z", limit: 25 }
  );
  assert.throws(
    () => parseEventQuery(new URL("http://localhost/api/events?agentId=invalid")),
    InvalidEventQueryError
  );
  assert.throws(
    () => parseEventQuery(new URL(`http://localhost/api/events?agentId=${AGENT_ID}&limit=101`)),
    /limit must be an integer/
  );
  assert.throws(
    () => parseEventQuery(new URL(`http://localhost/api/events?agentId=${AGENT_ID}&after=123`)),
    /ISO-8601/
  );
});

test("M6: event cursor always points at the newest returned event", () => {
  const base = {
    agent_id: AGENT_ID,
    task_id: TASK_ID,
    event_type: "task_started" as const,
    details: {},
  };
  const events: AgentEvent[] = [
    { ...base, id: "1", timestamp: "2026-08-22T10:00:01.000Z" },
    { ...base, id: "2", timestamp: "2026-08-22T10:00:03.000Z" },
    { ...base, id: "3", timestamp: "2026-08-22T10:00:02.000Z" },
  ];
  assert.equal(newestEventCursor(events), "2026-08-22T10:00:03.000Z");
  assert.equal(newestEventCursor([]), null);
});

test("M6: approval decision resumes the same task with the immutable decision result", async () => {
  let resumedTaskId: string | undefined;
  let resumeContext: unknown;
  const result = await decideApprovalAndResume(
    { approvalId: APPROVAL_ID, decision: "APPROVED", approvedBy: "reviewer", allowedOrigin: "http://localhost" },
    {
      decide: async () => ({
        approvalId: APPROVAL_ID,
        transactionId: TRANSACTION_ID,
        agentId: AGENT_ID,
        taskId: TASK_ID,
        approvalStatus: "APPROVED",
        transactionStatus: "SUCCESS",
        hash: "0xabc",
        confirmedAt: "2026-08-22T10:00:00.000Z",
      }),
      runTask: async (taskId, options) => {
        resumedTaskId = taskId;
        resumeContext = options?.resume;
        return { outcome: "COMPLETED", result: "done" };
      },
    }
  );

  assert.equal(resumedTaskId, TASK_ID);
  assert.deepEqual(resumeContext, {
    approvalId: APPROVAL_ID,
    decision: "APPROVED",
    transactionStatus: "SUCCESS",
    transactionId: TRANSACTION_ID,
    hash: "0xabc",
    failureReason: undefined,
  });
  assert.deepEqual(result.resumeOutcome, { outcome: "COMPLETED", result: "done" });
});

test("M6: decisions without an agent task do not start an unrelated task", async () => {
  let runCount = 0;
  const result = await decideApprovalAndResume(
    { approvalId: APPROVAL_ID, decision: "REJECTED", approvedBy: "reviewer" },
    {
      decide: async () => ({
        approvalId: APPROVAL_ID,
        transactionId: TRANSACTION_ID,
        agentId: AGENT_ID,
        taskId: null,
        approvalStatus: "REJECTED",
        transactionStatus: "FAILED",
      }),
      runTask: async () => {
        runCount += 1;
        return { outcome: "COMPLETED", result: "unexpected" };
      },
    }
  );
  assert.equal(runCount, 0);
  assert.equal(result.resumeOutcome, null);
});

test("M6: checkpoints validate persisted tool state and resume notes prevent duplicate payments", () => {
  const checkpoint = {
    version: 1 as const,
    approvalId: APPROVAL_ID,
    transactionId: TRANSACTION_ID,
    allowedOrigin: "http://localhost:3000",
    messages: [{ role: "user" as const, content: "task" }],
    pendingX402: [["https://example.com/data", {
      requirementId: "req-1",
      amount: "0.03",
      recipient: "0x0000000000000000000000000000000000000001",
      createdAt: "2026-08-22T10:00:00.000Z",
    }]],
  };
  assert.deepEqual(parseAgentCheckpoint(checkpoint), checkpoint);
  assert.equal(parseAgentCheckpoint({ ...checkpoint, version: 2 }), null);
  assert.match(
    buildApprovalResumeNote({
      approvalId: APPROVAL_ID,
      decision: "APPROVED",
      transactionStatus: "SUCCESS",
      transactionId: TRANSACTION_ID,
    }),
    /Do not submit that payment again/
  );
  assert.match(
    buildApprovalResumeNote({
      approvalId: APPROVAL_ID,
      decision: "REJECTED",
      transactionStatus: "FAILED",
      transactionId: TRANSACTION_ID,
    }),
    /Do not retry transaction/
  );
});

test("M6: integration endpoints fail closed without the internal API key", async () => {
  await withInternalKey(undefined, async () => {
    const requests: Array<Promise<Response>> = [
      startTask(new NextRequest("http://localhost/api/agent/task", { method: "POST", body: "{}" })),
      getStatus(new NextRequest(`http://localhost/api/agent/status?agentId=${AGENT_ID}`)),
      getEvents(new NextRequest(`http://localhost/api/events?agentId=${AGENT_ID}`)),
      decideApproval(
        new NextRequest(`http://localhost/api/approvals/${APPROVAL_ID}`, { method: "POST", body: "{}" }),
        { params: Promise.resolve({ id: APPROVAL_ID }) }
      ),
    ];
    for (const response of await Promise.all(requests)) {
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
    }
  });
});

test("M6: authenticated endpoints reject invalid input before database access", async () => {
  await withInternalKey("test-internal-key", async () => {
    const headers = { "x-agentpay-internal-key": "test-internal-key" };
    const taskResponse = await startTask(new NextRequest("http://localhost/api/agent/task", {
      method: "POST",
      headers,
      body: JSON.stringify({ agentId: "invalid", title: "test" }),
    }));
    const statusResponse = await getStatus(new NextRequest("http://localhost/api/agent/status?agentId=invalid", { headers }));
    const eventsResponse = await getEvents(new NextRequest("http://localhost/api/events?agentId=invalid", { headers }));
    const approvalResponse = await decideApproval(
      new NextRequest("http://localhost/api/approvals/invalid", {
        method: "POST",
        headers,
        body: JSON.stringify({ decision: "APPROVED", approvedBy: "reviewer" }),
      }),
      { params: Promise.resolve({ id: "invalid" }) }
    );
    assert.deepEqual(
      [taskResponse.status, statusResponse.status, eventsResponse.status, approvalResponse.status],
      [400, 400, 400, 400]
    );
  });
});

test("M6: migration and routes contain the durable, owner-isolated integration contract", async () => {
  const [migration, unifiedApprovalRoute, eventsRoute, streamRoute, dashboardActions] = await Promise.all([
    readFile(`${repositoryRoot}supabase/migrations/20260823010000_agent_integration.sql`, "utf8"),
    readFile(`${repositoryRoot}app/api/approvals/[id]/route.ts`, "utf8"),
    readFile(`${repositoryRoot}app/api/events/route.ts`, "utf8"),
    readFile(`${repositoryRoot}app/api/agent/task/stream/route.ts`, "utf8"),
    readFile(`${repositoryRoot}lib/dashboard-actions.ts`, "utf8"),
  ]);
  assert.match(migration, /add column if not exists checkpoint jsonb/i);
  assert.match(unifiedApprovalRoute, /handleApprovalDecisionRequest/);
  assert.match(eventsRoute, /listRecentEvents/);
  assert.match(streamRoute, /getAgentByOwner\(sessionAddress\)/);
  assert.match(streamRoute, /ownAgent\.id !== body\.agentId/);
  assert.match(dashboardActions, /decideApprovalAndResume/);
  assert.match(dashboardActions, /approval\.transaction\.agentId !== ownAgent\.id/);
});

async function withInternalKey(value: string | undefined, assertion: () => Promise<void>): Promise<void> {
  const previous = process.env.INTERNAL_API_KEY;
  try {
    if (value === undefined) delete process.env.INTERNAL_API_KEY;
    else process.env.INTERNAL_API_KEY = value;
    await assertion();
  } finally {
    if (previous === undefined) delete process.env.INTERNAL_API_KEY;
    else process.env.INTERNAL_API_KEY = previous;
  }
}
