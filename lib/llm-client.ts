import type Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { getClaudeClient, getClaudeClientWithKey } from "@/lib/claude-client";

/**
 * Provider-agnostic wrapper around the agent's "brain". lib/agent.ts and
 * lib/agent-tools-handlers.ts only ever see Anthropic-shaped types
 * (Anthropic.Message, Anthropic.MessageParam, Anthropic.Tool) regardless of
 * which provider actually generated a response — this file is the only
 * place that knows Groq/OpenAI speak a different wire format (OpenAI's
 * Chat Completions API) than Anthropic's Messages API.
 *
 * Groq exposes an OpenAI-compatible endpoint (same `openai` SDK, different
 * baseURL), so "groq" and "openai" share one code path here; only the
 * baseURL/API key differ.
 *
 * Set via env var: LLM_PROVIDER = "anthropic" (default) | "groq" | "openai".
 */

export type LlmProvider = "anthropic" | "groq" | "openai";

/** Per-agent LLM config from Settings — overrides the process-wide env vars for one agent's calls. */
export interface LlmOverride {
  provider: LlmProvider;
  apiKey: string;
}

const DEFAULT_MODEL_BY_PROVIDER: Record<LlmProvider, string> = {
  anthropic: "claude-sonnet-5",
  // Verified against GET https://api.groq.com/openai/v1/models on a real
  // account — Groq's catalog moves fast; "llama-3.3-70b-versatile" (an
  // earlier common default) 404's already. Re-check that endpoint if this
  // one is retired too.
  groq: "openai/gpt-oss-120b",
  openai: "gpt-4o-mini",
};

export function getLlmProvider(): LlmProvider {
  const value = (process.env.LLM_PROVIDER ?? "anthropic").trim().toLowerCase();
  if (value === "anthropic" || value === "groq" || value === "openai") return value;
  throw new Error(`Unsupported LLM_PROVIDER "${value}". Use "anthropic", "groq", or "openai".`);
}

export function getAgentModel(provider: LlmProvider = getLlmProvider()): string {
  return process.env.AGENT_MODEL || DEFAULT_MODEL_BY_PROVIDER[provider];
}

let cachedOpenAiCompatibleClient: { provider: "groq" | "openai"; client: OpenAI } | null = null;

function getOpenAiCompatibleClient(provider: "groq" | "openai"): OpenAI {
  if (cachedOpenAiCompatibleClient?.provider === provider) return cachedOpenAiCompatibleClient.client;

  if (provider === "groq") {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) throw new Error("GROQ_API_KEY is not set. Add it to .env.local (see .env.example).");
    const client = new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" });
    cachedOpenAiCompatibleClient = { provider, client };
    return client;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set. Add it to .env.local (see .env.example).");
  const client = new OpenAI({ apiKey });
  cachedOpenAiCompatibleClient = { provider, client };
  return client;
}

/** Uncached — a per-agent override key shouldn't reuse the shared singleton or clobber it for other agents. */
function buildOpenAiCompatibleClientWithKey(provider: "groq" | "openai", apiKey: string): OpenAI {
  return provider === "groq" ? new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" }) : new OpenAI({ apiKey });
}

export interface AgentCompletionParams {
  system: string;
  messages: Anthropic.MessageParam[];
  tools: Anthropic.Tool[];
}

/**
 * Returns an Anthropic.Message-shaped response no matter which provider
 * generated it. lib/agent.ts's loop reads only `.content` and
 * `.stop_reason` from the result — the other Anthropic.Message fields
 * (`id`, `container`, `usage`, ...) are filled with harmless placeholders
 * when the underlying provider is OpenAI-compatible, since nothing in this
 * codebase reads them.
 */
export async function createAgentCompletion(params: AgentCompletionParams): Promise<Anthropic.Message> {
  const provider = getLlmProvider();
  const model = getAgentModel(provider);

  if (provider === "anthropic") {
    return getClaudeClient().messages.create({
      model,
      max_tokens: 4096,
      system: params.system,
      messages: params.messages,
      tools: params.tools,
    });
  }

  const client = getOpenAiCompatibleClient(provider);
  const completion = await client.chat.completions.create({
    model,
    max_tokens: 4096,
    messages: toOpenAiMessages(params.system, params.messages),
    tools: toOpenAiTools(params.tools),
  });
  return fromOpenAiCompletion(completion, model);
}

