import { NextRequest } from "next/server";
import { handleApprovalDecisionRequest } from "@/lib/approval-api";

export const runtime = "nodejs";
export const maxDuration = 300;

/** POST /api/approvals/[id] — submit APPROVED/REJECTED and resume the paused agent task. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleApprovalDecisionRequest(request, id);
}
