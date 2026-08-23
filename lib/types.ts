/**
 * Shared TypeScript types for KAI.
 * Mirrors the schema defined in supabase/schema.sql.
 */

export type AgentStatus =
  | "IDLE"
  | "RUNNING"
  | "PAUSED"
  | "AWAITING_APPROVAL"
  | "ERROR";

export type TaskOrigin = "MANUAL_CHAT" | "AUTONOMOUS" | "API";

export type TaskStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "STOPPED";

export type TransactionType =
  | "x402_payment"
  | "x402_rejected"
  | "direct_transfer";

export type TransactionStatus = "PENDING" | "SUCCESS" | "FAILED";

export type PolicyDecision = "APPROVED" | "REJECTED" | "REQUIRES_APPROVAL";

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export type EventType =
  // system
  | "task_started"
  | "task_resumed"
  | "task_completed"
  | "task_failed"
  | "agent_status_changed"
  // api / x402
  | "searching_for_service"
  | "api_discovered"
  | "http_402_received"
  | "http_request_made"
  | "http_request_succeeded"
  | "api_request_retried"
  | "data_received"
  // payment
  | "payment_requirement_parsed"
  | "policy_evaluation_started"
  | "policy_approved"
  | "policy_rejected"
  | "policy_requires_approval"
  | "payment_started"
  | "payment_confirmed"
  | "payment_failed"
  | "balance_checked"
  // approval
  | "approval_requested"
  | "approval_granted"
  | "approval_denied"
  // stop-loss / take-profit position watches
  | "position_watch_created"
  | "position_watch_triggered"
  | "position_watch_closed"
  | "position_watch_cancelled"
  | "position_watch_error"
  // trading preferences
  | "trading_preferences_saved";

export interface Agent {
  id: string;
  name: string;
  status: AgentStatus;
  wallet_address: string | null;
  daily_budget: string;
  approval_threshold: string;
  default_stop_loss_pct: string | null;
  default_take_profit_pct: string | null;
  preferred_trading_symbols: string[];
  trading_notes: string | null;
  created_at: string;
}

export interface Task {
  id: string;
  agent_id: string;
  title: string;
  status: TaskStatus;
  origin: TaskOrigin;
  created_at: string;
  completed_at: string | null;
  result: string | null;
  checkpoint?: Record<string, unknown> | null;
}

export interface Transaction {
  id: string;
  agent_id: string;
  type: TransactionType;
  amount: string;
  recipient: string | null;
  status: TransactionStatus;
  tx_hash: string | null;
  timestamp: string;
}

export interface AgentEvent {
  id: string;
  agent_id: string;
  task_id: string | null;
  event_type: EventType;
  details: Record<string, unknown> | null;
  timestamp: string;
}

export interface Policy {
  id: string;
  agent_id: string;
  daily_limit: string;
  per_tx_limit: string;
  blocked_domains: string[];
  allowed_domains: string[];
  blocked_recipients: string[];
  allowed_recipients: string[];
  approval_threshold: string;
  created_at: string;
}

export interface Approval {
  id: string;
  transaction_id: string;
  status: ApprovalStatus;
  approved_by: string | null;
  approved_at: string | null;
  memo: string | null;
  created_at: string;
}

export interface PolicyEvaluationResult {
  decision: PolicyDecision;
  reason: string;
}

export interface PaymentRequirement {
  amount: string;
  recipient: string;
  reason?: string;
  requirementId?: string;
}
