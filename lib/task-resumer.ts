import { runAgentTask, type AgentLoopOutcome } from "@/lib/agent";
import { claimApprovalCheckpoint, finishApprovalCheckpoint } from "@/lib/task-checkpoints";
import { getSupabaseClient } from "@/lib/supabase-client";

export interface ResumeApprovalResult {
  resumed: boolean;
  outcome?: AgentLoopOutcome;
}

export interface TaskResumerDependencies {
  claimApprovalCheckpoint: typeof claimApprovalCheckpoint;
  finishApprovalCheckpoint: typeof finishApprovalCheckpoint;
  runAgentTask: typeof runAgentTask;
  markRunning: (taskId: string, agentId: string) => Promise<void>;
}

const defaultDependencies: TaskResumerDependencies = {
  claimApprovalCheckpoint,
  finishApprovalCheckpoint,
  runAgentTask,
  async markRunning(taskId, agentId) {
    const supabase = getSupabaseClient();
    const [{ error: taskError }, { error: agentError }] = await Promise.all([
      supabase.from("tasks").update({ status: "RUNNING" }).eq("id", taskId),
      supabase.from("agents").update({ status: "RUNNING" }).eq("id", agentId),
    ]);
    if (taskError || agentError) {
      throw new Error(`Could not resume approved task: ${taskError?.message ?? agentError?.message}`);
    }
  },
};

/**
 * Claims and resumes an approval-paused task exactly once. The claim is an
 * atomic PENDING → RESUMING update, so duplicate browser clicks cannot start
 * two model loops or replay the same approved payment.
 */
export async function resumeApprovalTask(input: {
  approvalId: string;
  decision: "APPROVED" | "REJECTED" | "FAILED";
  payment?: { hash: string; confirmedAt: string };
}, dependencies: TaskResumerDependencies = defaultDependencies): Promise<ResumeApprovalResult> {
  const checkpoint = await dependencies.claimApprovalCheckpoint(input.approvalId);
  if (!checkpoint) return { resumed: false };

  try {
    await dependencies.markRunning(checkpoint.taskId, checkpoint.agentId);
  } catch (error) {
    await dependencies.finishApprovalCheckpoint(checkpoint.taskId, "FAILED").catch(() => undefined);
    throw error;
  }

  const continuation =
    input.decision === "APPROVED"
      ? `Human approval was granted and the payment was confirmed on-chain (transaction ${input.payment?.hash ?? "recorded"}). Continue the task without attempting this payment again.`
      : input.decision === "REJECTED"
        ? "Human approval was rejected. Do not execute the payment; continue the task using a safe alternative or report that the payment was denied."
        : "Human approval was granted, but payment execution failed. Do not retry it automatically; continue safely or report the execution failure.";

  if (input.payment) {
    for (const requirement of Object.values(checkpoint.executionContext.pendingX402)) {
      requirement.paymentTxHash = input.payment.hash;
    }
  }

  try {
    const outcome = await dependencies.runAgentTask(
      checkpoint.taskId,
      checkpoint.allowedOrigin ?? undefined,
      undefined,
      checkpoint.messages,
      undefined,
      continuation,
      checkpoint.executionContext
    );
    if (outcome.outcome !== "AWAITING_APPROVAL") {
      await dependencies.finishApprovalCheckpoint(
        checkpoint.taskId,
        outcome.outcome === "COMPLETED" ? "COMPLETED" : "FAILED"
      );
    }
    return { resumed: true, outcome };
  } catch (error) {
    await dependencies.finishApprovalCheckpoint(checkpoint.taskId, "FAILED").catch(() => undefined);
    throw error;
  }
}
