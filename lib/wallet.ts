import { getSupabaseClient } from "@/lib/supabase-client";
import {
  BLOCKCHAIN,
  fromBaseUnits,
  getAgentAccount,
  toBaseUnits,
} from "@/lib/wdk-client";
import type { AgentEvent, Transaction } from "@/lib/types";
import { evaluatePaymentPolicy } from "@/lib/payment-policy";
import { getDailySpending } from "@/lib/guardrails";
import { setAgentStatus } from "@/lib/agent-events";

const BALANCE_CACHE_TTL_MS = 7_500;
const USDT_DECIMALS = Number(process.env.USDT_DECIMALS ?? "6");
const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const DECIMAL_AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

export interface WalletConnection {
  address: string;
  network: string;
  tokenAddress: string;
  tokenSymbol: "USD₮";
  decimals: number;
}

export interface UsdtBalance extends WalletConnection {
  balance: string;
  balanceBaseUnits: string;
  fetchedAt: string;
}

export interface SendUsdtPaymentInput {
  agentId: string;
  recipient: string;
  amount: string;
  taskId?: string;
  /** Direct payments are the default; x402 callers should pass x402_payment. */
  type?: "direct_transfer" | "x402_payment";
  /** Hostname of the API being paid — threaded into policy's domain check for x402_payment. */
  domain?: string;
  /** Short human-readable reason recorded on the audit event. */
  reason?: string;
}

export type SendUsdtPaymentResult =
  | { status: "SUCCESS"; transactionId: string; hash: string; confirmedAt: string }
  | { status: "AWAITING_APPROVAL"; transactionId: string; approvalId: string; reason: string };

/** Thrown when the policy engine hard-rejects a payment (as opposed to requiring approval). */
export class PaymentPolicyError extends Error {
  constructor(message: string, public readonly reason: string) {
    super(message);
    this.name = "PaymentPolicyError";
  }
}

let cachedBalance: { value: UsdtBalance; expiresAt: number } | null = null;
// Every agent row shares the SAME physical WDK account (index 0) — the lock
// must therefore be global, not keyed by agentId. Two different agentId's
// sending concurrently would otherwise both pass the balance check against
// one shared on-chain balance and race the underlying signer/nonce.
let paymentInFlight = false;

function tokenAddress(): string {
  const address = process.env.USDT_CONTRACT_ADDRESS;
  if (!address || !EVM_ADDRESS.test(address)) {
    throw new Error("USDT_CONTRACT_ADDRESS must be a valid EVM token address.");
  }
  return address;
}

function assertValidAmount(amount: string): bigint {
  if (!DECIMAL_AMOUNT.test(amount) || !Number.isInteger(USDT_DECIMALS) || USDT_DECIMALS < 0) {
    throw new Error("Amount must be a positive decimal USD₮ value.");
  }
  const fraction = amount.split(".")[1] ?? "";
  if (fraction.length > USDT_DECIMALS) {
    throw new Error(`USD₮ supports at most ${USDT_DECIMALS} decimal places.`);
  }
  const units = toBaseUnits(amount, USDT_DECIMALS);
  if (units <= 0n) throw new Error("Amount must be greater than zero.");
  return units;
}

async function withRetry<T>(operation: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

async function logEvent(agentId: string, eventType: AgentEvent["event_type"], details: Record<string, unknown>) {
  const { error } = await getSupabaseClient().from("events").insert({
    agent_id: agentId,
    event_type: eventType,
    details,
  });
  if (error) throw new Error(`Could not write wallet audit event: ${error.message}`);
}

async function markTransactionFailed(agentId: string, transactionId: string, reason: string): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.from("transactions").update({ status: "FAILED" }).eq("id", transactionId);
  await logEvent(agentId, "payment_failed", { transactionId, reason }).catch(() => undefined);
}

/**
 * Broadcasts an already-recorded PENDING transaction row and waits for
 * confirmed finality. Shared by sendUsdtPayment's APPROVED path and
 * executeApprovedTransfer (the post-human-approval path) so the WDK
 * transfer / confirmation / event-logging code isn't duplicated.
 */
