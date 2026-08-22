import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApprovalAlreadyDecidedError, ApprovalNotFoundError, decideApproval } from "@/lib/approvals";
import { enforceRateLimit, isUuid, noStoreJson, readJsonObject, requireInternalApiKey, requireSameOrigin } from "@/lib/security";

export const runtime = "nodejs";

const bodySchema = z.object({
  approvedBy: z.string().trim().min(1).max(256),
  memo: z.string().trim().max(1000).optional(),
});

/** POST /api/approvals/[id]/approve — approve a pending payment; executes the WDK transfer. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const securityError =
    requireInternalApiKey(request) ?? requireSameOrigin(request) ?? enforceRateLimit(request, "approvals-decide", 10);
  if (securityError) return securityError;
  const { id } = await params;
  if (!isUuid(id)) return noStoreJson({ error: "Invalid approval id." }, { status: 400 });
  try {
    const body = bodySchema.parse(await readJsonObject(request));
    const result = await decideApproval({
      approvalId: id,
      decision: "APPROVED",
      approvedBy: body.approvedBy,
      memo: body.memo,
    });
    return noStoreJson(result, { status: 200 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid approval request.", issues: error.issues }, { status: 400 });
    }
    if (error instanceof ApprovalNotFoundError) {
      return noStoreJson({ error: error.message }, { status: 404 });
    }
    if (error instanceof ApprovalAlreadyDecidedError) {
      return noStoreJson({ error: error.message }, { status: 409 });
    }
    return noStoreJson({ error: "Unable to approve payment." }, { status: 400 });
  }
}
