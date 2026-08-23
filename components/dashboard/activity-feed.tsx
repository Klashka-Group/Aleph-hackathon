"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { EventRow } from "@/components/dashboard/event-row";
import { PnlChart, type DailyPnl } from "@/components/dashboard/pnl-chart";
import { PositionWatchCard } from "@/components/dashboard/position-watch-card";
import type { PositionWatch } from "@/lib/binance/position-watches";
import type { AgentEvent, Transaction } from "@/lib/types";

export const CATEGORY_FILTERS: Record<string, string[]> = {
  All: [],
  Binance: [
    "market_data_checked",
    "market_overview_checked",
    "testnet_balance_checked",
    "testnet_portfolio_checked",
    "testnet_order_checked",
    "testnet_orders_checked",
    "trade_requested",
    "trade_policy_approved",
    "trade_policy_rejected",
    "trade_submitted",
    "trade_filled",
    "trade_failed",
    "position_watch_created",
    "position_watch_triggered",
    "position_watch_closed",
    "position_watch_cancelled",
    "position_watch_error",
    "trading_preferences_saved",
  ],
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

type ChartMode =
  | { kind: "events"; success: string; failed: string; successLabel: string; failedLabel: string; title: string }
  | { kind: "total"; label: string; title: string }
  | { kind: "transactions"; title: string }
  | { kind: "watches-pnl"; title: string };

const CHART_MODE: Record<string, ChartMode> = {
  All: { kind: "total", label: "Eventos", title: "Actividad total" },
  Tasks: {
    kind: "events",
    success: "task_completed",
    failed: "task_failed",
    successLabel: "Completadas",
    failedLabel: "Fallidas",
    title: "Tareas completadas vs. fallidas",
  },
  "x402 / API": { kind: "total", label: "Eventos", title: "Actividad x402 / API" },
  Payments: { kind: "transactions", title: "Pagos exitosos vs. fallidos" },
  Approvals: {
    kind: "events",
    success: "approval_granted",
    failed: "approval_denied",
    successLabel: "Aprobadas",
    failedLabel: "Rechazadas",
    title: "Aprobaciones vs. rechazos",
  },
  Binance: { kind: "watches-pnl", title: "Ganado y perdido en Binance Testnet" },
};

const CHART_DAYS = 14;

function emptyBuckets(days: number): Map<string, { success: number; failed: number }> {
  const buckets = new Map<string, { success: number; failed: number }>();
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(now);
    day.setUTCDate(day.getUTCDate() - i);
    buckets.set(day.toISOString().slice(0, 10), { success: 0, failed: 0 });
  }
  return buckets;
}

function toSeries(buckets: Map<string, { success: number; failed: number }>): DailyPnl[] {
  return Array.from(buckets.entries()).map(([date, value]) => ({
    date: date.slice(5),
    success: Number(value.success.toFixed(4)),
    failed: Number(value.failed.toFixed(4)),
  }));
}

function buildEventCountSeries(events: AgentEvent[], successType: string, failedType: string): DailyPnl[] {
  const buckets = emptyBuckets(CHART_DAYS);
  for (const event of events) {
    const bucket = buckets.get(event.timestamp.slice(0, 10));
    if (!bucket) continue;
    if (event.event_type === successType) bucket.success += 1;
    else if (event.event_type === failedType) bucket.failed += 1;
  }
  return toSeries(buckets);
}

function buildTotalSeries(events: AgentEvent[], types: string[]): DailyPnl[] {
  const buckets = emptyBuckets(CHART_DAYS);
  for (const event of events) {
    if (types.length > 0 && !types.includes(event.event_type)) continue;
    const bucket = buckets.get(event.timestamp.slice(0, 10));
    if (!bucket) continue;
    bucket.success += 1;
  }
  return toSeries(buckets);
}

/**
 * Realized USDT gain/loss per day from closed watches: (closePrice - entryPrice) * quantity,
 * bucketed by closedAt — split by the computed sign rather than trusting the status label, so a
 * take-profit that closed slightly under target (slippage) still lands where the math says.
 */
function buildWatchPnlSeries(watches: PositionWatch[]): DailyPnl[] {
  const buckets = emptyBuckets(CHART_DAYS);
  for (const watch of watches) {
    if (!watch.closedAt || watch.closePrice === null) continue;
    const bucket = buckets.get(watch.closedAt.slice(0, 10));
    if (!bucket) continue;
    const pnl = (Number(watch.closePrice) - Number(watch.entryPrice)) * Number(watch.quantity);
    if (pnl > 0) bucket.success += pnl;
    else if (pnl < 0) bucket.failed += Math.abs(pnl);
  }
  return toSeries(buckets);
}

/** Which switcher category a given event type belongs to, or "All" if none of them claim it. */
function categoryForEventType(eventType: string): string {
  for (const [key, types] of Object.entries(CATEGORY_FILTERS)) {
    if (key !== "All" && types.includes(eventType)) return key;
  }
  return "All";
}

function buildTransactionAmountSeries(transactions: Transaction[]): DailyPnl[] {
  const buckets = emptyBuckets(CHART_DAYS);
  for (const tx of transactions) {
    const bucket = buckets.get(tx.timestamp.slice(0, 10));
    if (!bucket) continue;
    const amount = Number(tx.amount) || 0;
    if (tx.status === "SUCCESS") bucket.success += amount;
    else if (tx.status === "FAILED") bucket.failed += amount;
  }
  return toSeries(buckets);
}

