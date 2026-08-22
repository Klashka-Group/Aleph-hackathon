import { NextResponse } from "next/server";
import { encodePaymentHeader, toAtomicUnits } from "@/lib/x402/parser";
import { createRequirementId } from "@/lib/x402/service";
import { logAttempt, proofGrantsAccess, saveRequirement } from "@/lib/x402/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SCENARIOS = {
  small: { cost: "0.03", label: "Small payment within budget" },
  approved: { cost: "0.03", label: "Small payment within budget" },
  large: { cost: "0.80", label: "Large payment above policy limit" },
  rejected: { cost: "0.80", label: "Large payment above policy limit" },
} as const;

/** A deterministic paid market-data resource for the x402 demo. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const scenarioId = url.searchParams.get("scenario_id") ?? "small";
  const scenario = SCENARIOS[scenarioId as keyof typeof SCENARIOS];
  const requestedCost = url.searchParams.get("cost") ?? scenario?.cost ?? "0.03";

  if (!isValidCost(requestedCost)) {
    return NextResponse.json(
      { error: "cost must be a positive decimal with at most 6 places (maximum 1000)." },
      { status: 400 }
    );
  }
  const cost = normalizeCost(requestedCost);
  const requirementId = request.headers.get("x-payment-requirement-id");
  const paymentProof = request.headers.get("x-payment-proof");

  if (
    requirementId &&
    paymentProof &&
    (await proofGrantsAccess(requirementId, paymentProof))
  ) {
    await logAttempt({
      requirementId,
      eventType: "data_received",
      outcome: "SUCCEEDED",
      details: { scenarioId, cost },
    });
    return NextResponse.json({
      paid: true,
      requirementId,
      scenarioId,
      data: marketData(),
    });
  }

  const id = createRequirementId();
  const recipient =
    process.env.X402_PAYMENT_RECIPIENT ??
    "0x000000000000000000000000000000000000dEaD";
  const reason = scenario?.label ?? "Access real-time ETH market data";
  const asset =
    process.env.USDT_CONTRACT_ADDRESS ??
    "0xd077A400968890Eacc75cdc901F0356c943e4fDb";
  const paymentRequired = {
    x402Version: 2,
    error: "PAYMENT-SIGNATURE or verified transaction proof is required",
    resource: {
      url: url.toString(),
      description: reason,
      mimeType: "application/json",
      serviceName: "AgentPay Demo Data",
      tags: ["market-data", "demo"],
    },
    accepts: [
      {
        scheme: "exact",
        network: process.env.X402_NETWORK ?? "eip155:11155111",
        amount: toAtomicUnits(cost, 6),
        asset,
        payTo: recipient,
        maxTimeoutSeconds: 60,
        extra: { name: "USD₮", version: "1", decimals: 6, displayAmount: cost },
      },
    ],
    extensions: {},
  };

  await saveRequirement({
    id,
    amount: cost,
    amountAtomic: toAtomicUnits(cost, 6),
    recipient,
    reason,
    asset,
    network: process.env.X402_NETWORK ?? "eip155:11155111",
    scheme: "exact",
    x402Version: 2,
    raw: paymentRequired,
    requestUrl: url.toString(),
    requestMethod: "GET",
    requestHeaders: {},
    scenarioId,
    status: "UNPAID",
    createdAt: new Date().toISOString(),
  });
  await logAttempt({
    requirementId: id,
    eventType: "payment_requirement_parsed",
    outcome: "STARTED",
    details: { scenarioId, cost, recipient },
  });

  return NextResponse.json(
    {
      error: "Payment required",
      paymentRequired: { requirementId: id, amount: cost, recipient, reason },
    },
    {
      status: 402,
      headers: {
        "payment-required": encodePaymentHeader(paymentRequired),
        "x-payment-requirement-id": id,
        "x-payment-required": cost,
        "x-payment-recipient": recipient,
        "x-payment-reason": reason,
        "cache-control": "no-store",
      },
    }
  );
}

function marketData() {
  return {
    symbol: "ETH",
    name: "Ethereum",
    currency: "USD",
    price: 3842.17,
    change24hPercent: 2.84,
    high24h: 3891.42,
    low24h: 3688.09,
    marketCap: 463_210_000_000,
    source: "AgentPay deterministic demo feed",
    observedAt: new Date().toISOString(),
  };
}

function isValidCost(value: string): boolean {
  return /^\d+(?:\.\d{1,6})?$/.test(value) && Number(value) > 0 && Number(value) <= 1000;
}

function normalizeCost(value: string): string {
  return String(Number(value));
}
