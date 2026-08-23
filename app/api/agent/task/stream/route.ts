import { NextRequest } from "next/server";
import { z } from "zod";
import { runAgentTask } from "@/lib/agent";
import { getSessionAddress } from "@/lib/auth";
import {
  clearSessionTask,
  getSessionMessages,
  registerSessionTask,
  saveSessionMessages,
  stopSession,
} from "@/lib/autonomous-sessions";
import { getSessionMessages, saveSessionMessages } from "@/lib/autonomous-sessions";
import { getAgentByOwner } from "@/lib/dashboard-data";
import { getSupabaseClient } from "@/lib/supabase-client";
import { enforceRateLimit, noStoreJson, readJsonObject, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 300;

const bodySchema = z.object({
  agentId: z.uuid(),
  title: z.string().trim().min(1).max(500),
  // Optional: identifies an autonomous-mode session (see
  // lib/autonomous-sessions.ts) so this round continues the same model
  // conversation — including every prior tool call/result — instead of
  // starting fresh. Absent for regular human-typed chat messages.
  sessionId: z.string().trim().min(1).max(200).optional(),
}).strict();

/**
 * Browser-facing streaming sibling of /api/agent/task. Gated by the human
 * dashboard session cookie (not INTERNAL_API_KEY, which must never reach the
 * browser) — see lib/auth.ts. Streams newline-delimited JSON events as the
 * agent loop runs so the dashboard chat can render the model's text as it's
 * generated instead of waiting for the whole task to finish.
 */
export async function POST(request: NextRequest) {
  const sessionAddress = await getSessionAddress();
  if (!sessionAddress) return noStoreJson({ error: "Unauthorized." }, { status: 401 });

  const securityError = requireSameOrigin(request) ?? enforceRateLimit(request, "agent-task-stream", 10);
  if (securityError) return securityError;

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await readJsonObject(request));
  } catch (error) {
    return noStoreJson({ error: error instanceof Error ? error.message : "Invalid request body." }, { status: 400 });
  }

  const ownAgent = await getAgentByOwner(sessionAddress);
  if (!ownAgent || ownAgent.id !== body.agentId) {
    return noStoreJson({ error: "This agent does not belong to your wallet." }, { status: 403 });
  }
  if (ownAgent.status === "RUNNING" || ownAgent.status === "AWAITING_APPROVAL") {
    return noStoreJson({ error: "The agent is already handling a task." }, { status: 409 });
  }

  const supabase = getSupabaseClient();
  const { data: task, error } = await supabase
    .from("tasks")
    .insert({ agent_id: body.agentId, title: body.title, status: "PENDING" })
    .select("id")
    .single();
  if (error || !task) {
    return noStoreJson({ error: `Could not create task: ${error?.message ?? "unknown error"}` }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const abortController = new AbortController();
      const abortFromRequest = () => {
        abortController.abort();
        if (body.sessionId) stopSession(body.sessionId);
      };
      request.signal.addEventListener("abort", abortFromRequest, { once: true });
      const send = (event: Record<string, unknown>) => {
        if (abortController.signal.aborted) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        // The client can disconnect mid-stream (navigation, reload, an
        // autonomous-mode abort) while the agent loop is still writing —
        // the task/messages are already persisted at that point, so a
        // failed write here is just noise, not a real failure.
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // ignore — destination stream already closed
        }
      };
      send({ type: "task_created", taskId: task.id });
      try {
        if (body.sessionId && !registerSessionTask(body.sessionId, task.id, abortController)) {
          abortController.abort();
        }
        const priorMessages = body.sessionId ? (getSessionMessages(body.sessionId) ?? undefined) : undefined;
        const outcome = await runAgentTask(task.id, {
          allowedOrigin: request.nextUrl.origin,
          onDelta: (delta) => send(delta),
          priorMessages,
          body.sessionId ? (messages) => saveSessionMessages(body.sessionId!, messages) : undefined,
          abortController.signal
        );
          onMessagesFinal: body.sessionId
            ? (messages) => saveSessionMessages(body.sessionId!, messages)
            : undefined,
        });
        send({ type: "done", ...outcome });
      } catch (loopError) {
        send({
          type: "done",
          outcome: "FAILED",
          reason: loopError instanceof Error ? loopError.message : String(loopError),
        });
      } finally {
        request.signal.removeEventListener("abort", abortFromRequest);
        if (body.sessionId) clearSessionTask(body.sessionId, task.id);
        try {
          controller.close();
        } catch {
   
        }
      }
    },
    cancel() {
      if (body.sessionId) stopSession(body.sessionId);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
