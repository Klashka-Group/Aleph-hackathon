import { NextRequest } from "next/server";
import { handleApprovalDecisionRequest } from "@/lib/approval-api";

export const runtime = "nodejs";
export const maxDuration = 300;

/** POST /api/approvals/[id]/approve — approve a pending payment; executes the WDK transfer. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleApprovalDecisionRequest(request, id, "APPROVED");
}
