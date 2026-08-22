import { randomUUID } from "node:crypto";
import type { ParsedPaymentRequirement } from "./types";

type UnknownRecord = Record<string, unknown>;

export class InvalidPaymentRequirementError extends Error {}

export async function parsePaymentRequirement(
  response: Response,
  parsedBody?: unknown
): Promise<ParsedPaymentRequirement> {
  const rawHeader = response.headers.get("payment-required");
  const official = rawHeader ? decodeBase64Json(rawHeader) : undefined;
  const body = asRecord(parsedBody);
  const bodyRequirement = asRecord(body?.paymentRequired) ?? body;
  const accepted = firstRecord(official?.accepts) ?? firstRecord(bodyRequirement?.accepts);

  const amountAtomic = stringValue(accepted?.amount);
  const decimals = numberValue(asRecord(accepted?.extra)?.decimals);
  const displayAmount =
    stringValue(asRecord(accepted?.extra)?.displayAmount) ??
    stringValue(bodyRequirement?.amount) ??
    response.headers.get("x-payment-required") ??
    response.headers.get("x-payment-amount") ??
    (amountAtomic && decimals !== undefined
      ? fromAtomicUnits(amountAtomic, decimals)
      : amountAtomic);
  const recipient =
    stringValue(accepted?.payTo) ??
    stringValue(bodyRequirement?.recipient) ??
    response.headers.get("x-payment-recipient");

  if (!displayAmount || !isPositiveDecimal(displayAmount)) {
    throw new InvalidPaymentRequirementError(
      "The HTTP 402 response did not include a valid payment amount."
    );
  }
  if (!recipient) {
    throw new InvalidPaymentRequirementError(
      "The HTTP 402 response did not include a payment recipient."
    );
  }

  const resource = asRecord(official?.resource);
  const id =
    response.headers.get("x-payment-requirement-id") ??
    stringValue(bodyRequirement?.requirementId) ??
    randomUUID();

  return {
    id,
    amount: normalizeDecimal(displayAmount),
    recipient,
    reason:
      stringValue(resource?.description) ??
      stringValue(bodyRequirement?.reason) ??
      response.headers.get("x-payment-reason") ??
      stringValue(official?.error) ??
      "Paid API access",
    amountAtomic,
    asset: stringValue(accepted?.asset),
    network: stringValue(accepted?.network),
    scheme: stringValue(accepted?.scheme),
    x402Version: numberValue(official?.x402Version),
    raw: official ?? bodyRequirement,
  };
}

export async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  if (text.length > 2_000_000) {
    throw new Error("Upstream response exceeds the 2 MB limit.");
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { raw: text };
    }
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function encodePaymentHeader(value: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

export function toAtomicUnits(amount: string, decimals: number): string {
  const normalized = normalizeDecimal(amount);
  const [whole, fraction = ""] = normalized.split(".");
  return `${whole}${fraction.padEnd(decimals, "0")}`.replace(/^0+(?=\d)/, "");
}

export function amountsEqual(left: string, right: string): boolean {
  return normalizeDecimal(left) === normalizeDecimal(right);
}

function decodeBase64Json(value: string): UnknownRecord | undefined {
  try {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    return asRecord(JSON.parse(Buffer.from(normalized, "base64").toString("utf8")));
  } catch {
    return undefined;
  }
}

function fromAtomicUnits(value: string, decimals: number): string {
  if (!/^\d+$/.test(value) || decimals < 0) return value;
  const padded = value.padStart(decimals + 1, "0");
  const whole = padded.slice(0, -decimals) || "0";
  const fraction = decimals === 0 ? "" : padded.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

function normalizeDecimal(value: string): string {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return trimmed;
  const [whole, fraction = ""] = trimmed.split(".");
  const normalizedWhole = whole.replace(/^0+(?=\d)/, "") || "0";
  const normalizedFraction = fraction.replace(/0+$/, "");
  return normalizedFraction ? `${normalizedWhole}.${normalizedFraction}` : normalizedWhole;
}

function isPositiveDecimal(value: string): boolean {
  return /^\d+(?:\.\d+)?$/.test(value.trim()) && Number(value) > 0;
}

function asRecord(value: unknown): UnknownRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined;
}

function firstRecord(value: unknown): UnknownRecord | undefined {
  return Array.isArray(value) ? asRecord(value[0]) : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
