import { getSupabaseClient } from "@/lib/supabase-client";
import {
  BLOCKCHAIN,
  fromBaseUnits,
  getAgentAccount,
  toBaseUnits,
} from "@/lib/wdk-client";
import type { AgentEvent, Transaction } from "@/lib/types";
import { evaluatePaymentPolicy } from "@/lib/payment-policy";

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
}

export interface SendUsdtPaymentResult {
  transactionId: string;
  hash: string;
  status: "SUCCESS";
  confirmedAt: string;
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
 * Sends ERC-20 USD₮ with WDK, records the hash immediately, then waits at most
 * 30 seconds for confirmed finality before marking the local audit row successful.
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
  });
  if (policy.decision !== "APPROVED") throw new Error(`Payment denied: ${policy.reason}`);

  const balance = await getUsdtBalance();
  if (amountBaseUnits > BigInt(balance.balanceBaseUnits)) {
    throw new Error("Insufficient USD₮ balance for this payment.");
  }

  const supabase = getSupabaseClient();
  const { data: pending, error: insertError } = await supabase
    .from("transactions")
    .insert({
      agent_id: input.agentId,
      task_id: input.taskId ?? null,
      type: input.type ?? "direct_transfer",
      amount: fromBaseUnits(amountBaseUnits, USDT_DECIMALS),
      recipient: input.recipient,
      status: "PENDING",
    })
    .select("id")
    .single();
  if (insertError || !pending) throw new Error(`Could not create payment record: ${insertError?.message ?? "no record returned"}`);

  try {
    await logEvent(input.agentId, "payment_started", {
      amount: input.amount,
      recipient: input.recipient,
      transactionId: pending.id,
    });
    const account = await getAgentAccount();
    const transfer = await account.transfer({
      token: tokenAddress(),
      recipient: input.recipient,
      amount: amountBaseUnits,
    });
    const { error: hashError } = await supabase
      .from("transactions")
      .update({ tx_hash: transfer.hash })
      .eq("id", pending.id);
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
      .eq("id", pending.id);
    if (successError) throw new Error(`Payment confirmed but audit status was not updated: ${successError.message}`);
    await logEvent(input.agentId, "payment_confirmed", {
      transactionId: pending.id,
      hash: transfer.hash,
      amount: input.amount,
      recipient: input.recipient,
    });
    cachedBalance = null;
    return {
      transactionId: pending.id,
      hash: transfer.hash,
      status: "SUCCESS",
      confirmedAt: new Date().toISOString(),
    };
  } catch (error) {
    await supabase.from("transactions").update({ status: "FAILED" }).eq("id", pending.id);
    await logEvent(input.agentId, "payment_failed", {
      transactionId: pending.id,
      reason: error instanceof Error ? error.message : String(error),
    }).catch(() => undefined);
    throw error;
  }
  } finally {
    paymentInFlight = false;
  }
}
