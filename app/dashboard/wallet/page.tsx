import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAgentByOwner } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { getTransactionHistory, getUsdtBalance, getWalletConnection } from "@/lib/wallet";
import { CopyableAddress } from "@/components/dashboard/copyable-address";

export const dynamic = "force-dynamic";

const TX_STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  PENDING: "outline",
  SUCCESS: "secondary",
  FAILED: "destructive",
};

export default async function WalletPage() {
  const walletAddress = await getSessionAddress();
  if (!walletAddress) return null;
  const agent = await getAgentByOwner(walletAddress);
  if (!agent) return null;

  const [connection, balance, transactions] = await Promise.all([
    getWalletConnection(agent.id).catch(() => null),
    getUsdtBalance(agent.id).catch(() => null),
    getTransactionHistory(agent.id).catch(() => []),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Balance</CardDescription>
            <CardTitle className="text-3xl">
              {balance ? balance.balance : "—"} <span className="text-base font-normal">USD₮</span>
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Network</CardDescription>
            <CardTitle className="text-lg">{connection?.network ?? "Unavailable"}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Address</CardDescription>
            <CardTitle className="text-sm font-mono font-normal">
              {connection ? <CopyableAddress address={connection.address} /> : "Unavailable"}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Transaction history</CardTitle>
        </CardHeader>
        <CardContent>
          {transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No transactions yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Recipient</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="text-xs">{tx.type}</TableCell>
                    <TableCell>{tx.amount} USD₮</TableCell>
                    <TableCell className="font-mono text-xs">
                      {tx.recipient ? `${tx.recipient.slice(0, 10)}…` : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={TX_STATUS_VARIANT[tx.status] ?? "outline"}>{tx.status}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(tx.timestamp).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
