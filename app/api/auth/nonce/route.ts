import { NextRequest } from "next/server";
import { generateNonce, NONCE_COOKIE } from "@/lib/auth";
import { noStoreJson, enforceRateLimit } from "@/lib/security";

export async function GET(request: NextRequest) {
  const rateLimited = enforceRateLimit(request, "auth-nonce", 20);
  if (rateLimited) return rateLimited;

  const nonce = generateNonce();
  const response = noStoreJson({ nonce });
  response.cookies.set(NONCE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 5 * 60,
    path: "/",
  });
  return response;
}
