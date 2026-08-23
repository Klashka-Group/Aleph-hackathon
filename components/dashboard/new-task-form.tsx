"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { startTaskAction, type ActionResult } from "@/lib/dashboard-actions";

const INITIAL_STATE: ActionResult = { ok: true };

export function NewTaskForm({ agentId }: { agentId: string }) {
  const [state, formAction, pending] = useActionState(startTaskAction, INITIAL_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="agentId" value={agentId} />
      <Textarea
        name="title"
        placeholder='e.g. "Send 0.02 USD₮ to 0x..." or "Research ETH market activity. Your task budget is $0.50."'
        required
        maxLength={500}
        disabled={pending}
        rows={3}
      />
      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Running… this can take up to a minute" : "Run task"}
      </Button>
    </form>
  );
}
