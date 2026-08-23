import { NextRequest } from "next/server";
import { z } from "zod";
import { ApprovalAlreadyDecidedError, ApprovalNotFoundError } from "@/lib/approvals";
import { decideApprovalAndResume } from "@/lib/approval-workflow";
import {
  enforceRateLimit,
  isUuid,
  noStoreJson,
  readJsonObject,
  requireInternalApiKey,
  requireSameOrigin,
} from "@/lib/security";

const baseBodySchema = z.object({
  approvedBy: z.string().trim().min(1).max(256),
  memo: z.string().trim().max(1000).optional(),
}).strict();

const decisionBodySchema = baseBodySchema.extend({
  decision: z
    .enum(["APPROVED", "REJECTED", "approve", "reject"])
    .transform((decision) => (decision === "APPROVED" || decision === "approve" ? "APPROVED" as const : "REJECTED" as const)),
});

export async function handleApprovalDecisionRequest(
  request: NextRequest,
  approvalId: string,
  forcedDecision?: "APPROVED" | "REJECTED"
) {
  const securityError =
    requireInternalApiKey(request) ?? requireSameOrigin(request) ?? enforceRateLimit(request, "approvals-decide", 10);
  if (securityError) return securityError;
  if (!isUuid(approvalId)) return noStoreJson({ error: "Invalid approval id." }, { status: 400 });

  try {
    const rawBody = await readJsonObject(request);
    const body = forcedDecision ? baseBodySchema.parse(rawBody) : decisionBodySchema.parse(rawBody);
    const decision = forcedDecision ?? (body as z.infer<typeof decisionBodySchema>).decision;
    const result = await decideApprovalAndResume({
      approvalId,
      decision,
      approvedBy: body.approvedBy,
      memo: body.memo,
      allowedOrigin: request.nextUrl.origin,
    });
    return noStoreJson(result, { status: 200 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return noStoreJson({ error: "Invalid approval request.", issues: error.issues }, { status: 400 });
    }
    if (error instanceof ApprovalNotFoundError) {
      return noStoreJson({ error: error.message }, { status: 404 });
    }
    if (error instanceof ApprovalAlreadyDecidedError) {
      return noStoreJson({ error: error.message }, { status: 409 });
    }
    return noStoreJson({ error: "Unable to decide approval." }, { status: 500 });
  }
}