export type StreamDelta = { type: "text"; text: string } | { type: "tool_call_start"; name: string };

/**
 * Same contract as createAgentCompletion (returns one Anthropic.Message once
 * the turn is complete) but calls onDelta as text tokens / tool-call names
 * arrive, so a caller can forward them to a live UI. Used by the dashboard's
 * streaming chat (app/api/agent/task/stream); the non-streaming
 * createAgentCompletion above is unchanged and still used by the
 * server-to-server /api/agent/task route.
 */
export async function createAgentCompletionStream(
  params: AgentCompletionParams,
  onDelta: (delta: StreamDelta) => void,
  override?: LlmOverride,
  signal?: AbortSignal
): Promise<Anthropic.Message> {
  const provider = override?.provider ?? getLlmProvider();
  const model = getAgentModel(provider);

  if (provider === "anthropic") {
    const client = override ? getClaudeClientWithKey(override.apiKey) : getClaudeClient();
    const stream = client.messages.stream({
      model,
      max_tokens: 4096,
      system: params.system,
      messages: params.messages,
      tools: params.tools,
    }, { signal });
    stream.on("text", (textDelta) => onDelta({ type: "text", text: textDelta }));
    stream.on("contentBlock", (block) => {
      if (block.type === "tool_use") onDelta({ type: "tool_call_start", name: block.name });
    });
    return stream.finalMessage();
  }

  const client =
    override && override.provider !== "anthropic"
      ? buildOpenAiCompatibleClientWithKey(override.provider, override.apiKey)
      : getOpenAiCompatibleClient(provider);
  const stream = await client.chat.completions.create({
    model,
    max_tokens: 4096,
    messages: toOpenAiMessages(params.system, params.messages),
    tools: toOpenAiTools(params.tools),
    stream: true,
  }, { signal });

  let textContent = "";
  let finishReason: OpenAI.Chat.ChatCompletionChunk.Choice["finish_reason"] = null;
  const toolCallsByIndex = new Map<number, { id: string; name: string; arguments: string }>();
  const announcedIndices = new Set<number>();

  for await (const chunk of stream) {
    const choice = chunk.choices[0];
    if (!choice) continue;

    if (choice.delta?.content) {
      textContent += choice.delta.content;
      onDelta({ type: "text", text: choice.delta.content });
    }

    for (const toolCallDelta of choice.delta?.tool_calls ?? []) {
      const index = toolCallDelta.index;
      const existing = toolCallsByIndex.get(index) ?? { id: "", name: "", arguments: "" };
      if (toolCallDelta.id) existing.id = toolCallDelta.id;
      if (toolCallDelta.function?.name) existing.name += toolCallDelta.function.name;
      if (toolCallDelta.function?.arguments) existing.arguments += toolCallDelta.function.arguments;
      toolCallsByIndex.set(index, existing);
      if (existing.name && !announcedIndices.has(index)) {
        announcedIndices.add(index);
        onDelta({ type: "tool_call_start", name: existing.name });
      }
    }

    if (choice.finish_reason) finishReason = choice.finish_reason;
  }

  const content: Anthropic.ContentBlock[] = [];
  if (textContent) {
    content.push({ type: "text", text: textContent, citations: [] } as unknown as Anthropic.TextBlock);
  }
  for (const toolCall of toolCallsByIndex.values()) {
    let input: unknown = {};
    try {
      input = JSON.parse(toolCall.arguments || "{}");
    } catch {
      input = {};
    }
    content.push({
      type: "tool_use",
      id: toolCall.id,
      name: toolCall.name,
      input,
    } as unknown as Anthropic.ToolUseBlock);
  }

  return {
    id: `stream-${Date.now()}`,
    type: "message",
    role: "assistant",
    model,
    content,
    stop_reason: mapFinishReason(finishReason),
    stop_sequence: null,
    stop_details: null,
    container: null,
    usage: { input_tokens: 0, output_tokens: 0 },
  } as unknown as Anthropic.Message;
}

export function toOpenAiTools(tools: Anthropic.Tool[]): OpenAI.Chat.ChatCompletionTool[] {
  return tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.input_schema as Record<string, unknown>,
    },
  }));
}

