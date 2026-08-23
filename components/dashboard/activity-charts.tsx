"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CATEGORY_FILTERS } from "@/components/dashboard/activity-feed";
import type { AgentEvent } from "@/lib/types";

const CATEGORIES = Object.keys(CATEGORY_FILTERS).filter((category) => category !== "All");

const CATEGORY_COLORS: Record<string, string> = {
  Tasks: "var(--primary)",
  "x402 / API": "#3b82f6",
  Payments: "#10b981",
  Approvals: "#f59e0b",
};

function buildDailyCategoryCounts(events: AgentEvent[], days = 14) {
  const buckets = new Map<string, Record<string, number>>();
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(now);
    day.setUTCDate(day.getUTCDate() - i);
    buckets.set(day.toISOString().slice(0, 10), Object.fromEntries(CATEGORIES.map((c) => [c, 0])));
  }
  for (const event of events) {
    const bucket = buckets.get(event.timestamp.slice(0, 10));
    if (!bucket) continue;
    const category = CATEGORIES.find((c) => CATEGORY_FILTERS[c].includes(event.event_type));
    if (!category) continue;
    bucket[category] += 1;
  }
  return Array.from(buckets.entries()).map(([date, counts]) => ({ date: date.slice(5), ...counts }));
}

function buildOutcomeBreakdown(events: AgentEvent[]) {
  const confirmed = events.filter((event) => event.event_type === "payment_confirmed").length;
  const failed = events.filter((event) => event.event_type === "payment_failed").length;
  return [
    { name: "Confirmados", value: confirmed, color: "#10b981" },
    { name: "Fallidos", value: failed, color: "var(--destructive)" },
  ].filter((entry) => entry.value > 0);
}

export function ActivityCharts({ events }: { events: AgentEvent[] }) {
  const daily = buildDailyCategoryCounts(events);
  const outcomes = buildOutcomeBreakdown(events);
  const hasOutcomes = outcomes.length > 0;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="h-64 lg:col-span-2">
        <p className="mb-2 text-sm font-medium">Eventos por día (últimos 14 días)</p>
        <ResponsiveContainer width="100%" height="90%">
          <BarChart data={daily} barCategoryGap="24%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} opacity={0.6} />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
              interval="preserveStartEnd"
            />
            <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={28} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.35 }}
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 10,
                fontSize: 12,
                color: "var(--popover-foreground)",
              }}
            />
            <Legend verticalAlign="top" height={28} iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: "var(--muted-foreground)" }} />
            {CATEGORIES.map((category) => (
              <Bar
                key={category}
                dataKey={category}
                name={category}
                stackId="events"
                fill={CATEGORY_COLORS[category]}
                radius={[2, 2, 0, 0]}
                animationDuration={700}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="h-64">
        <p className="mb-2 text-sm font-medium">Pagos: resultado</p>
        {hasOutcomes ? (
          <ResponsiveContainer width="100%" height="90%">
            <PieChart>
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  fontSize: 12,
                  color: "var(--popover-foreground)",
                }}
              />
              <Legend verticalAlign="bottom" height={24} iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: "var(--muted-foreground)" }} />
              <Pie
                data={outcomes}
                dataKey="value"
                nameKey="name"
                innerRadius="55%"
                outerRadius="80%"
                paddingAngle={3}
                animationDuration={700}
              >
                {outcomes.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} stroke="var(--card)" strokeWidth={2} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-[90%] items-center justify-center text-center text-sm text-muted-foreground">
            Todavía no hay pagos registrados
          </div>
        )}
      </div>
    </div>
  );
}
