import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDailySpending, loadGuardrails, updateGuardrails } from "@/lib/guardrails";
import { enforceRateLimit, isUuid, noStoreJson, readJsonObject, requireInternalApiKey, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";

const DECIMAL = /^\d+(?:\.\d+)?$/;

const patchSchema = z.object({
  dailyLimit: z.string().regex(DECIMAL).optional(),
  perTxLimit: z.string().regex(DECIMAL).optional(),
  approvalThreshold: z.string().regex(DECIMAL).optional(),
  blockedDomains: z.array(z.string().trim().min(1).max(253)).max(100).optional(),
  allowedDomains: z.array(z.string().trim().min(1).max(253)).max(100).optional(),
  blockedRecipients: z.array(z.string().trim().min(1).max(256)).max(500).optional(),
  allowedRecipients: z.array(z.string().trim().min(1).max(256)).max(500).optional(),
});

/** GET /api/guardrails?agentId=<uuid> — current guardrails + today's spending. */
export async function GET(request: NextRequest) {
  const securityError = requireInternalApiKey(request) ?? enforceRateLimit(request, "guardrails-get", 30);
  if (securityError) return securityError;
  const agentId = request.nextUrl.searchParams.get("agentId");
  if (!agentId || !isUuid(agentId)) return noStoreJson({ error: "A valid agentId is required." }, { status: 400 });
  try {
    const guardrails = await loadGuardrails(agentId);
    if (!guardrails) return noStoreJson({ error: "No guardrails found for this agent." }, { status: 404 });
    const spending = await getDailySpending(agentId);
    // DailySpending carries bigint fields for internal precise arithmetic
    // (lib/wallet.ts's budget re-check) — JSON.stringify can't serialize
    // bigint, so the wire format only exposes the display strings.
    return noStoreJson({
      guardrails,
      dailySpending: {
        spent: spending.spentDisplay,
        dailyLimit: spending.dailyLimitDisplay,
        remaining: spending.remainingDisplay,
      },
    });
  } catch {
    return noStoreJson({ error: "Unable to read guardrails." }, { status: 500 });
  }
}

/** PATCH /api/guardrails?agentId=<uuid> — partial guardrail update. */
export async function PATCH(request: NextRequest) {
  const securityError =
    requireInternalApiKey(request) ?? requireSameOrigin(request) ?? enforceRateLimit(request, "guardrails-patch", 10);
  if (securityError) return securityError;
  const agentId = request.nextUrl.searchParams.get("agentId");
  if (!agentId || !isUuid(agentId)) return noStoreJson({ error: "A valid agentId is required." }, { status: 400 });
  try {
    const body = await readJsonObject(request);
    const patch = patchSchema.parse(body);
    const guardrails = await updateGuardrails(agentId, patch);
    return noStoreJson({ guardrails });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid guardrails update.", issues: error.issues }, { status: 400 });
    }
    return noStoreJson({ error: "Unable to update guardrails." }, { status: 400 });
  }
}
