import { NextRequest } from "next/server";
import { PaymentPolicyError, sendUsdtPayment } from "@/lib/wallet";
import { enforceRateLimit, isUuid, noStoreJson, readJsonObject, requireInternalApiKey, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";

/** POST /api/wallet/transfer — execute and confirm a testnet USD₮ payment through WDK. */
export async function POST(request: NextRequest) {
  const securityError = requireInternalApiKey(request) ?? requireSameOrigin(request) ?? enforceRateLimit(request, "wallet-transfer", 5);
  if (securityError) return securityError;
  try {
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      return noStoreJson({ error: "Content-Type must be application/json." }, { status: 415 });
    }
    const value = await readJsonObject(request);
    if (typeof value.agentId !== "string" || typeof value.recipient !== "string" || typeof value.amount !== "string") {
      return noStoreJson({ error: "agentId, recipient, and amount are required strings." }, { status: 400 });
    }
    if (!isUuid(value.agentId) || (value.taskId !== undefined && (typeof value.taskId !== "string" || !isUuid(value.taskId)))) {
      return noStoreJson({ error: "Invalid resource identifier." }, { status: 400 });
    }
    if (
      Object.keys(value).some(
        (key) => !["agentId", "recipient", "amount", "taskId", "type", "domain", "reason"].includes(key)
      )
    ) {
      return noStoreJson({ error: "Unexpected request property." }, { status: 400 });
    }
    if (value.domain !== undefined && typeof value.domain !== "string") {
      return noStoreJson({ error: "domain must be a string." }, { status: 400 });
    }
    if (value.reason !== undefined && typeof value.reason !== "string") {
      return noStoreJson({ error: "reason must be a string." }, { status: 400 });
    }

    const result = await sendUsdtPayment({
      agentId: value.agentId,
      recipient: value.recipient,
      amount: value.amount,
      taskId: value.taskId as string | undefined,
      type: value.type === "x402_payment" ? "x402_payment" : "direct_transfer",
      domain: value.domain as string | undefined,
      reason: value.reason as string | undefined,
    });

    if (result.status === "AWAITING_APPROVAL") {
      return noStoreJson(
        {
          transactionId: result.transactionId,
          approvalId: result.approvalId,
          status: "AWAITING_APPROVAL",
          reason: result.reason,
        },
        { status: 202 }
      );
    }
    return noStoreJson(result, { status: 201 });
  } catch (error) {
    if (error instanceof PaymentPolicyError) {
      return noStoreJson({ error: error.message, code: "POLICY_REJECTED" }, { status: 400 });
    }
    return noStoreJson(
      { error: "Unable to send payment." },
      { status: 400 }
    );
  }
}
