import assert from "node:assert/strict";
import test from "node:test";
import {
  fromOpenAiCompletion,
  getAgentModel,
  getLlmProvider,
  mapFinishReason,
  toOpenAiMessages,
  toOpenAiTools,
} from "../lib/llm-client.ts";
import { AGENT_TOOLS } from "../lib/agent-tools.ts";
import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";

function withEnv(vars: Record<string, string | undefined>, run: () => void): void {
  const previous = new Map(Object.keys(vars).map((key) => [key, process.env[key]]));
  try {
    for (const [key, value] of Object.entries(vars)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("LLM provider: defaults to anthropic, accepts groq/openai, rejects unknown values", () => {
  withEnv({ LLM_PROVIDER: undefined }, () => assert.equal(getLlmProvider(), "anthropic"));
  withEnv({ LLM_PROVIDER: "groq" }, () => assert.equal(getLlmProvider(), "groq"));
  withEnv({ LLM_PROVIDER: "OpenAI" }, () => assert.equal(getLlmProvider(), "openai"));
  withEnv({ LLM_PROVIDER: "gemini" }, () => assert.throws(() => getLlmProvider(), /Unsupported LLM_PROVIDER/));
});

test("LLM model: sensible per-provider default, AGENT_MODEL always wins when set", () => {
  withEnv({ AGENT_MODEL: undefined }, () => {
    assert.equal(getAgentModel("anthropic"), "claude-sonnet-5");
    assert.equal(getAgentModel("groq"), "openai/gpt-oss-120b");
    assert.equal(getAgentModel("openai"), "gpt-4o-mini");
  });
  withEnv({ AGENT_MODEL: "custom-model" }, () => {
    assert.equal(getAgentModel("groq"), "custom-model");
  });
});

test("toOpenAiTools: converts every AGENT_TOOLS entry to OpenAI's function-calling shape", () => {
  const converted = toOpenAiTools(AGENT_TOOLS);
  assert.equal(converted.length, AGENT_TOOLS.length);
  for (const [index, tool] of AGENT_TOOLS.entries()) {
    const openAiTool = converted[index] as OpenAI.Chat.ChatCompletionFunctionTool;
    assert.equal(openAiTool.type, "function");
    assert.equal(openAiTool.function.name, tool.name);
    assert.equal(openAiTool.function.description, tool.description);
    assert.deepEqual(openAiTool.function.parameters, tool.input_schema);
  }
});

test("toOpenAiMessages: converts the exact message shapes lib/agent.ts produces", () => {
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: "Send 0.02 USD₮ to 0xdead" },
    {
      role: "assistant",
      content: [
        { type: "text", text: "I'll check the policy first." } as unknown as Anthropic.ContentBlock,
        {
          type: "tool_use",
          id: "call_1",
          name: "check_policy",
          input: { action: "direct_transfer", amount: "0.02", recipient: "0xdead" },
        } as unknown as Anthropic.ContentBlock,
      ],
    },
    {
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: "call_1", content: '{"decision":"APPROVED"}', is_error: false },
        { type: "tool_result", tool_use_id: "call_2", content: "boom", is_error: true },
      ],
    },
  ];

  const converted = toOpenAiMessages("You are AgentPay.", messages);

  assert.equal(converted.length, 5);
  assert.deepEqual(converted[0], { role: "system", content: "You are AgentPay." });
  assert.deepEqual(converted[1], { role: "user", content: "Send 0.02 USD₮ to 0xdead" });

  const assistantMessage = converted[2] as OpenAI.Chat.ChatCompletionAssistantMessageParam;
  assert.equal(assistantMessage.role, "assistant");
  assert.equal(assistantMessage.content, "I'll check the policy first.");
  assert.equal(assistantMessage.tool_calls?.length, 1);
  const toolCall = assistantMessage.tool_calls?.[0] as OpenAI.Chat.ChatCompletionMessageFunctionToolCall;
  assert.equal(toolCall.id, "call_1");
  assert.equal(toolCall.function.name, "check_policy");
  assert.deepEqual(
    JSON.parse(toolCall.function.arguments ?? "{}"),
    { action: "direct_transfer", amount: "0.02", recipient: "0xdead" }
  );

  const toolMessage1 = converted[3] as OpenAI.Chat.ChatCompletionToolMessageParam;
  assert.deepEqual(toolMessage1, { role: "tool", tool_call_id: "call_1", content: '{"decision":"APPROVED"}' });

  const toolMessage2 = converted[4] as OpenAI.Chat.ChatCompletionToolMessageParam;
  assert.deepEqual(toolMessage2, { role: "tool", tool_call_id: "call_2", content: "Error: boom" });
});

test("mapFinishReason: maps OpenAI finish reasons to Anthropic stop_reason", () => {
  assert.equal(mapFinishReason("tool_calls"), "tool_use");
  assert.equal(mapFinishReason("function_call"), "tool_use");
  assert.equal(mapFinishReason("length"), "max_tokens");
  assert.equal(mapFinishReason("content_filter"), "refusal");
  assert.equal(mapFinishReason("stop"), "end_turn");
});

test("fromOpenAiCompletion: converts a tool-call response into an Anthropic.Message-shaped object", () => {
  const completion = {
    id: "chatcmpl-abc",
    object: "chat.completion",
    created: 0,
    model: "openai/gpt-oss-120b",
    choices: [
      {
        index: 0,
        finish_reason: "tool_calls",
        logprobs: null,
        message: {
          role: "assistant",
          content: null,
          refusal: null,
          tool_calls: [
            {
              id: "call_9",
              type: "function",
              function: { name: "get_wallet_balance", arguments: "{}" },
            },
          ],
        },
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  } as unknown as OpenAI.Chat.ChatCompletion;

  const message = fromOpenAiCompletion(completion, "openai/gpt-oss-120b");

  assert.equal(message.role, "assistant");
  assert.equal(message.stop_reason, "tool_use");
  assert.equal(message.content.length, 1);
  const toolUse = message.content[0] as unknown as { type: string; id: string; name: string; input: unknown };
  assert.equal(toolUse.type, "tool_use");
  assert.equal(toolUse.id, "call_9");
  assert.equal(toolUse.name, "get_wallet_balance");
  assert.deepEqual(toolUse.input, {});
});

test("fromOpenAiCompletion: a plain text response has no tool_use blocks and stop_reason end_turn", () => {
  const completion = {
    id: "chatcmpl-def",
    object: "chat.completion",
    created: 0,
    model: "gpt-4o-mini",
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        logprobs: null,
        message: { role: "assistant", content: "All done.", refusal: null },
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  } as unknown as OpenAI.Chat.ChatCompletion;

  const message = fromOpenAiCompletion(completion, "gpt-4o-mini");
  assert.equal(message.stop_reason, "end_turn");
  assert.equal(message.content.length, 1);
  assert.equal((message.content[0] as unknown as { type: string }).type, "text");
  assert.equal((message.content[0] as unknown as { text: string }).text, "All done.");
});
