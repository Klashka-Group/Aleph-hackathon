import { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { noStoreJson, requireSameOrigin } from "@/lib/security";

export async function POST(request: NextRequest) {
  const originCheck = requireSameOrigin(request);
  if (originCheck) return originCheck;
  const response = noStoreJson({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
