import { NextRequest } from "next/server";
import { getUsdtBalance, getWalletConnection } from "@/lib/wallet";
import { enforceRateLimit, isUuid, noStoreJson, requireInternalApiKey } from "@/lib/security";

export const runtime = "nodejs";

/** GET /api/wallet?agentId=<uuid> — connect the WDK wallet and return its USD₮ balance. */
export async function GET(request: NextRequest) {
  const authError = requireInternalApiKey(request) ?? enforceRateLimit(request, "wallet", 30);
  if (authError) return authError;
  try {
    const agentId = request.nextUrl.searchParams.get("agentId") ?? undefined;
    if (agentId && !isUuid(agentId)) return noStoreJson({ error: "Invalid agentId." }, { status: 400 });
    const [wallet, balance] = await Promise.all([getWalletConnection(agentId), getUsdtBalance(agentId)]);
    return noStoreJson({ wallet, balance });
  } catch {
    return noStoreJson(
      { error: "Unable to connect wallet." },
      { status: 503 }
    );
  }
}
