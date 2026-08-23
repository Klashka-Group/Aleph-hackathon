import { decideApproval, type DecideApprovalResult } from "@/lib/approvals";
import { runAgentTask, type AgentLoopOutcome } from "@/lib/agent";

export interface DecideApprovalAndResumeInput {
  approvalId: string;
  decision: "APPROVED" | "REJECTED";
  approvedBy: string;
  memo?: string;
  allowedOrigin?: string;
}

export interface ApprovalWorkflowResult extends DecideApprovalResult {
  resumeOutcome: AgentLoopOutcome | null;
}

export interface ApprovalWorkflowDependencies {
  decide?: typeof decideApproval;
  runTask?: typeof runAgentTask;
}

/** Records the immutable human decision, executes it when approved, then resumes the exact paused task. */
export async function decideApprovalAndResume(
  input: DecideApprovalAndResumeInput,
  dependencies: ApprovalWorkflowDependencies = {}
): Promise<ApprovalWorkflowResult> {
  const decide = dependencies.decide ?? decideApproval;
  const runTask = dependencies.runTask ?? runAgentTask;
  const result = await decide({
    approvalId: input.approvalId,
    decision: input.decision,
    approvedBy: input.approvedBy,
    memo: input.memo,
  });

  if (!result.taskId) return { ...result, resumeOutcome: null };

  const resumeOutcome = await runTask(result.taskId, {
    allowedOrigin: input.allowedOrigin,
    resume: {
      approvalId: result.approvalId,
      decision: result.approvalStatus,
      transactionStatus: result.transactionStatus,
      transactionId: result.transactionId,
      hash: result.hash,
      failureReason: result.failureReason,
    },
  });
  return { ...result, resumeOutcome };
}
