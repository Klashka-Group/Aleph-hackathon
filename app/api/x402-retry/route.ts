import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { retryX402Payment, X402ServiceError } from "@/lib/x402/service";
import { enforceRateLimit, requireInternalApiKey, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";

const retrySchema = z.object({
  original_request_id: z.uuid(),
  payment_tx_hash: z.string().trim().min(3).max(256),
  original_url: z.url().optional(),
  payment_signature: z.string().max(16_384).optional(),
  wallet_address: z.string().trim().min(3).max(256).optional(),
});

/**
 * Verifies a successful transaction and replays one stored request once.
 * Trusted-caller only — consumes a payment requirement, same auth boundary
 * as /api/wallet/*.
 */
export async function POST(request: NextRequest) {
  const securityError =
    requireInternalApiKey(request) ??
    requireSameOrigin(request) ??
    enforceRateLimit(request, "x402-retry", 15);
  if (securityError) return securityError;
  try {
    const input = retrySchema.parse(await request.json());
    const result = await retryX402Payment({
      originalRequestId: input.original_request_id,
      paymentTxHash: input.payment_tx_hash,
      originalUrl: input.original_url,
      paymentSignature: input.payment_signature,
      walletAddress: input.wallet_address,
    });
    const responseStatus = [204, 205, 304].includes(result.status) ? 200 : result.status;
    return NextResponse.json(result, { status: responseStatus });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid retry request.", code: "INVALID_REQUEST", issues: error.issues },
        { status: 400 }
      );
    }
    if (error instanceof X402ServiceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error), code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
