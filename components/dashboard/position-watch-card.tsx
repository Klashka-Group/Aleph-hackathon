import { TrendingDown, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { PositionWatch } from "@/lib/binance/position-watches";
import { CancelWatchButton } from "@/components/dashboard/cancel-watch-button";

const STATUS_LABEL: Record<string, string> = {
  OPEN: "Watching",
  TRIGGERED_SELLING: "Selling…",
};

function formatPrice(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const decimals = value >= 100 ? 2 : value >= 1 ? 4 : 8;
  return value.toFixed(decimals).replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * A horizontal range bar from the stop-loss price (left) through entry
 * (center, 50%) to the take-profit price (right), with the live current
 * price marked along it. When only one side is configured, the other side
 * mirrors its distance from entry purely for a symmetric visual — it's
 * rendered muted since no real threshold exists there.
 */
function RangeBar({
  entry,
  current,
  stopLossPrice,
  takeProfitPrice,
}: {
  entry: number;
  current: number;
  stopLossPrice: number | null;
  takeProfitPrice: number | null;
}) {
  const left = stopLossPrice ?? (takeProfitPrice !== null ? entry - (takeProfitPrice - entry) : entry * 0.95);
  const right = takeProfitPrice ?? (stopLossPrice !== null ? entry + (entry - stopLossPrice) : entry * 1.05);
  const span = right - left || 1;
  const currentPercent = Math.min(100, Math.max(0, ((current - left) / span) * 100));
  const isUp = current >= entry;

  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={cn("absolute inset-y-0 left-0", stopLossPrice !== null ? "bg-destructive/30" : "bg-muted")}
          style={{ width: "50%" }}
        />
        <div
          className={cn("absolute inset-y-0 right-0", takeProfitPrice !== null ? "bg-emerald-500/30" : "bg-muted")}
          style={{ width: "50%" }}
        />
        <div className="absolute inset-y-0 left-1/2 w-px bg-border" />
        <div
          className={cn(
            "absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background",
            isUp ? "bg-emerald-500" : "bg-destructive"
          )}
          style={{ left: `${currentPercent}%` }}
        />
      </div>
      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>{stopLossPrice !== null ? formatPrice(stopLossPrice) : "no stop-loss"}</span>
        <span>entry {formatPrice(entry)}</span>
        <span>{takeProfitPrice !== null ? formatPrice(takeProfitPrice) : "no take-profit"}</span>
      </div>
    </div>
  );
}

export function PositionWatchCard({
  watch,
  currentPrice,
}: {
  watch: PositionWatch;
  currentPrice: string | null;
}) {
  const entry = Number(watch.entryPrice);
  const current = currentPrice !== null ? Number(currentPrice) : entry;
  const stopLossPrice = watch.stopLossPct !== null ? entry * (1 - Number(watch.stopLossPct) / 100) : null;
  const takeProfitPrice = watch.takeProfitPct !== null ? entry * (1 + Number(watch.takeProfitPct) / 100) : null;
  const deltaPercent = currentPrice !== null && entry > 0 ? ((current - entry) / entry) * 100 : null;
  const isUp = (deltaPercent ?? 0) >= 0;

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold">{watch.symbol}</span>
            <Badge variant={watch.status === "OPEN" ? "default" : "outline"}>
              {STATUS_LABEL[watch.status] ?? watch.status}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {watch.quantity} {watch.symbol.replace("USDT", "")} · entry {formatPrice(entry)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="text-right">
            <p className="text-sm font-medium">{currentPrice !== null ? formatPrice(current) : "—"}</p>
            {deltaPercent !== null && (
              <p className={cn("flex items-center gap-0.5 text-xs font-medium", isUp ? "text-emerald-600" : "text-destructive")}>
                {isUp ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
                {deltaPercent >= 0 ? "+" : ""}
                {deltaPercent.toFixed(2)}%
              </p>
            )}
          </div>
          {watch.status === "OPEN" && <CancelWatchButton watchId={watch.id} />}
        </div>
      </div>

      <RangeBar entry={entry} current={current} stopLossPrice={stopLossPrice} takeProfitPrice={takeProfitPrice} />
    </div>
  );
}
