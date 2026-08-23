import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/supabase-client";
import { isUuid } from "@/lib/security";
import type { AgentEvent } from "@/lib/types";

export interface EventQuery {
  agentId: string;
  taskId?: string;
  after?: string;
  limit: number;
}

export class InvalidEventQueryError extends Error {}

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function parseEventQuery(url: URL): EventQuery {
  const agentId = url.searchParams.get("agentId") ?? "";
  const taskId = url.searchParams.get("taskId") ?? undefined;
  const afterParam = url.searchParams.get("after") ?? undefined;
  const limitParam = url.searchParams.get("limit") ?? "50";
  const limit = Number(limitParam);

  if (!isUuid(agentId)) throw new InvalidEventQueryError("A valid agentId is required.");
  if (taskId && !isUuid(taskId)) throw new InvalidEventQueryError("taskId must be a UUID.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new InvalidEventQueryError("limit must be an integer from 1 to 100.");
  }

  let after: string | undefined;
  if (afterParam) {
    const date = new Date(afterParam);
    if (!ISO_TIMESTAMP.test(afterParam) || Number.isNaN(date.getTime())) {
      throw new InvalidEventQueryError("after must be an ISO-8601 timestamp.");
    }
    after = date.toISOString();
  }
  return { agentId, taskId, after, limit };
}

export async function listRecentEvents(
  input: EventQuery,
  supabase: SupabaseClient = getSupabaseClient()
): Promise<AgentEvent[]> {
  let query = supabase
    .from("events")
    .select("id, agent_id, task_id, event_type, details, timestamp")
    .eq("agent_id", input.agentId);
  if (input.taskId) query = query.eq("task_id", input.taskId);
  if (input.after) query = query.gt("timestamp", input.after);
  const { data, error } = await query.order("timestamp", { ascending: Boolean(input.after) }).limit(input.limit);
  if (error) throw new Error(`Could not load events: ${error.message}`);
  return (data ?? []) as AgentEvent[];
}

export function newestEventCursor(events: AgentEvent[]): string | null {
  return events.reduce<string | null>(
    (latest, event) => (!latest || event.timestamp > latest ? event.timestamp : latest),
    null
  );
}
