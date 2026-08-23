import { NextRequest } from "next/server";
import { getSupabaseClient } from "@/lib/supabase-client";
import { listApprovals } from "@/lib/approvals";
import { enforceRateLimit, isUuid, noStoreJson, requireInternalApiKey } from "@/lib/security";

export const runtime = "nodejs";

/** GET /api/agent/status?agentId=<uuid> — agent state, latest task, pending approvals, recent activity. */
export async function GET(request: NextRequest) {
  const securityError = requireInternalApiKey(request) ?? enforceRateLimit(request, "agent-status", 30);
  if (securityError) return securityError;
  const agentId = request.nextUrl.searchParams.get("agentId");
  if (!agentId || !isUuid(agentId)) return noStoreJson({ error: "A valid agentId is required." }, { status: 400 });

  try {
    const supabase = getSupabaseClient();
    const [{ data: agent, error: agentError }, { data: task }, pendingApprovals, { data: events }] = await Promise.all([
      supabase.from("agents").select("id, name, status, wallet_address, daily_budget, approval_threshold").eq("id", agentId).maybeSingle(),
      supabase
        .from("tasks")
        .select("id, title, status, created_at, completed_at, result")
        .eq("agent_id", agentId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      listApprovals({ agentId, status: "PENDING" }),
      supabase
        .from("events")
        .select("id, agent_id, task_id, event_type, details, timestamp")
        .eq("agent_id", agentId)
        .order("timestamp", { ascending: false })
        .limit(20),
    ]);
    if (agentError || !agent) return noStoreJson({ error: "Agent was not found." }, { status: 404 });

    return noStoreJson({
      agent,
      task: task ?? null,
      pendingApprovals,
      recentEvents: events ?? [],
    });
  } catch {
    return noStoreJson({ error: "Unable to read agent status." }, { status: 500 });
  }
}
