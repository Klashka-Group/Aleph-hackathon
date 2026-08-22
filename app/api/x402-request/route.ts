import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { makeX402Request, X402ServiceError } from "@/lib/x402/service";
import { enforceRateLimit, requireInternalApiKey, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";

const requestSchema = z.object({
  url: z.url(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().max(1_000_000).optional(),
  agentId: z.uuid().optional(),
  taskId: z.uuid().optional(),
  scenarioId: z.string().trim().min(1).max(64).optional(),
});

/**
 * Proxies an agent HTTP request and turns an upstream x402 challenge into a
 * structured, persisted payment requirement. It never initiates payment.
 *
 * Trusted-caller only: this is the agent runtime's own HTTP tool, not a
 * public endpoint — same auth boundary as /api/wallet/*.
 */
export async function POST(request: NextRequest) {
  const securityError =
    requireInternalApiKey(request) ??
    requireSameOrigin(request) ??
    enforceRateLimit(request, "x402-request", 30);
  if (securityError) return securityError;
  try {
    const input = requestSchema.parse(await request.json());
    const result = await makeX402Request(input, request.nextUrl.origin);
    const responseStatus = [204, 205, 304].includes(result.status) ? 200 : result.status;
    return NextResponse.json(result, { status: responseStatus });
  } catch (error) {
    return errorResponse(error);
  }
}

function errorResponse(error: unknown) {
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { error: "Invalid x402 request.", code: "INVALID_REQUEST", issues: error.issues },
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
