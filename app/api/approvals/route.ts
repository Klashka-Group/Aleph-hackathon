import { NextRequest } from "next/server";
import { listApprovals } from "@/lib/approvals";
import { enforceRateLimit, isUuid, noStoreJson, requireInternalApiKey } from "@/lib/security";

export const runtime = "nodejs";

const VALID_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED"]);

/** GET /api/approvals?agentId=<uuid>&status=PENDING|APPROVED|REJECTED (default PENDING). */
export async function GET(request: NextRequest) {
  const securityError = requireInternalApiKey(request) ?? enforceRateLimit(request, "approvals-list", 30);
  if (securityError) return securityError;
  const agentId = request.nextUrl.searchParams.get("agentId") ?? undefined;
  if (agentId && !isUuid(agentId)) return noStoreJson({ error: "Invalid agentId." }, { status: 400 });
  const statusParam = request.nextUrl.searchParams.get("status") ?? "PENDING";
  if (!VALID_STATUSES.has(statusParam)) {
    return noStoreJson({ error: "status must be PENDING, APPROVED, or REJECTED." }, { status: 400 });
  }
  try {
    const approvals = await listApprovals({
      agentId,
      status: statusParam as "PENDING" | "APPROVED" | "REJECTED",
    });
    return noStoreJson({ approvals });
  } catch {
    return noStoreJson({ error: "Unable to list approvals." }, { status: 500 });
  }
}
