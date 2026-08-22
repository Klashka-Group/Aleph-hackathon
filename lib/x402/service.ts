import { randomUUID } from "node:crypto";
import { amountsEqual, parsePaymentRequirement, readResponseBody } from "./parser";
import { assertSafeTargetUrl, sanitizeStoredHeaders } from "./network";
import {
  consumeRequirement,
  getRequirement,
  logAttempt,
  saveRequirement,
  verifyPayment,
} from "./store";
import type {
  StoredX402Requirement,
  X402RequestInput,
  X402RequestMethod,
} from "./types";

const REQUEST_TIMEOUT_MS = 30_000;
const ALLOWED_METHODS = new Set<X402RequestMethod>([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

export class X402ServiceError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string
  ) {
    super(message);
  }
}

export async function makeX402Request(
  input: X402RequestInput,
  allowedOrigin?: string
): Promise<{ status: number; data?: unknown; paymentRequired?: StoredX402Requirement }> {
  const method = (input.method ?? "GET").toUpperCase() as X402RequestMethod;
  if (!ALLOWED_METHODS.has(method)) {
    throw new X402ServiceError("Unsupported HTTP method.", 400, "INVALID_METHOD");
  }
  const target = await assertSafeTargetUrl(input.url, allowedOrigin);
  const response = await fetchWithTimeout(target, {
    method,
    headers: input.headers,
    body: method === "GET" ? undefined : input.body,
    redirect: "manual",
    cache: "no-store",
  });
  const data = await readResponseBody(response);

  if (response.status !== 402) return { status: response.status, data };

  const parsed = await parsePaymentRequirement(response, data);
  const requirement: StoredX402Requirement = {
    ...parsed,
    requestUrl: target.toString(),
    requestMethod: method,
    requestHeaders: sanitizeStoredHeaders(input.headers),
    requestBody: input.body,
    agentId: input.agentId,
    taskId: input.taskId,
    scenarioId: input.scenarioId,
    status: "UNPAID",
    createdAt: new Date().toISOString(),
  };
  await saveRequirement(requirement);
  await logAttempt({
    requirementId: requirement.id,
    agentId: input.agentId,
    taskId: input.taskId,
    eventType: "http_402_received",
    outcome: "STARTED",
    details: {
      url: requirement.requestUrl,
      amount: requirement.amount,
      recipient: requirement.recipient,
      scenarioId: requirement.scenarioId,
    },
  });
  return { status: 402, paymentRequired: requirement };
}

export async function retryX402Payment(input: {
  originalRequestId: string;
  paymentTxHash: string;
  originalUrl?: string;
  paymentSignature?: string;
  walletAddress?: string;
}): Promise<{ status: number; data: unknown; requirementId: string }> {
  const requirement = await getRequirement(input.originalRequestId);
  if (!requirement) {
    throw new X402ServiceError("Payment requirement was not found.", 404, "NOT_FOUND");
  }
  if (input.originalUrl && new URL(input.originalUrl).toString() !== requirement.requestUrl) {
    throw new X402ServiceError(
      "Original URL does not match the stored request.",
      400,
      "URL_MISMATCH"
    );
  }

  await logAttempt({
    requirementId: requirement.id,
    agentId: requirement.agentId,
    taskId: requirement.taskId,
    eventType: "x402_retry_started",
    outcome: "STARTED",
    details: { paymentTxHash: input.paymentTxHash },
  });

  const payment = await verifyPayment(input.paymentTxHash);
  if (
    !payment ||
    !amountsEqual(payment.amount, requirement.amount) ||
    payment.recipient.toLowerCase() !== requirement.recipient.toLowerCase() ||
    (requirement.agentId && payment.agentId && requirement.agentId !== payment.agentId)
  ) {
    await logRetryFailure(requirement, "Payment verification failed.");
    throw new X402ServiceError(
      "Payment verification failed: transaction must be successful and match the amount and recipient.",
      400,
      "PAYMENT_INVALID"
    );
  }

  const consumed = await consumeRequirement(requirement.id, {
    ...payment,
    walletAddress: input.walletAddress ?? payment.walletAddress,
  });
  if (!consumed) {
    await logRetryFailure(requirement, "Payment proof has already been used.");
    throw new X402ServiceError(
      "This payment requirement has already been retried.",
      409,
      "PAYMENT_ALREADY_USED"
    );
  }

  const headers = new Headers(requirement.requestHeaders);
  headers.set("x-payment-proof", input.paymentTxHash);
  headers.set("x-payment-requirement-id", requirement.id);
  if (input.walletAddress) headers.set("x-wallet", input.walletAddress);
  if (input.paymentSignature) headers.set("payment-signature", input.paymentSignature);

  try {
    const response = await fetchWithTimeout(new URL(requirement.requestUrl), {
      method: requirement.requestMethod,
      headers,
      body: requirement.requestMethod === "GET" ? undefined : requirement.requestBody,
      redirect: "manual",
      cache: "no-store",
    });
    const data = await readResponseBody(response);
    if (response.status === 402) {
      await logRetryFailure(requirement, "Upstream still requires payment.");
      throw new X402ServiceError(
        "Payment was verified, but the upstream API still returned HTTP 402.",
        409,
        "PAYMENT_NOT_ACCEPTED"
      );
    }
    if (!response.ok) {
      await logRetryFailure(requirement, `Upstream returned HTTP ${response.status}.`);
      throw new X402ServiceError(
        `Retried request failed with HTTP ${response.status}.`,
        response.status,
        "UPSTREAM_ERROR"
      );
    }

    await logAttempt({
      requirementId: requirement.id,
      agentId: requirement.agentId,
      taskId: requirement.taskId,
      eventType: "x402_retry_succeeded",
      outcome: "SUCCEEDED",
      details: { status: response.status, paymentTxHash: input.paymentTxHash },
    });
    return { status: response.status, data, requirementId: requirement.id };
  } catch (error) {
    if (error instanceof X402ServiceError) throw error;
    await logRetryFailure(requirement, errorMessage(error));
    throw error;
  }
}

export function createRequirementId(): string {
  return randomUUID();
}

async function fetchWithTimeout(url: URL, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new X402ServiceError("Upstream request timed out after 30 seconds.", 408, "TIMEOUT");
    }
    throw new X402ServiceError(
      `Unable to reach upstream API: ${errorMessage(error)}`,
      502,
      "NETWORK_ERROR"
    );
  }
}

async function logRetryFailure(
  requirement: StoredX402Requirement,
  reason: string
): Promise<void> {
  await logAttempt({
    requirementId: requirement.id,
    agentId: requirement.agentId,
    taskId: requirement.taskId,
    eventType: "x402_retry_failed",
    outcome: "FAILED",
    details: { reason },
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
