import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAgentByOwner } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { listApprovals } from "@/lib/approvals";
import { getUsdtBalance } from "@/lib/wallet";
import { ApprovalCard } from "@/components/dashboard/approval-card";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const walletAddress = await getSessionAddress();
  if (!walletAddress) return null;
  const agent = await getAgentByOwner(walletAddress);
  if (!agent) return null;

  const [pending, decided, balance] = await Promise.all([
    listApprovals({ agentId: agent.id, status: "PENDING" }),
    Promise.all([
      listApprovals({ agentId: agent.id, status: "APPROVED" }),
      listApprovals({ agentId: agent.id, status: "REJECTED" }),
    ]).then(([approved, rejected]) =>
      [...approved, ...rejected].sort((a, b) => (a.approvedAt && b.approvedAt ? b.approvedAt.localeCompare(a.approvedAt) : 0))
    ),
    getUsdtBalance(agent.id).catch(() => null),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pending approvals</CardTitle>
          <CardDescription>
            Payments at or above the {agent.approval_threshold} USD₮ threshold pause here until you
            decide. Current wallet balance: {balance ? `${balance.balance} USD₮` : "unavailable"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {pending.length === 0 && (
            <p className="text-sm text-muted-foreground">Nothing waiting on you right now.</p>
          )}
          {pending.map((approval) => (
            <ApprovalCard key={approval.id} approval={approval} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">History</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {decided.length === 0 && <p className="text-sm text-muted-foreground">No decisions yet.</p>}
          {decided.slice(0, 20).map((approval) => (
            <div key={approval.id} className="flex items-center justify-between rounded-md border p-3 text-sm">
              <div>
                <p className="font-medium">
                  {approval.transaction.amount} USD₮ to {approval.transaction.recipient?.slice(0, 10)}…
                </p>
                <p className="text-xs text-muted-foreground">
                  {approval.status} by {approval.approvedBy ?? "—"}
                  {approval.approvedAt ? ` · ${new Date(approval.approvedAt).toLocaleString()}` : ""}
                </p>
              </div>
              <span
                className={
                  approval.status === "APPROVED" ? "text-xs font-medium text-emerald-600" : "text-xs font-medium text-destructive"
                }
              >
                {approval.status}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
