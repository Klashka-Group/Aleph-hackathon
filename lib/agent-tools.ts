import type Anthropic from "@anthropic-ai/sdk";

/**
 * Tool schemas for AgentPay's autonomous agent.
 *
 * These are Anthropic Messages API tool definitions (`{name, description,
 * input_schema}` — verified against
 * node_modules/@anthropic-ai/sdk/resources/messages/messages.d.ts). The
 * agent loop (M3, lib/agent.ts) passes AGENT_TOOLS as the `tools` param on
 * `messages.create` and dispatches `tool_use` blocks to the handlers in
 * lib/agent-tools-handlers.ts (implemented in M3 alongside the task loop —
 * this file only defines the contract so M1–M4 workstreams can build against
 * a stable shape in parallel).
 */

export const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: "get_wallet_balance",
    description:
      "Returns the agent's current USD₮ (and native gas token) wallet balance. " +
      "Call this before deciding whether a payment is affordable.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "check_policy",
    description:
      "Evaluates a proposed financial action (an x402 payment or a direct " +
      "transfer) against the agent's guardrails (daily limit, per-transaction " +
      "limit, allowed/blocked domains and recipients, approval threshold). " +
      "ALWAYS call this before send_payment — it is enforced deterministically " +
      "in application code and cannot be bypassed by choosing not to call it; " +
      "send_payment will independently re-check policy server-side.",
    input_schema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["x402_payment", "direct_transfer"],
          description: "The kind of financial action being evaluated.",
        },
        amount: {
          type: "string",
          description: "The USD₮ amount as a decimal string, e.g. \"0.03\".",
        },
        recipient: {
          type: "string",
          description: "The recipient wallet address.",
        },
        domain: {
          type: "string",
          description:
            "The domain of the API being paid, if this is an x402_payment (e.g. \"api.example.com\").",
        },
      },
      required: ["action", "amount", "recipient"],
    },
  },
  {
    name: "send_payment",
    description:
      "Sends a real USD₮ payment via WDK to the given recipient. Only call " +
      "this after check_policy returned decision=\"APPROVED\". If the policy " +
      "requires approval, this call will be rejected until a human approves " +
      "it in the dashboard — wait and check the task status instead of retrying " +
      "in a loop.",
    input_schema: {
      type: "object",
      properties: {
        recipient: {
          type: "string",
          description: "The recipient wallet address.",
        },
        amount: {
          type: "string",
          description: "The USD₮ amount as a decimal string, e.g. \"0.03\".",
        },
        reason: {
          type: "string",
          description: "Short human-readable reason for this payment, for the audit log.",
        },
      },
      required: ["recipient", "amount"],
    },
  },
  {
    name: "make_http_request",
    description:
      "Makes an HTTP request to an external API. If the API responds with " +
      "HTTP 402 Payment Required, the response will include a parsed " +
      "`paymentRequired` object ({amount, recipient, reason}) instead of body " +
      "data — evaluate it with check_policy before paying, then call " +
      "send_payment and retry this same request.",
    input_schema: {
      type: "object",
      properties: {
        url: { type: "string", description: "The absolute URL to request." },
        method: {
          type: "string",
          enum: ["GET", "POST", "PUT", "DELETE"],
          description: "HTTP method (default: GET).",
        },
        headers: {
          type: "object",
          description: "Optional request headers.",
        },
        body: {
          type: "string",
          description: "Optional request body (raw string, e.g. JSON-encoded).",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "log_event",
    description:
      "Records an observable event to the audit trail / dashboard activity feed. " +
      "Use this to narrate what you're doing in plain language (e.g. " +
      "\"searching_for_service\", \"api_discovered\") so a non-technical user can " +
      "follow along. Do not log internal reasoning — only concrete actions.",
    input_schema: {
      type: "object",
      properties: {
        eventType: {
          type: "string",
          description: "A short snake_case event type, e.g. \"api_discovered\".",
        },
        details: {
          type: "object",
          description: "Structured details relevant to this event.",
        },
      },
      required: ["eventType"],
    },
  },
  {
    name: "get_task_context",
    description:
      "Returns the current task's description, remaining budget (daily limit " +
      "minus what's already been spent today), and wallet balance. Call this " +
      "at the start of a task and whenever you need to re-check remaining budget.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
];

export type AgentToolName = (typeof AGENT_TOOLS)[number]["name"];
