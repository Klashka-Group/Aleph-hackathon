import { NextResponse } from "next/server";
import { testClaudeConnection } from "@/lib/claude-client";
import { getSupabaseClient } from "@/lib/supabase-client";
import { getAgentAccount } from "@/lib/wdk-client";

/**
 * M0 foundation health check — exercises all three M0 dependencies
 * (Claude API, Supabase, WDK) with real calls so setup problems surface
 * immediately instead of at agent runtime. Not part of the production
 * agent flow.
 *
 * GET /api/health
 */
export async function GET() {
  const [claude, supabase, wdk] = await Promise.all([
    checkClaude(),
    checkSupabase(),
    checkWdk(),
  ]);

  const ok = claude.ok && supabase.ok && wdk.ok;

  return NextResponse.json({ ok, claude, supabase, wdk }, { status: ok ? 200 : 503 });
}

async function checkClaude() {
  try {
    const result = await testClaudeConnection();
    return result;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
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
