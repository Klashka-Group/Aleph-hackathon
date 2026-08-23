import { NextRequest } from "next/server";
import { noStoreJson, requireInternalApiKey } from "@/lib/security";
import { testLlmConnection } from "@/lib/llm-client";
import { getSupabaseClient } from "@/lib/supabase-client";
import { getAgentAccount } from "@/lib/wdk-client";

/**
 * M0 foundation health check — exercises the configured LLM provider
 * (Anthropic/Groq/OpenAI, per LLM_PROVIDER), Supabase, and WDK with real
 * calls so setup problems surface immediately instead of at agent runtime.
 * Not part of the production agent flow.
 *
 * GET /api/health
 */
export async function GET(request: NextRequest) {
  const authError = requireInternalApiKey(request);
  if (authError) return authError;
  const [llm, supabase, wdk] = await Promise.all([
    checkLlm(),
    checkSupabase(),
    checkWdk(),
  ]);

  const ok = llm.ok && supabase.ok && wdk.ok;

  return noStoreJson(
    { ok, llm: { ok: llm.ok, provider: llm.provider }, supabase: { ok: supabase.ok }, wdk: { ok: wdk.ok } },
    { status: ok ? 200 : 503 }
  );
}

async function checkLlm() {
  try {
    const result = await testLlmConnection();
    return result;
  } catch (error) {
    return { ok: false, provider: undefined, error: error instanceof Error ? error.message : String(error) };
  }
}

async function checkSupabase() {
  try {
    const supabase = getSupabaseClient();
    const { error, count } = await supabase
      .from("agents")
      .select("id", { count: "exact", head: true });
    if (error) throw error;
    return { ok: true, agentCount: count ?? 0 };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function checkWdk() {
  try {
    const account = await getAgentAccount(0);
    const address = await account.getAddress();
    return { ok: true, address };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
