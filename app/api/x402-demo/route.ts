import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { amountsEqual } from "@/lib/x402/parser";
import {
  getRequirement,
  logAttempt,
  registerDemoPayment,
  resetDemoState,
} from "@/lib/x402/store";
import { enforceRateLimit, requireInternalApiKey, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reset"),
    scenarioId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    action: z.literal("confirm_payment"),
    requirementId: z.uuid(),
    amount: z.string().regex(/^\d+(?:\.\d+)?$/).optional(),
    recipient: z.string().trim().min(3).optional(),
    walletAddress: z.string().trim().min(3).optional(),
  }),
]);

export async function GET() {
  return NextResponse.json({
    scenarios: {
      small: { scenario_id: "small", cost: "0.03", expectedPolicy: "APPROVED" },
      large: { scenario_id: "large", cost: "0.80", expectedPolicy: "REJECTED" },
    },
    demoPaymentEnabled: process.env.DEMO_MODE === "true",
  });
}

/**
 * Reset demo state or create an explicit mock proof when DEMO_MODE=true.
 * Trusted-caller only: `confirm_payment` mints a payment proof without a
 * real WDK transfer, so it must never be reachable without the internal key
 * even when DEMO_MODE happens to be left on.
 */
export async function POST(request: NextRequest) {
  const securityError =
    requireInternalApiKey(request) ??
    requireSameOrigin(request) ??
    enforceRateLimit(request, "x402-demo", 20);
  if (securityError) return securityError;
  try {
    const input = actionSchema.parse(await request.json());
    if (input.action === "reset") {
      await resetDemoState(input.scenarioId);
      await logAttempt({
        eventType: "x402_demo_reset",
        outcome: "RESET",
        details: { scenarioId: input.scenarioId },
      });
      return NextResponse.json({ ok: true, scenarioId: input.scenarioId ?? "all" });
    }

    if (process.env.DEMO_MODE !== "true") {
      return NextResponse.json(
        { error: "Mock payment confirmation is disabled. Set DEMO_MODE=true locally." },
        { status: 403 }
      );
    }
    const requirement = await getRequirement(input.requirementId);
    if (!requirement) {
      return NextResponse.json({ error: "Payment requirement was not found." }, { status: 404 });
    }
    if (
      (input.amount && !amountsEqual(input.amount, requirement.amount)) ||
      (input.recipient && input.recipient.toLowerCase() !== requirement.recipient.toLowerCase())
    ) {
      return NextResponse.json(
        { error: "Mock payment details do not match the payment requirement." },
        { status: 400 }
      );
    }

    const txHash = `demo:${randomUUID()}`;
    registerDemoPayment({
      txHash,
      amount: requirement.amount,
      recipient: requirement.recipient,
      agentId: requirement.agentId,
      walletAddress: input.walletAddress,
    });
    await logAttempt({
      requirementId: requirement.id,
      agentId: requirement.agentId,
      taskId: requirement.taskId,
      eventType: "payment_confirmed",
      outcome: "SUCCEEDED",
      details: { txHash, demo: true },
    });
    return NextResponse.json({ txHash, requirementId: requirement.id });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid demo action.", issues: error.issues },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
