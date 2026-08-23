import Link from "next/link";
import { AlertTriangle, Coins, Target, Wallet } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { getAgentByOwner, getRecentEvents, getTasks } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { getUsdtBalance } from "@/lib/wallet";
import { getDailySpending } from "@/lib/guardrails";
import { listApprovals } from "@/lib/approvals";
import { EventRow } from "@/components/dashboard/event-row";
import { AgentChat } from "@/components/dashboard/agent-chat";
import { PnlChart, type DailyPnl } from "@/components/dashboard/pnl-chart";
import { getTransactionHistory } from "@/lib/wallet";
import { getAutonomousFrames } from "@/lib/frames";

export const dynamic = "force-dynamic";

function buildDailyPnl(transactions: Awaited<ReturnType<typeof getTransactionHistory>>, days = 14): DailyPnl[] {
  const buckets = new Map<string, { success: number; failed: number }>();
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(now);
    day.setUTCDate(day.getUTCDate() - i);
    buckets.set(day.toISOString().slice(0, 10), { success: 0, failed: 0 });
  }
  for (const tx of transactions) {
    const bucket = buckets.get(tx.timestamp.slice(0, 10));
    if (!bucket) continue;
    const amount = Number(tx.amount) || 0;
    if (tx.status === "SUCCESS") bucket.success += amount;
    else if (tx.status === "FAILED") bucket.failed += amount;
  }
  return Array.from(buckets.entries()).map(([date, value]) => ({
    date: date.slice(5),
    success: Number(value.success.toFixed(4)),
    failed: Number(value.failed.toFixed(4)),
  }));
}

export default async function OverviewPage() {
  const walletAddress = await getSessionAddress();
  if (!walletAddress) return null; // layout already redirects to /login
  const agent = await getAgentByOwner(walletAddress);
  if (!agent) return null; // layout already handles the no-agent empty state

  const [balance, spending, pendingApprovals, tasks, events, transactions] = await Promise.all([
    getUsdtBalance(agent.id).catch(() => null),
    getDailySpending(agent.id).catch(() => null),
    listApprovals({ agentId: agent.id, status: "PENDING" }).catch(() => []),
    getTasks(agent.id, 10),
    getRecentEvents(agent.id, 50),
    getTransactionHistory(agent.id).catch(() => []),
  ]);

  const dailyPnl = buildDailyPnl(transactions);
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
              <CardTitle className="text-lg">
                {balance ? `${balance.balance} USD₮` : "Unavailable"}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {balance ? balance.network : "Could not reach WDK/RPC"}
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
          <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="flex h-40 shrink-0 flex-col gap-2 overflow-y-auto">
              {events.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
              {events.map((event) => (
                <EventRow key={event.id} event={event} />
              ))}
              <Link href="/dashboard/activity" className="mt-1 text-xs text-primary underline">
                View full activity feed
              </Link>
            </div>

            <div className="flex min-h-0 flex-1 flex-col border-t pt-3">
              <p className="mb-2 shrink-0 text-sm font-medium">Pagos exitosos vs. fallidos (últimos 14 días)</p>
              <div className="min-h-0 flex-1">
                <PnlChart data={dailyPnl} />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