export function ActivityFeed({
  events,
  transactions = [],
  positionWatches,
  compact = false,
  showChart = false,
  viewAllHref,
}: {
  events: AgentEvent[];
  /** Only needed when showChart is true and the Payments category is reachable. */
  transactions?: Transaction[];
  /**
   * All of this agent's watches (open and closed). When set, the Binance category shows the open
   * ones instead of raw events, and showChart's Binance chart computes realized gain/loss from the
   * closed ones.
   */
  positionWatches?: PositionWatch[];
  /** Dashboard-widget layout: shorter list, switcher instead of a dropdown. */
  compact?: boolean;
  /** Renders a category-aware chart below the list (dashboard widget only). */
  showChart?: boolean;
  /** When set, renders a "view full feed" link below the list (compact mode only). */
  viewAllHref?: string;
}) {
  // Compact (dashboard widget) mode auto-follows the most recent event's category — e.g. as soon
  // as the chat makes a Binance trade, the switcher jumps to Binance — until the user manually
  // picks a filter themselves, which then sticks for the rest of this mount.
  const [manualCategory, setManualCategory] = useState<string | null>(null);
  const autoCategory = useMemo(() => (events.length > 0 ? categoryForEventType(events[0].event_type) : "All"), [events]);
  const category = compact ? (manualCategory ?? autoCategory) : (manualCategory ?? "All");

  function selectCategory(key: string) {
    setManualCategory(key);
  }

  const filtered = useMemo(() => {
    const types = CATEGORY_FILTERS[category];
    if (!types || types.length === 0) return events;
    return events.filter((event) => types.includes(event.event_type));
  }, [events, category]);

  const openWatches = useMemo(
    () => positionWatches?.filter((watch) => watch.status === "OPEN" || watch.status === "TRIGGERED_SELLING"),
    [positionWatches]
  );
  const closedWatches = useMemo(
    () => positionWatches?.filter((watch) => watch.status !== "OPEN" && watch.status !== "TRIGGERED_SELLING") ?? [],
    [positionWatches]
  );

  const chart = useMemo(() => {
    const mode = CHART_MODE[category] ?? CHART_MODE.All;
    if (mode.kind === "transactions") {
      return { data: buildTransactionAmountSeries(transactions), ...mode, successLabel: "Exitosos", failedLabel: "Fallidos", unit: "USD₮", showFailed: true };
    }
    if (mode.kind === "watches-pnl") {
      return { data: buildWatchPnlSeries(closedWatches), ...mode, successLabel: "Ganado", failedLabel: "Perdido", unit: "USDT", showFailed: true };
    }
    if (mode.kind === "events") {
      return { data: buildEventCountSeries(events, mode.success, mode.failed), ...mode, unit: "", showFailed: true };
    }
    return {
      data: buildTotalSeries(events, CATEGORY_FILTERS[category] ?? []),
      ...mode,
      successLabel: mode.label,
      failedLabel: "",
      unit: "",
      showFailed: false,
    };
  }, [category, events, transactions, closedWatches]);

  return (
    <div className={compact ? "flex h-full min-h-0 flex-col gap-3" : "flex flex-col gap-4"}>
      <div className={cn("flex shrink-0 gap-1", compact ? "overflow-x-auto" : "flex-wrap")}>
        {Object.keys(CATEGORY_FILTERS).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => selectCategory(key)}
            className={cn(
              "shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors",
              category === key
                ? "border-primary/30 bg-primary/15 text-primary"
                : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
            )}
          >
            {compact && manualCategory === null && category === key && (
              <span className="mr-1 inline-block size-1.5 animate-pulse rounded-full bg-primary align-middle" />
            )}
            {key}
          </button>
        ))}
        {compact && manualCategory !== null && (
          <button
            type="button"
            onClick={() => setManualCategory(null)}
            title="Volver a seguir la actividad más reciente automáticamente"
            className="shrink-0 rounded-full border border-dashed border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted"
          >
            ↺ Auto
          </button>
        )}
      </div>

      <div className="shrink-0 rounded-lg border bg-muted/20 p-2">
        <ScrollArea
          className={
            compact
              ? category === "Binance" && openWatches
                ? "h-52"
                : "h-24"
              : "h-[60vh]"
          }
        >
          <div className="flex flex-col gap-3 pr-3">
            {category === "Binance" && openWatches ? (
              openWatches.length === 0 ? (
                <p className="text-sm text-muted-foreground">No open watches right now.</p>
              ) : (
                openWatches.map((watch) => <PositionWatchCard key={watch.id} watch={watch} currentPrice={null} />)
              )
            ) : (
              <>
                {filtered.length === 0 && <p className="text-sm text-muted-foreground">No events yet.</p>}
                {filtered.map((event) => (
                  <EventRow key={event.id} event={event} />
                ))}
              </>
            )}
          </div>
        </ScrollArea>

        {compact && viewAllHref && (
          <Link href={viewAllHref} className="mt-2 block text-xs text-primary underline">
            View full activity feed
          </Link>
        )}
      </div>

      {showChart && (
        <div className="flex min-h-0 flex-1 flex-col rounded-lg border bg-muted/20 p-3">
          <p className="mb-2 shrink-0 text-sm font-medium">{chart.title} (últimos {CHART_DAYS} días)</p>
          <div className="min-h-0 flex-1">
            <PnlChart
              data={chart.data}
              successLabel={chart.successLabel}
              failedLabel={chart.failedLabel}
              unit={chart.unit}
              showFailed={chart.showFailed}
              emptyMessage="Todavía no hay actividad registrada"
            />
          </div>
        </div>
      )}
    </div>
  );
}
