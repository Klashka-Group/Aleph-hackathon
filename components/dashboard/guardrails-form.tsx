"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { updateGuardrailsAction, type ActionResult } from "@/lib/dashboard-actions";
import type { Guardrails } from "@/lib/guardrails";

const INITIAL_STATE: ActionResult = { ok: true };

export function GuardrailsForm({ agentId, guardrails }: { agentId: string; guardrails: Guardrails }) {
  const [state, formAction, pending] = useActionState(updateGuardrailsAction, INITIAL_STATE);
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending && state.ok) {
      toast.success("Guardrails saved.");
    }
    wasPending.current = pending;
  }, [pending, state]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="agentId" value={agentId} />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="dailyLimit">Daily limit (USD₮)</Label>
          <Input id="dailyLimit" name="dailyLimit" defaultValue={guardrails.dailyLimit} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="perTxLimit">Per-transaction limit (USD₮)</Label>
          <Input id="perTxLimit" name="perTxLimit" defaultValue={guardrails.perTxLimit} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="approvalThreshold">Approval threshold (USD₮)</Label>
          <Input
            id="approvalThreshold"
            name="approvalThreshold"
            defaultValue={guardrails.approvalThreshold}
            required
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="blockedDomains">Blocked domains</Label>
          <Textarea
            id="blockedDomains"
            name="blockedDomains"
            defaultValue={guardrails.blockedDomains.join(", ")}
            placeholder="evil.com, spam.example.com"
            rows={2}
          />
          <p className="text-xs text-muted-foreground">Comma-separated. Blocks subdomains too.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="allowedDomains">Allowed domains (leave empty = allow any)</Label>
          <Textarea
            id="allowedDomains"
            name="allowedDomains"
            defaultValue={guardrails.allowedDomains.join(", ")}
            placeholder="api.example.com"
            rows={2}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="blockedRecipients">Blocked recipient addresses</Label>
          <Textarea
            id="blockedRecipients"
            name="blockedRecipients"
            defaultValue={guardrails.blockedRecipients.join(", ")}
            placeholder="0x..."
            rows={2}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="allowedRecipients">Allowed recipients (leave empty = allow any)</Label>
          <Textarea
            id="allowedRecipients"
            name="allowedRecipients"
            defaultValue={guardrails.allowedRecipients.join(", ")}
            placeholder="0x..."
            rows={2}
          />
        </div>
      </div>

      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Saving…" : "Save guardrails"}
      </Button>
    </form>
  );
}
