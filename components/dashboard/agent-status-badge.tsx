import { Badge } from "@/components/ui/badge";
import type { AgentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<AgentStatus, string> = {
  IDLE: "bg-muted text-muted-foreground",
  RUNNING: "bg-blue-600 text-white",
  PAUSED: "bg-amber-500 text-white",
  AWAITING_APPROVAL: "bg-amber-600 text-white animate-pulse",
  ERROR: "bg-destructive text-white",
};

const STATUS_LABEL: Record<AgentStatus, string> = {
  IDLE: "Idle",
  RUNNING: "Running",
  PAUSED: "Paused",
  AWAITING_APPROVAL: "Awaiting approval",
  ERROR: "Error",
};

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  return (
    <Badge className={cn("px-3 py-1 text-xs font-semibold", STATUS_STYLES[status])}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}
