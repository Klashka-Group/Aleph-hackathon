import Anthropic from "@anthropic-ai/sdk";

/**
 * Claude API client wrapper.
 *
 * Verified against node_modules/@anthropic-ai/sdk (v0.120.0):
 *   - `new Anthropic({ apiKey })`
 *   - `client.messages.create({ model, max_tokens, system, messages, tools })`
 *
 * The env var is ANTHROPIC_API_KEY (the SDK's own default — not CLAUDE_API_KEY).
 */

export const DEFAULT_AGENT_MODEL =
  process.env.AGENT_MODEL || "claude-sonnet-5";

let cachedClient: Anthropic | null = null;

export function getClaudeClient(): Anthropic {
  if (cachedClient) return cachedClient;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Add it to .env.local (see .env.example)."
    );
  }

  cachedClient = new Anthropic({ apiKey });
  return cachedClient;
}

/**
 * Uncached client using a caller-supplied key (a per-agent key from
 * Settings, see lib/llm-client.ts's LlmOverride) instead of the process-wide
 * ANTHROPIC_API_KEY. Deliberately not cached — different agents can supply
 * different keys, and this app has no per-key cache invalidation.
 */
export function getClaudeClientWithKey(apiKey: string): Anthropic {
  return new Anthropic({ apiKey });
}

/**
 * Minimal connectivity check used by the M0 setup checklist
 * ("Client initialization code tested — can call Claude API successfully").
 * Not part of the agent runtime itself.
 */
export async function testClaudeConnection(): Promise<{
  ok: boolean;
  model: string;
  error?: string;
}> {
  try {
    const client = getClaudeClient();
    const message = await client.messages.create({
      model: DEFAULT_AGENT_MODEL,
      max_tokens: 16,
      messages: [{ role: "user", content: "Reply with exactly: OK" }],
    });
    const text = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");
    return { ok: text.trim().length > 0, model: DEFAULT_AGENT_MODEL };
  } catch (error) {
    return {
      ok: false,
      model: DEFAULT_AGENT_MODEL,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
