import assert from "node:assert/strict";
import test from "node:test";
import {
  amountsEqual,
  encodePaymentHeader,
  parsePaymentRequirement,
  toAtomicUnits,
} from "../lib/x402/parser.ts";

test("parses an x402 v2 PAYMENT-REQUIRED header", async () => {
  const paymentRequired = {
    x402Version: 2,
    resource: {
      url: "https://api.example.test/market",
      description: "Market data",
    },
    accepts: [
      {
        scheme: "exact",
        network: "eip155:11155111",
        amount: "30000",
        asset: "0xtest",
        payTo: "0xrecipient",
        maxTimeoutSeconds: 60,
        extra: { decimals: 6, displayAmount: "0.03" },
      },
    ],
    extensions: {},
  };
  const response = new Response(null, {
    status: 402,
    headers: {
      "payment-required": encodePaymentHeader(paymentRequired),
      "x-payment-requirement-id": "5ddf80ff-936d-46af-b3fd-c04669fe6b3c",
    },
  });

  const parsed = await parsePaymentRequirement(response);

  assert.equal(parsed.amount, "0.03");
  assert.equal(parsed.amountAtomic, "30000");
  assert.equal(parsed.recipient, "0xrecipient");
  assert.equal(parsed.reason, "Market data");
  assert.equal(parsed.x402Version, 2);
});

test("parses the simplified hackathon headers", async () => {
  const response = new Response(
    JSON.stringify({ error: "Payment required" }),
    {
      status: 402,
      headers: {
        "content-type": "application/json",
        "x-payment-required": "0.80",
        "x-payment-recipient": "0xmerchant",
        "x-payment-reason": "Premium research",
      },
    }
  );

  const parsed = await parsePaymentRequirement(response, {
    error: "Payment required",
  });

  assert.equal(parsed.amount, "0.8");
  assert.equal(parsed.recipient, "0xmerchant");
  assert.equal(parsed.reason, "Premium research");
});

test("normalizes decimal comparisons and converts USDt to atomic units", () => {
  assert.equal(toAtomicUnits("0.03", 6), "30000");
  assert.equal(amountsEqual("0.030000", "0.03"), true);
  assert.equal(amountsEqual("0.80", "0.03"), false);
});
