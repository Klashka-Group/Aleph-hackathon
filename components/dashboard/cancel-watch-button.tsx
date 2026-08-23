"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { cancelPositionWatchAction, type ActionResult } from "@/lib/dashboard-actions";

const INITIAL_STATE: ActionResult = { ok: true };

export function CancelWatchButton({ watchId }: { watchId: string }) {
  const [state, formAction, pending] = useActionState(cancelPositionWatchAction, INITIAL_STATE);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="watchId" value={watchId} />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Cancelling…" : "Cancel"}
      </Button>
      {state.error && <span className="text-xs text-destructive">{state.error}</span>}
    </form>
  );
}
