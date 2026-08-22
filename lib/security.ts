import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const MAX_JSON_BYTES = 8 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const buckets = new Map<string, { count: number; resetAt: number }>();

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export function noStoreJson(body: unknown, init?: ResponseInit): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}

/** Server-to-server authentication for financial routes. Never expose this key to the browser. */
export function requireInternalApiKey(request: NextRequest): NextResponse | null {
  const expected = process.env.INTERNAL_API_KEY;
  const supplied = request.headers.get("x-agentpay-internal-key");
  if (!expected || !supplied) return noStoreJson({ error: "Unauthorized." }, { status: 401 });
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) {
    return noStoreJson({ error: "Unauthorized." }, { status: 401 });
  }
  return null;
}

/** Reject cross-origin state-changing requests; key-authenticated server calls may omit Origin. */
export function requireSameOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return noStoreJson({ error: "Forbidden." }, { status: 403 });
  }
  return null;
}

/** Best-effort in-process throttle. A shared limiter is still required before multi-instance production deployment. */
export function enforceRateLimit(request: NextRequest, scope: string, limit: number, windowMs = 60_000): NextResponse | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const client = forwarded || request.headers.get("x-real-ip") || "unknown";
  const key = `${scope}:${client}`;
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  bucket.count += 1;
  if (bucket.count <= limit) return null;
  const response = noStoreJson({ error: "Too many requests." }, { status: 429 });
  response.headers.set("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
  return response;
}

export async function readJsonObject(request: NextRequest): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(length) || length > MAX_JSON_BYTES) throw new Error("Request body is too large.");
  const raw = await request.text();
  if (raw.length === 0 || Buffer.byteLength(raw, "utf8") > MAX_JSON_BYTES) throw new Error("Request body is too large.");
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON object is required.");
  return parsed as Record<string, unknown>;
}
