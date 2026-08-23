import Link from "next/link";
import { AlertTriangle, CheckCircle2, Coins, Target, Wallet, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { getAgentByOwner, getRecentEvents, getTasks } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { getUsdtBalance } from "@/lib/wallet";
import { getDailySpending } from "@/lib/guardrails";
import { listApprovals } from "@/lib/approvals";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { StatChip } from "@/components/dashboard/stat-chip";
import { AgentChat } from "@/components/dashboard/agent-chat";
import { getTransactionHistory } from "@/lib/wallet";
import { getAutonomousFrames } from "@/lib/frames";
import { listPositionWatches } from "@/lib/binance/position-watches";
import { BinanceTestnetClient } from "@/lib/binance/client";

export const dynamic = "force-dynamic";

function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const fixed = value.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return fixed || "0";
}

export default async function OverviewPage() {
  const walletAddress = await getSessionAddress();
  if (!walletAddress) return null; // layout already redirects to /login
  const agent = await getAgentByOwner(walletAddress);
  if (!agent) return null; // layout already handles the no-agent empty state

  const [balance, spending, pendingApprovals, tasks, events, transactions, positionWatches, binanceBalances] =
    await Promise.all([
      getUsdtBalance(agent.id).catch(() => null),
      getDailySpending(agent.id).catch(() => null),
      listApprovals({ agentId: agent.id, status: "PENDING" }).catch(() => []),
      getTasks(agent.id, 10),
      getRecentEvents(agent.id, 50),
      getTransactionHistory(agent.id).catch(() => []),
      listPositionWatches(agent.id).catch(() => []),
      new BinanceTestnetClient().getBalances().catch(() => []),
    ]);
  const openWatchCount = positionWatches.filter((watch) => watch.status === "OPEN").length;
  const takeProfitWatchCount = positionWatches.filter((watch) => watch.status === "CLOSED_TAKE_PROFIT").length;
  const stopLossWatchCount = positionWatches.filter((watch) => watch.status === "CLOSED_STOP_LOSS").length;

  // Two unrelated systems (Sepolia WDK wallet vs. Binance's own virtual Testnet
  // ledger) added together for a single at-a-glance number — the card's
  // subtext keeps the breakdown visible so this never reads as one real balance.
  const walletUsdt = balance ? Number(balance.balance) : 0;
  const binanceUsdtBalance = binanceBalances.find((entry) => entry.asset === "USDT");
  const binanceUsdt = binanceUsdtBalance ? Number(binanceUsdtBalance.free) + Number(binanceUsdtBalance.locked) : 0;
  const totalUsdt = walletUsdt + binanceUsdt;

  const autonomousFrames = getAutonomousFrames();

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="grid shrink-0 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Card size="sm">
          <CardHeader className="flex flex-row items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Wallet className="size-4" />
            </span>
            <div>
              <CardDescription>USD₮ Balance</CardDescription>
              <CardTitle className="text-lg">{formatAmount(totalUsdt)} USD₮</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {formatAmount(walletUsdt)} wallet + {formatAmount(binanceUsdt)} Binance Testnet
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="flex flex-row items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Coins className="size-4" />
            </span>
            <div>
              <CardDescription>Daily budget</CardDescription>
              <CardTitle className="text-lg">{agent.daily_budget} USD₮</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {spending ? `${spending.spentDisplay} spent today` : "Spending unavailable"}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="flex flex-row items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Target className="size-4" />
            </span>
            <div>
              <CardDescription>Remaining today</CardDescription>
              <CardTitle className="text-lg">
                {spending ? `${spending.remainingDisplay} USD₮` : "—"}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">Every payment requires approval</CardContent>
        </Card>

        <Card size="sm" className={pendingApprovals.length > 0 ? "border-primary/40" : undefined}>
          <CardHeader className="flex flex-row items-center gap-3">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full",
                pendingApprovals.length > 0 ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
              )}
            >
              <AlertTriangle className="size-4" />
            </span>
            <div>
              <CardDescription>Pending approvals</CardDescription>
              <CardTitle className="text-lg">{pendingApprovals.length}</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="text-xs">
            {pendingApprovals.length > 0 ? (
              <Link href="/dashboard/approvals" className="font-medium text-primary underline">
                Review now
              </Link>
            ) : (
              <span className="text-muted-foreground">Nothing waiting</span>
            )}
          </CardContent>
        </Card>
      </div>

      <Link href="/dashboard/settings?tab=trading" className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-muted-foreground">Position watches:</span>
        <StatChip icon={Target} label="open" value={openWatchCount} tone="primary" />
        <StatChip icon={CheckCircle2} label="take-profit" value={takeProfitWatchCount} tone="emerald" />
        <StatChip icon={XCircle} label="stop-loss" value={stopLossWatchCount} tone="destructive" />
      </Link>

      <div className="grid min-h-0 flex-1 items-stretch gap-3 lg:grid-cols-2">
        <Card size="sm" className="flex h-full min-h-0 flex-col overflow-hidden">
          <CardContent className="min-h-0 flex-1 px-0">
            <AgentChat agentId={agent.id} tasks={tasks} agentStatus={agent.status} frames={autonomousFrames} />
          </CardContent>
        </Card>

        <Card size="sm" className="flex h-full min-h-0 flex-col overflow-hidden">
          <CardHeader>
            <CardTitle className="text-base">Actividad en vivo</CardTitle>
          </CardHeader>
          <CardContent className="min-h-0 flex-1">
            <ActivityFeed
              events={events}
              transactions={transactions}
              positionWatches={positionWatches}
              compact
              showChart
              viewAllHref="/dashboard/activity"
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
