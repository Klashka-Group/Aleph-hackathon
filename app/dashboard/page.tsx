import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getPrimaryAgent, getRecentEvents, getTasks } from "@/lib/dashboard-data";
import { getUsdtBalance } from "@/lib/wallet";
import { getDailySpending } from "@/lib/guardrails";
import { listApprovals } from "@/lib/approvals";
import { EventRow } from "@/components/dashboard/event-row";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const agent = await getPrimaryAgent();
  if (!agent) return null; // layout already handles the no-agent empty state

  const [balance, spending, pendingApprovals, tasks, events] = await Promise.all([
    getUsdtBalance(agent.id).catch(() => null),
    getDailySpending(agent.id).catch(() => null),
    listApprovals({ agentId: agent.id, status: "PENDING" }).catch(() => []),
    getTasks(agent.id, 1),
    getRecentEvents(agent.id, 5),
  ]);

  const currentTask = tasks[0];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>USD₮ Balance</CardDescription>
            <CardTitle className="text-2xl">
              {balance ? `${balance.balance} USD₮` : "Unavailable"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {balance ? balance.network : "Could not reach WDK/RPC"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Daily budget</CardDescription>
            <CardTitle className="text-2xl">{agent.daily_budget} USD₮</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {spending ? `${spending.spentDisplay} spent today` : "Spending unavailable"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Remaining today</CardDescription>
            <CardTitle className="text-2xl">
              {spending ? `${spending.remainingDisplay} USD₮` : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Approval required at {agent.approval_threshold} USD₮
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending approvals</CardDescription>
            <CardTitle className="text-2xl">{pendingApprovals.length}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs">
            {pendingApprovals.length > 0 ? (
              <Link href="/dashboard/approvals" className="text-primary underline">
                Review now
              </Link>
            ) : (
              <span className="text-muted-foreground">Nothing waiting</span>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Current task</CardTitle>
          </CardHeader>
          <CardContent>
            {currentTask ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm">{currentTask.title}</p>
                <Badge variant="secondary" className="w-fit">
                  {currentTask.status}
                </Badge>
                {currentTask.result && (
                  <p className="text-sm text-muted-foreground">{currentTask.result}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No task has run yet.</p>
            )}
            <Link href="/dashboard/tasks" className={buttonVariants({ size: "sm", className: "mt-4 w-fit" })}>
              Give it a task
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent activity</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {events.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
            {events.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
            <Link href="/dashboard/activity" className="mt-1 text-xs text-primary underline">
              View full activity feed
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
