import { NextRequest } from "next/server";
import { SiweMessage } from "siwe";
import { createSessionToken, NONCE_COOKIE, SESSION_COOKIE, SESSION_TTL_MS } from "@/lib/auth";
import { enforceRateLimit, noStoreJson, readJsonObject, requireSameOrigin } from "@/lib/security";

export async function POST(request: NextRequest) {
  const originCheck = requireSameOrigin(request);
  if (originCheck) return originCheck;
  const rateLimited = enforceRateLimit(request, "auth-verify", 10);
  if (rateLimited) return rateLimited;

  let body: Record<string, unknown>;
  try {
    body = await readJsonObject(request);
  } catch (error) {
    return noStoreJson({ error: error instanceof Error ? error.message : "Invalid JSON." }, { status: 400 });
  }

  const { message, signature } = body;
  if (typeof message !== "string" || typeof signature !== "string") {
    return noStoreJson({ error: "message and signature are required." }, { status: 400 });
  }

  const expectedNonce = request.cookies.get(NONCE_COOKIE)?.value;
  if (!expectedNonce) {
    return noStoreJson({ error: "No login attempt in progress. Request a nonce first." }, { status: 400 });
  }

  try {
    const siweMessage = new SiweMessage(message);
    const result = await siweMessage.verify({ signature, nonce: expectedNonce, domain: request.nextUrl.host });
    if (!result.success) {
      return noStoreJson({ error: "Signature verification failed." }, { status: 401 });
    }

    const response = noStoreJson({ ok: true, address: result.data.address });
    response.cookies.set(SESSION_COOKIE, createSessionToken(result.data.address), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: SESSION_TTL_MS / 1000,
      path: "/",
    });
    response.cookies.delete(NONCE_COOKIE);
    return response;
  } catch (error) {
    return noStoreJson({ error: error instanceof Error ? error.message : "Verification failed." }, { status: 401 });
  }
}
