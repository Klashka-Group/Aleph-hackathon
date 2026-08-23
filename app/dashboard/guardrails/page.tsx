import { ShieldCheck, Coins, Wallet } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAgentByOwner } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { getDailySpending, loadGuardrails } from "@/lib/guardrails";
import { GuardrailsForm } from "@/components/dashboard/guardrails-form";

export const dynamic = "force-dynamic";

export default async function GuardrailsPage() {
  const walletAddress = await getSessionAddress();
  if (!walletAddress) return null;
  const agent = await getAgentByOwner(walletAddress);
  if (!agent) return null;

  const [guardrails, spending] = await Promise.all([
    loadGuardrails(agent.id),
    getDailySpending(agent.id).catch(() => null),
  ]);

  if (!guardrails) {
    return <p className="text-sm text-muted-foreground">No guardrails found for this agent.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <Alert className="border-primary/30 bg-primary/10">
        <ShieldCheck className="size-4 text-primary" />
        <AlertTitle>Every payment requires human approval</AlertTitle>
        <AlertDescription>
          The agent can never move funds on its own judgment — every payment, regardless of amount,
          pauses in the Approvals tab until a human approves or rejects it. This is not configurable.
        </AlertDescription>
      </Alert>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card size="sm">
          <CardHeader className="flex flex-row items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Coins className="size-4" />
            </span>
            <div>
              <CardDescription>Daily limit</CardDescription>
              <CardTitle className="text-lg">{guardrails.dailyLimit} USD₮</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {spending ? `${spending.spentDisplay} spent today` : "Spending unavailable"}
          </CardContent>
        </Card>
        <Card size="sm">
          <CardHeader className="flex flex-row items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Wallet className="size-4" />
            </span>
            <div>
              <CardDescription>Remaining today</CardDescription>
              <CardTitle className="text-lg">{spending ? spending.remainingDisplay : "—"} USD₮</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {spending ? `Limit: ${spending.dailyLimitDisplay} USD₮` : "Unavailable"}
          </CardContent>
        </Card>
      </div>

      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-base">Edit guardrails</CardTitle>
          <CardDescription>
            Changes apply immediately to every future policy check — including tasks the agent is
            about to run.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GuardrailsForm agentId={agent.id} guardrails={guardrails} />
        </CardContent>
      </Card>
    </div>
  );
}
