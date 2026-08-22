import { NextResponse } from "next/server";
import { logAttempt, resetDemoState } from "@/lib/x402/store";

export const runtime = "nodejs";

/** Convenience reset endpoint retained for the documented hackathon flow. */
export async function POST(request: Request) {
  const scenarioId = new URL(request.url).searchParams.get("scenario_id") ?? undefined;
  await resetDemoState(scenarioId);
  await logAttempt({
    eventType: "x402_demo_reset",
    outcome: "RESET",
    details: { scenarioId },
  });
  return NextResponse.json({ ok: true, scenarioId: scenarioId ?? "all" });
}
