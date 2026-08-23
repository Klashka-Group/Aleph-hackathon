import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase-client";
import type { AgentStatus } from "@/lib/types";

export async function logAgentEvent(
  input: {
    agentId: string;
    taskId?: string | null;
    eventType: string;
    details?: Record<string, unknown>;
  },
  supabase: SupabaseClient = getSupabaseClient()
): Promise<void> {
  const { error } = await supabase.from("events").insert({
    agent_id: input.agentId,
    task_id: input.taskId ?? null,
    event_type: input.eventType,
    details: input.details ?? {},
  });
  if (error) throw new Error(`Could not write agent event: ${error.message}`);
}

export async function setAgentStatus(
  input: {
    agentId: string;
    taskId?: string | null;
    status: AgentStatus;
    previousStatus?: AgentStatus;
    reason: string;
  },
  supabase: SupabaseClient = getSupabaseClient()
): Promise<void> {
  const { error } = await supabase.from("agents").update({ status: input.status }).eq("id", input.agentId);
  if (error) throw new Error(`Could not update agent status: ${error.message}`);
  await logAgentEvent(
    {
      agentId: input.agentId,
      taskId: input.taskId,
      eventType: "agent_status_changed",
      details: {
        previousStatus: input.previousStatus,
        status: input.status,
        reason: input.reason,
      },
    },
    supabase
  );
}
