import { NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSessionTaskId, stopSession } from "@/lib/autonomous-sessions";
import { getSessionAddress } from "@/lib/auth";
import { getAgentByOwner } from "@/lib/dashboard-data";
import { getSupabaseClient } from "@/lib/supabase-client";
import { enforceRateLimit, noStoreJson, readJsonObject, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";

const bodySchema = z.object({
  sessionId: z.string().trim().min(1).max(200),
});

export async function POST(request: NextRequest) {
  const sessionAddress = await getSessionAddress();
  if (!sessionAddress) return noStoreJson({ error: "Unauthorized." }, { status: 401 });

  const securityError = requireSameOrigin(request) ?? enforceRateLimit(request, "agent-task-stop", 20);
  if (securityError) return securityError;

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await readJsonObject(request));
  } catch (error) {
    return noStoreJson({ error: error instanceof Error ? error.message : "Invalid request body." }, { status: 400 });
  }

  const taskId = getCurrentSessionTaskId(body.sessionId);
  const ownAgent = await getAgentByOwner(sessionAddress);
  if (!ownAgent) return noStoreJson({ error: "Agent was not found." }, { status: 404 });

  const supabase = getSupabaseClient();
  if (taskId) {
    const { data: task, error: taskError } = await supabase
      .from("tasks")
      .select("id, agent_id, status")
      .eq("id", taskId)
      .maybeSingle();
    if (taskError) return noStoreJson({ error: "Could not load active task." }, { status: 500 });
    if (task && task.agent_id !== ownAgent.id) return noStoreJson({ error: "Forbidden." }, { status: 403 });
  }

  const stopped = stopSession(body.sessionId);
  if (stopped.taskId) {
    await supabase
      .from("tasks")
      .update({ status: "FAILED", result: "Task stopped by user.", completed_at: new Date().toISOString() })
      .eq("id", stopped.taskId)
      .in("status", ["PENDING", "RUNNING"]);
    await supabase.from("agents").update({ status: "IDLE" }).eq("id", ownAgent.id).neq("status", "AWAITING_APPROVAL");
  }

  return noStoreJson({ ok: true, taskId: stopped.taskId });
}
