import {
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  CheckCircle2,
  Clock,
  DollarSign,
  Globe,
  MessageCircle,
  ShieldCheck,
  ShieldX,
  Target,
  Wallet,
  Wrench,
  XCircle,
} from "lucide-react";
import type { AgentEvent } from "@/lib/types";

/**
 * Renders one audit-trail event in plain language for a non-technical user.
 * Only observable actions/outcomes are ever logged to `events` (see
 * lib/system-prompt.ts rule 6 and lib/agent-tools-handlers.ts) — this
 * component never has private model reasoning to accidentally display.
 * Falls back to a humanized version of unrecognized event_type strings
 * (the events table has no CHECK constraint, and both the model's own
 * log_event calls and future event types can introduce new values).
 */

const EVENT_META: Record<string, { label: string; icon: typeof Clock; className: string }> = {
  task_started: { label: "Task started", icon: Clock, className: "text-blue-600" },
  task_completed: { label: "Task completed", icon: CheckCircle2, className: "text-emerald-600" },
  task_failed: { label: "Task failed", icon: AlertTriangle, className: "text-destructive" },
  agent_status_changed: { label: "Status changed", icon: Clock, className: "text-muted-foreground" },
  tool_call_executed: { label: "Agent took an action", icon: Wrench, className: "text-muted-foreground" },

  searching_for_service: { label: "Searching for a service", icon: Globe, className: "text-blue-600" },
  api_discovered: { label: "Paid API discovered", icon: Globe, className: "text-blue-600" },
  http_402_received: { label: "Payment required (HTTP 402)", icon: DollarSign, className: "text-amber-600" },
  http_request_made: { label: "Request sent", icon: Globe, className: "text-muted-foreground" },
  http_request_succeeded: { label: "Request succeeded", icon: CheckCircle2, className: "text-emerald-600" },
  api_request_retried: { label: "Request retried after payment", icon: ArrowRightLeft, className: "text-blue-600" },
  data_received: { label: "Data received", icon: CheckCircle2, className: "text-emerald-600" },

  payment_requirement_parsed: { label: "Payment requirement found", icon: DollarSign, className: "text-amber-600" },
  policy_evaluation_started: { label: "Checking policy", icon: ShieldCheck, className: "text-muted-foreground" },
  policy_approved: { label: "Policy approved", icon: ShieldCheck, className: "text-emerald-600" },
  policy_rejected: { label: "Policy rejected", icon: ShieldX, className: "text-destructive" },
  policy_requires_approval: { label: "Human approval required", icon: AlertTriangle, className: "text-amber-600" },
  payment_started: { label: "Payment sent", icon: DollarSign, className: "text-blue-600" },
  payment_confirmed: { label: "Payment confirmed", icon: CheckCircle2, className: "text-emerald-600" },
  payment_failed: { label: "Payment failed", icon: Ban, className: "text-destructive" },
  balance_checked: { label: "Balance checked", icon: Wallet, className: "text-muted-foreground" },

  approval_requested: { label: "Approval requested", icon: AlertTriangle, className: "text-amber-600" },
  approval_granted: { label: "Approval granted", icon: CheckCircle2, className: "text-emerald-600" },
  approval_denied: { label: "Approval denied", icon: ShieldX, className: "text-destructive" },

  position_watch_created: { label: "Stop-loss/take-profit watch set", icon: Target, className: "text-blue-600" },
  position_watch_triggered: { label: "Watch triggered", icon: AlertTriangle, className: "text-amber-600" },
  position_watch_closed: { label: "Watch closed", icon: CheckCircle2, className: "text-emerald-600" },
  position_watch_cancelled: { label: "Watch cancelled", icon: XCircle, className: "text-muted-foreground" },
  position_watch_error: { label: "Watch error", icon: Ban, className: "text-destructive" },

  trading_preferences_saved: { label: "Trading preferences saved", icon: MessageCircle, className: "text-blue-600" },
};

function humanize(eventType: string): string {
  return eventType
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function summarizeDetails(details: Record<string, unknown> | null): string | null {
  if (!details) return null;
  const parts: string[] = [];
  if (typeof details.amount === "string") parts.push(`${details.amount} USD₮`);
  if (typeof details.recipient === "string") parts.push(`to ${details.recipient.slice(0, 10)}…`);
  if (typeof details.reason === "string") parts.push(details.reason);
  if (typeof details.tool === "string") parts.push(details.tool);
  return parts.length > 0 ? parts.join(" — ") : null;
}

export function EventRow({ event }: { event: AgentEvent }) {
  const meta = EVENT_META[event.event_type] ?? {
    label: humanize(event.event_type),
    icon: Clock,
    className: "text-muted-foreground",
  };
  const Icon = meta.icon;
  const detailSummary = summarizeDetails(event.details);

  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon className={`mt-0.5 size-4 shrink-0 ${meta.className}`} />
      <div className="flex flex-1 flex-col">
        <span className="font-medium">{meta.label}</span>
        {detailSummary && <span className="text-xs text-muted-foreground">{detailSummary}</span>}
      </div>
      <span className="shrink-0 text-xs text-muted-foreground">
        {new Date(event.timestamp).toLocaleTimeString()}
      </span>
    </div>
  );
}
