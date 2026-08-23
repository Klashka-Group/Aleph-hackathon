import { NextRequest } from "next/server";
import { getTransactionHistory } from "@/lib/wallet";
import { enforceRateLimit, isUuid, noStoreJson, requireInternalApiKey } from "@/lib/security";

export const runtime = "nodejs";

/** GET /api/wallet/transactions?agentId=<uuid> — up to 50 newest transfer records. */
export async function GET(request: NextRequest) {
  const authError = requireInternalApiKey(request) ?? enforceRateLimit(request, "wallet-history", 30);
  if (authError) return authError;
  const agentId = request.nextUrl.searchParams.get("agentId");
  if (!agentId || !isUuid(agentId)) return noStoreJson({ error: "A valid agentId is required." }, { status: 400 });
  try {
    return noStoreJson({ transactions: await getTransactionHistory(agentId) });
  } catch {
    return noStoreJson(
      { error: "Unable to retrieve transactions." },
      { status: 500 }
    );
  }
}
