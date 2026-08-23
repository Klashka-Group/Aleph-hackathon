export type X402RequestMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type X402RequirementStatus = "UNPAID" | "CONSUMED";

export interface X402RequestInput {
  url: string;
  method?: X402RequestMethod;
  headers?: Record<string, string>;
  body?: string;
  agentId?: string;
  taskId?: string;
  scenarioId?: string;
}

export interface ParsedPaymentRequirement {
  id: string;
  amount: string;
  recipient: string;
  reason: string;
  amountAtomic?: string;
  asset?: string;
  network?: string;
  scheme?: string;
  x402Version?: number;
  raw?: Record<string, unknown>;
}

export interface StoredX402Requirement extends ParsedPaymentRequirement {
  requestUrl: string;
  requestMethod: X402RequestMethod;
  requestHeaders: Record<string, string>;
  requestBody?: string;
  agentId?: string;
  taskId?: string;
  scenarioId?: string;
  status: X402RequirementStatus;
  paymentTxHash?: string;
  walletAddress?: string;
  createdAt: string;
  consumedAt?: string;
}

export interface VerifiedPayment {
  txHash: string;
  amount: string;
  recipient: string;
  agentId?: string;
  walletAddress?: string;
}

export interface X402Attempt {
  requirementId?: string;
  agentId?: string;
  taskId?: string;
  eventType: string;
  outcome: "STARTED" | "SUCCEEDED" | "FAILED" | "RESET";
  details?: Record<string, unknown>;
}
