import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPrimaryAgent } from "@/lib/dashboard-data";
import { getDailySpending, loadGuardrails } from "@/lib/guardrails";
import { GuardrailsForm } from "@/components/dashboard/guardrails-form";

export const dynamic = "force-dynamic";

export default async function GuardrailsPage() {
  const agent = await getPrimaryAgent();
  if (!agent) return null;

  const [guardrails, spending] = await Promise.all([
    loadGuardrails(agent.id),
    getDailySpending(agent.id).catch(() => null),
  ]);

  if (!guardrails) {
    return <p className="text-sm text-muted-foreground">No guardrails found for this agent.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Daily limit</CardDescription>
            <CardTitle className="text-2xl">{guardrails.dailyLimit} USD₮</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Spent today</CardDescription>
            <CardTitle className="text-2xl">{spending ? spending.spentDisplay : "—"} USD₮</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Remaining today</CardDescription>
            <CardTitle className="text-2xl">{spending ? spending.remainingDisplay : "—"} USD₮</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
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