/**
 * Converts this app's Anthropic-shaped message history into OpenAI's Chat
 * Completions format. Scoped narrowly to the exact shapes lib/agent.ts
 * actually produces (not a general-purpose Anthropic<->OpenAI converter):
 * the first user message is always a plain string (the task title); every
 * assistant message is always an array of content blocks (a raw copy of a
 * previous response); every subsequent user message is always an array of
 * tool_result blocks (fed back after dispatching tool calls) — each becomes
 * its own separate `role: "tool"` message, since OpenAI ties tool results
 * to `tool_call_id` individually rather than batching them.
 */
export function toOpenAiMessages(
  system: string,
  messages: Anthropic.MessageParam[]
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const converted: OpenAI.Chat.ChatCompletionMessageParam[] = [{ role: "system", content: system }];

  for (const message of messages) {
    if (typeof message.content === "string") {
      converted.push({ role: message.role === "assistant" ? "assistant" : "user", content: message.content });
      continue;
    }

    if (message.role === "assistant") {
      const textParts: string[] = [];
      const toolCalls: OpenAI.Chat.ChatCompletionMessageFunctionToolCall[] = [];
      for (const block of message.content) {
        if (block.type === "text") {
          textParts.push(block.text);
        } else if (block.type === "tool_use") {
          toolCalls.push({
            id: block.id,
            type: "function",
            function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) },
          });
        }
      }
      converted.push({
        role: "assistant",
        content: textParts.length > 0 ? textParts.join("\n") : null,
        tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
      });
      continue;
    }

    // role === "user" with array content: our loop only ever pushes tool_result blocks here.
    for (const block of message.content) {
      if (block.type !== "tool_result") continue;
      const text =
        typeof block.content === "string"
          ? block.content
          : (block.content ?? [])
              .map((part) => (part.type === "text" ? part.text : ""))
              .join("\n");
      converted.push({
        role: "tool",
        tool_call_id: block.tool_use_id,
        content: block.is_error ? `Error: ${text}` : text,
      });
    }
  }

  return converted;
}

export function mapFinishReason(
  reason: OpenAI.Chat.ChatCompletion.Choice["finish_reason"] | null
): Anthropic.Message["stop_reason"] {
  switch (reason) {
    case "tool_calls":
    case "function_call":
      return "tool_use";
    case "length":
      return "max_tokens";
    case "content_filter":
      return "refusal";
    default:
      return "end_turn";
  }
}

export function fromOpenAiCompletion(completion: OpenAI.Chat.ChatCompletion, model: string): Anthropic.Message {
  const choice = completion.choices[0];
  const content: Anthropic.ContentBlock[] = [];

  if (choice.message.content) {
    content.push({ type: "text", text: choice.message.content, citations: [] } as unknown as Anthropic.TextBlock);
  }
  for (const toolCall of choice.message.tool_calls ?? []) {
    if (toolCall.type !== "function") continue;
    let input: unknown = {};
    try {
      input = JSON.parse(toolCall.function.arguments || "{}");
    } catch {
      input = {};
    }
    content.push({
      type: "tool_use",
      id: toolCall.id,
      name: toolCall.function.name,
      input,
    } as unknown as Anthropic.ToolUseBlock);
  }

  return {
    id: completion.id,
    type: "message",
    role: "assistant",
    model,
    content,
    stop_reason: mapFinishReason(choice.finish_reason),
    stop_sequence: null,
    stop_details: null,
    container: null,
    usage: {
      input_tokens: completion.usage?.prompt_tokens ?? 0,
      output_tokens: completion.usage?.completion_tokens ?? 0,
    },
  } as unknown as Anthropic.Message;
}

/** Minimal connectivity check for /api/health — mirrors testClaudeConnection() for whichever provider is configured. */
export async function testLlmConnection(): Promise<{ ok: boolean; provider: LlmProvider; model: string; error?: string }> {
  const provider = getLlmProvider();
  const model = getAgentModel(provider);
  try {
    const message = await createAgentCompletion({
      system: "Reply with exactly: OK",
      messages: [{ role: "user", content: "Reply with exactly: OK" }],
      tools: [],
    });
    const text = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");
    return { ok: text.trim().length > 0, provider, model };
  } catch (error) {
    return { ok: false, provider, model, error: error instanceof Error ? error.message : String(error) };
  }
}
