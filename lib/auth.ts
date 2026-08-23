import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Human-login sessions (dashboard access via MetaMask + Sign-In With
 * Ethereum) are deliberately separate from the agent's own WDK treasury
 * wallet in .env — this only proves who is looking at the dashboard, it
 * never touches funds or signs transactions.
 */

export const SESSION_COOKIE = "agentpay_session";
export const NONCE_COOKIE = "agentpay_siwe_nonce";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV !== "production") {
      return "agentpay-dev-session-secret";
    }
    throw new Error("SESSION_SECRET is not configured.");
  }
  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

export function generateNonce(): string {
  return randomBytes(16).toString("hex");
}

export function createSessionToken(address: string): string {
  const payload = `${address.toLowerCase()}.${Date.now() + SESSION_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [address, expRaw, signature] = parts;
  const payload = `${address}.${expRaw}`;
  const expected = sign(payload);
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(signature);
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) {
    return null;
  }
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  return address;
}

/** Reads and verifies the session cookie from a Server Component / Server Action context. */
export async function getSessionAddress(): Promise<string | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}