async function broadcastAndConfirm(params: {
  transactionId: string;
  agentId: string;
  recipient: string;
  amountBaseUnits: bigint;
  amountDisplay: string;
}): Promise<{ hash: string; confirmedAt: string }> {
  const supabase = getSupabaseClient();
  try {
    await logEvent(params.agentId, "payment_started", {
      amount: params.amountDisplay,
      recipient: params.recipient,
      transactionId: params.transactionId,
    });
    const account = await getAgentAccount();
    const transfer = await account.transfer({
      token: tokenAddress(),
      recipient: params.recipient,
      amount: params.amountBaseUnits,
    });
    const { error: hashError } = await supabase
      .from("transactions")
      .update({ tx_hash: transfer.hash })
      .eq("id", params.transactionId);
    if (hashError) throw new Error(`Payment broadcast but hash was not persisted: ${hashError.message}`);

    const receipt = await account.waitForTransaction(transfer.hash, {
      target: "confirmed",
      timeout: 30_000,
      interval: 2_000,
    });
    if (receipt.success !== true) throw new Error("USD₮ transfer was dropped or reverted.");

    const { error: successError } = await supabase
      .from("transactions")
      .update({ status: "SUCCESS" })
      .eq("id", params.transactionId);
    if (successError) throw new Error(`Payment confirmed but audit status was not updated: ${successError.message}`);
    await logEvent(params.agentId, "payment_confirmed", {
      transactionId: params.transactionId,
      hash: transfer.hash,
      amount: params.amountDisplay,
      recipient: params.recipient,
    });
    cachedBalance = null;
    return { hash: transfer.hash, confirmedAt: new Date().toISOString() };
  } catch (error) {
    await markTransactionFailed(
      params.agentId,
      params.transactionId,
      error instanceof Error ? error.message : String(error)
    );
    throw error;
  }
}

/** Initializes WDK from the test-only seed and exposes the connected EVM account metadata. */
export async function getWalletConnection(agentId?: string): Promise<WalletConnection> {
  const account = await getAgentAccount();
  const connection: WalletConnection = {
    address: await account.getAddress(),
    network: process.env.NETWORK ?? BLOCKCHAIN,
    tokenAddress: tokenAddress(),
    tokenSymbol: "USD₮",
    decimals: USDT_DECIMALS,
  };
  console.info(`[AgentPay] WDK wallet connected on ${connection.network}: ${connection.address}`);
  if (agentId) {
    const { error } = await getSupabaseClient()
      .from("agents")
      .update({ wallet_address: connection.address })
      .eq("id", agentId);
    if (error) throw new Error(`Could not save wallet address: ${error.message}`);
  }
  return connection;
}

/** Reads the ERC-20 USD₮ balance, retrying transient RPC failures and caching it for 7.5 seconds. */
export async function getUsdtBalance(agentId?: string): Promise<UsdtBalance> {
  if (cachedBalance && cachedBalance.expiresAt > Date.now()) {
    if (agentId) {
      await logEvent(agentId, "balance_checked", {
        token: cachedBalance.value.tokenSymbol,
        balance: cachedBalance.value.balance,
        network: cachedBalance.value.network,
        cached: true,
      });
    }
    return cachedBalance.value;
  }

  const account = await getAgentAccount();
  const [address, baseUnits] = await withRetry(() =>
    Promise.all([account.getAddress(), account.getTokenBalance(tokenAddress())])
  );
  const value: UsdtBalance = {
    address,
    network: process.env.NETWORK ?? BLOCKCHAIN,
    tokenAddress: tokenAddress(),
    tokenSymbol: "USD₮",
    decimals: USDT_DECIMALS,
    balance: fromBaseUnits(baseUnits, USDT_DECIMALS),
    balanceBaseUnits: baseUnits.toString(),
    fetchedAt: new Date().toISOString(),
  };
  cachedBalance = { value, expiresAt: Date.now() + BALANCE_CACHE_TTL_MS };

  if (agentId) {
    await logEvent(agentId, "balance_checked", {
      token: value.tokenSymbol,
      balance: value.balance,
      network: value.network,
    });
  }
  return value;
}

/** Returns the most recent local USD₮ transfer audit records, newest first. */
export async function getTransactionHistory(agentId: string): Promise<Transaction[]> {
  const { data, error } = await getSupabaseClient()
    .from("transactions")
    .select("id, agent_id, type, amount, recipient, status, tx_hash, timestamp")
    .eq("agent_id", agentId)
    .in("type", ["direct_transfer", "x402_payment"])
    .order("timestamp", { ascending: false })
    .limit(50);
  if (error) throw new Error(`Could not retrieve transaction history: ${error.message}`);
  return (data ?? []) as Transaction[];
}

/**
 * Evaluates policy and either sends ERC-20 USD₮ immediately (APPROVED),
 * throws PaymentPolicyError (REJECTED), or creates a PENDING transaction +
 * PENDING approval and pauses the agent (REQUIRES_APPROVAL) — never both
 * failing AND requiring approval silently: callers can tell all three
 * outcomes apart.
 */
