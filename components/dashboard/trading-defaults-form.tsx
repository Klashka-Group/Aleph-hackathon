"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { updateTradingDefaultsAction, type ActionResult } from "@/lib/dashboard-actions";

const INITIAL_STATE: ActionResult = { ok: true };

export function TradingDefaultsForm({
  defaultStopLossPct,
  defaultTakeProfitPct,
}: {
  defaultStopLossPct: string | null;
  defaultTakeProfitPct: string | null;
}) {
  const [state, formAction, pending] = useActionState(updateTradingDefaultsAction, INITIAL_STATE);
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending && state.ok) {
      toast.success("Trading defaults saved.");
    }
    wasPending.current = pending;
  }, [pending, state]);

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <Label htmlFor="defaultStopLossPct" className="text-xs text-muted-foreground">
          Auto stop-loss %
        </Label>
        <Input
          id="defaultStopLossPct"
          name="defaultStopLossPct"
          type="number"
          min="0"
          max="100"
          step="0.01"
          placeholder="none"
          defaultValue={defaultStopLossPct ?? ""}
          className="w-28"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="defaultTakeProfitPct" className="text-xs text-muted-foreground">
          Auto take-profit %
        </Label>
        <Input
          id="defaultTakeProfitPct"
          name="defaultTakeProfitPct"
          type="number"
          min="0"
          max="100"
          step="0.01"
          placeholder="none"
          defaultValue={defaultTakeProfitPct ?? ""}
          className="w-28"
        />
      </div>
      <Button type="submit" disabled={pending} size="sm" variant="secondary">
        {pending ? "Saving…" : "Save"}
      </Button>

      {state.error && (
        <Alert variant="destructive" className="w-full">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}
