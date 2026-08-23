import { NextRequest, NextResponse } from "next/server";
import { logAttempt, resetDemoState } from "@/lib/x402/store";
import { enforceRateLimit, requireInternalApiKey, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";

/**
 * Convenience reset endpoint retained for the documented hackathon flow.
 * Trusted-caller only — an unauthenticated caller on a deployed URL could
 * otherwise wipe demo state mid-recording.
 */
export async function POST(request: NextRequest) {
  const securityError =
    requireInternalApiKey(request) ??
    requireSameOrigin(request) ??
    enforceRateLimit(request, "paid-data-reset", 20);
  if (securityError) return securityError;
  const scenarioId = request.nextUrl.searchParams.get("scenario_id") ?? undefined;
  await resetDemoState(scenarioId);
  await logAttempt({
    eventType: "x402_demo_reset",
    outcome: "RESET",
    details: { scenarioId },
  });
  return NextResponse.json({ ok: true, scenarioId: scenarioId ?? "all" });
}
