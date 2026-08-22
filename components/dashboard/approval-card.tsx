"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { decideApprovalAction, type ActionResult } from "@/lib/dashboard-actions";
import type { PendingApproval } from "@/lib/approvals";

const INITIAL_STATE: ActionResult = { ok: true };

export function ApprovalCard({ approval }: { approval: PendingApproval }) {
  const [state, formAction, pending] = useActionState(decideApprovalAction, INITIAL_STATE);
  const [memo, setMemo] = useState("");

  return (
    <div className="flex flex-col gap-3 rounded-md border p-4">
      <div>
        <p className="font-medium">
          {approval.transaction.amount} USD₮ to{" "}
          <span className="font-mono text-sm">{approval.transaction.recipient}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Type: {approval.transaction.type} · Requested {new Date(approval.createdAt).toLocaleString()}
        </p>
      </div>

      <Input
        placeholder="Optional memo (why you approved/rejected)"
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        disabled={pending}
      />

      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <div className="flex gap-2">
        <form action={formAction}>
          <input type="hidden" name="approvalId" value={approval.id} />
          <input type="hidden" name="decision" value="APPROVED" />
          <input type="hidden" name="memo" value={memo} />
          <Button type="submit" disabled={pending} variant="default">
            {pending ? "Working…" : "Approve"}
          </Button>
        </form>
        <form action={formAction}>
          <input type="hidden" name="approvalId" value={approval.id} />
          <input type="hidden" name="decision" value="REJECTED" />
          <input type="hidden" name="memo" value={memo} />
          <Button type="submit" disabled={pending} variant="destructive">
            {pending ? "Working…" : "Reject"}
          </Button>
        </form>
      </div>
    </div>
  );
}
