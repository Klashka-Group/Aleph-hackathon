"use client";

import { useMemo, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { EventRow } from "@/components/dashboard/event-row";
import type { AgentEvent } from "@/lib/types";

export const CATEGORY_FILTERS: Record<string, string[]> = {
  All: [],
  Tasks: ["task_started", "task_completed", "task_failed", "tool_call_executed", "agent_status_changed"],
  "x402 / API": [
    "searching_for_service",
    "api_discovered",
    "http_402_received",
    "http_request_made",
    "http_request_succeeded",
    "api_request_retried",
    "data_received",
  ],
  Payments: [
    "payment_requirement_parsed",
    "policy_evaluation_started",
    "policy_approved",
    "policy_rejected",
    "policy_requires_approval",
    "payment_started",
    "payment_confirmed",
    "payment_failed",
    "balance_checked",
  ],
  Approvals: ["approval_requested", "approval_granted", "approval_denied"],
};

export function ActivityFeed({ events }: { events: AgentEvent[] }) {
  const [category, setCategory] = useState("All");

  const filtered = useMemo(() => {
    const types = CATEGORY_FILTERS[category];
    if (!types || types.length === 0) return events;
    return events.filter((event) => types.includes(event.event_type));
  }, [events, category]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <Select value={category} onValueChange={(value) => value && setCategory(value)}>
        <SelectTrigger className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.keys(CATEGORY_FILTERS).map((key) => (
            <SelectItem key={key} value={key}>
              {key}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 pr-4">
          {filtered.length === 0 && <p className="text-sm text-muted-foreground">No events yet.</p>}
          {filtered.map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
