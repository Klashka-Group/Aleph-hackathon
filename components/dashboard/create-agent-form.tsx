"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createAgentAction, type ActionResult } from "@/lib/dashboard-actions";

const INITIAL_STATE: ActionResult = { ok: true };

export function CreateAgentForm() {
  const [state, formAction, pending] = useActionState(createAgentAction, INITIAL_STATE);

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Create your agent</CardTitle>
        <CardDescription>
          No agent exists yet. Create one to start giving it tasks — you can adjust its
          guardrails afterward.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" defaultValue="AgentPay Demo" required maxLength={100} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="dailyBudget">Daily budget (USD₮)</Label>
            <Input id="dailyBudget" name="dailyBudget" defaultValue="0.50" required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="approvalThreshold">Approval threshold (USD₮)</Label>
            <Input id="approvalThreshold" name="approvalThreshold" defaultValue="0.10" required />
          </div>
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending}>
            {pending ? "Creating…" : "Create agent"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
