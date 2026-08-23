"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface DailyPnl {
  date: string;
  success: number;
  failed: number;
}

const SUCCESS_COLOR = "#10b981";
const FAILED_COLOR = "var(--destructive)";

export function PnlChart({
  data,
  successLabel = "Exitosos",
  failedLabel = "Fallidos",
  unit = "USD₮",
  emptyMessage = "Todavía no hay pagos registrados",
  showFailed = true,
}: {
  data: DailyPnl[];
  successLabel?: string;
  failedLabel?: string;
  /** Appended to the tooltip value, e.g. "USD₮" — pass "" for plain counts. */
  unit?: string;
  emptyMessage?: string;
  /** Hide the second series/legend entry for categories with no natural success/failure split. */
  showFailed?: boolean;
}) {
  const hasActivity = data.some((day) => day.success > 0 || day.failed > 0);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} barCategoryGap="28%" barGap={3} margin={{ top: 6, right: 4, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="pnl-success" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SUCCESS_COLOR} stopOpacity={0.95} />
            <stop offset="100%" stopColor={SUCCESS_COLOR} stopOpacity={0.55} />
          </linearGradient>
          <linearGradient id="pnl-failed" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={FAILED_COLOR} stopOpacity={0.95} />
            <stop offset="100%" stopColor={FAILED_COLOR} stopOpacity={0.55} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} opacity={0.6} />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
          axisLine={false}
          tickLine={false}
          interval="preserveStartEnd"
          minTickGap={16}
        />
        <YAxis
          tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
          axisLine={false}
          tickLine={false}
          width={32}
          allowDecimals={false}
        />
        <Tooltip
          cursor={{ fill: "var(--muted)", opacity: 0.35, radius: 4 }}
          contentStyle={{
            background: "var(--popover)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            fontSize: 12,
            color: "var(--popover-foreground)",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
          }}
          labelStyle={{ color: "var(--popover-foreground)", fontWeight: 600, marginBottom: 4 }}
          formatter={(value) => [unit ? `${value} ${unit}` : String(value)]}
        />
        <Legend
          verticalAlign="top"
          height={28}
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 12, color: "var(--muted-foreground)" }}
        />
        {!hasActivity && (
          <text x="50%" y="50%" textAnchor="middle" fill="var(--muted-foreground)" fontSize={12}>
            {emptyMessage}
          </text>
        )}
        <Bar dataKey="success" name={successLabel} fill="url(#pnl-success)" radius={[4, 4, 0, 0]} maxBarSize={22} />
        {showFailed && (
          <Bar dataKey="failed" name={failedLabel} fill="url(#pnl-failed)" radius={[4, 4, 0, 0]} maxBarSize={22} />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}