export async function sendUsdtPayment(input: SendUsdtPaymentInput): Promise<SendUsdtPaymentResult> {
  if (!EVM_ADDRESS.test(input.recipient)) throw new Error("Recipient must be a valid EVM address.");
  const amountBaseUnits = assertValidAmount(input.amount);
  if (paymentInFlight) {
    throw new Error("Another payment from this wallet is already being evaluated.");
  }
  paymentInFlight = true;
  try {
    // This is deliberately adjacent to the WDK call path: LLM/API input may never
    // reuse a stale approval or bypass a policy decision made earlier in a task.
    const policy = await evaluatePaymentPolicy({
      agentId: input.agentId,
      recipient: input.recipient,
      amountBaseUnits,
      decimals: USDT_DECIMALS,
      domain: input.domain,
    });
    if (policy.decision === "REJECTED") {
      throw new PaymentPolicyError(`Payment denied: ${policy.reason}`, policy.reason);
    }

    const balance = await getUsdtBalance();
    if (amountBaseUnits > BigInt(balance.balanceBaseUnits)) {
      throw new Error("Insufficient USD₮ balance for this payment.");
    }

    const supabase = getSupabaseClient();
    const amountDisplay = fromBaseUnits(amountBaseUnits, USDT_DECIMALS);
    const { data: pending, error: insertError } = await supabase
      .from("transactions")
      .insert({
        agent_id: input.agentId,
        task_id: input.taskId ?? null,
        type: input.type ?? "direct_transfer",
        amount: amountDisplay,
        recipient: input.recipient,
        status: "PENDING",
      })
      .select("id")
      .single();
    if (insertError || !pending) {
      throw new Error(`Could not create payment record: ${insertError?.message ?? "no record returned"}`);
    }

    if (policy.decision === "REQUIRES_APPROVAL") {
      const { data: approval, error: approvalError } = await supabase
        .from("approvals")
        .insert({ transaction_id: pending.id, status: "PENDING" })
        .select("id")
        .single();
      if (approvalError || !approval) {
        throw new Error(`Could not create approval request: ${approvalError?.message ?? "no record returned"}`);
      }
      await setAgentStatus(
        {
          agentId: input.agentId,
          taskId: input.taskId,
          status: "AWAITING_APPROVAL",
          previousStatus: "RUNNING",
          reason: "approval_requested",
        },
        supabase
      );
      await logEvent(input.agentId, "approval_requested", {
        transactionId: pending.id,
        approvalId: approval.id,
        amount: amountDisplay,
        recipient: input.recipient,
        reason: policy.reason,
        context: input.reason,
      });
      return {
        status: "AWAITING_APPROVAL",
        transactionId: pending.id,
        approvalId: approval.id,
        reason: policy.reason,
      };
    }

    const { hash, confirmedAt } = await broadcastAndConfirm({
      transactionId: pending.id,
      agentId: input.agentId,
      recipient: input.recipient,
      amountBaseUnits,
      amountDisplay,
    });
    return { status: "SUCCESS", transactionId: pending.id, hash, confirmedAt };
  } finally {
    paymentInFlight = false;
  }
}

/**
 * Executes the on-chain transfer for a transaction a human already approved.
 * Does NOT re-run the full policy engine — a human's explicit per-transaction
 * approval overrides the automated recipient/domain/per-tx checks for this one
 * instance. It DOES re-check the daily budget and current balance, since both
 * are facts that can change while an approval sits pending.
 */
export async function executeApprovedTransfer(input: {
  transactionId: string;
  agentId: string;
  recipient: string;
  amount: string;
}): Promise<{ hash: string; confirmedAt: string }> {
  const amountBaseUnits = assertValidAmount(input.amount);
  if (paymentInFlight) {
    throw new Error("Another payment from this wallet is already being evaluated.");
  }
  paymentInFlight = true;
  try {
    const spending = await getDailySpending(input.agentId, USDT_DECIMALS);
    if (spending.spentBaseUnits + amountBaseUnits > spending.dailyLimitBaseUnits) {
      const reason = "Daily budget was exceeded by other payments while this approval was pending.";
      await markTransactionFailed(input.agentId, input.transactionId, reason);
      throw new Error(reason);
    }

    const balance = await getUsdtBalance();
    if (amountBaseUnits > BigInt(balance.balanceBaseUnits)) {
      const reason = "Insufficient USD₮ balance for this payment.";
      await markTransactionFailed(input.agentId, input.transactionId, reason);
      throw new Error(reason);
    }

    return await broadcastAndConfirm({
      transactionId: input.transactionId,
      agentId: input.agentId,
      recipient: input.recipient,
      amountBaseUnits,
      amountDisplay: fromBaseUnits(amountBaseUnits, USDT_DECIMALS),
    });
  } finally {
    paymentInFlight = false;
  }
}
