import { NextRequest } from "next/server";
import { z } from "zod";
import { runAgentTask } from "@/lib/agent";
import { getSupabaseClient } from "@/lib/supabase-client";
import { enforceRateLimit, noStoreJson, readJsonObject, requireInternalApiKey, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 300;

const bodySchema = z.object({
  agentId: z.uuid(),
  title: z.string().trim().min(1).max(500),
}).strict();

/**
 * POST /api/agent/task — creates a task and synchronously runs it to
 * completion, pause, or failure. This app has no background-job queue, so
 * the request blocks for the full agent loop duration (potentially several
 * Claude round-trips plus one on-chain confirmation wait of up to 30s) —
 * acceptable for a hackathon demo, a real constraint for a serverless
 * request-duration cap.
 */
export async function POST(request: NextRequest) {
  const securityError =
    requireInternalApiKey(request) ?? requireSameOrigin(request) ?? enforceRateLimit(request, "agent-task", 5);
  if (securityError) return securityError;
  try {
    const body = bodySchema.parse(await readJsonObject(request));
    const supabase = getSupabaseClient();
    const { data: agent, error: agentError } = await supabase
      .from("agents")
      .select("status")
      .eq("id", body.agentId)
      .maybeSingle();
    if (agentError || !agent) {
      return noStoreJson({ error: "Agent was not found." }, { status: 404 });
    }
    if (agent.status === "RUNNING" || agent.status === "AWAITING_APPROVAL") {
      return noStoreJson({ error: "The agent is already handling a task." }, { status: 409 });
    }
    const { data: task, error } = await supabase
      .from("tasks")
      .insert({ agent_id: body.agentId, title: body.title, status: "PENDING" })
      .select("id")
      .single();
    if (error || !task) {
      return noStoreJson({ error: "Could not create task." }, { status: 400 });
    }

    const outcome = await runAgentTask(task.id, { allowedOrigin: request.nextUrl.origin });
    return noStoreJson({ taskId: task.id, outcome }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return noStoreJson({ error: "Invalid task request.", issues: error.issues }, { status: 400 });
    }
    return noStoreJson({ error: "Unable to run task." }, { status: 500 });
  }
}
