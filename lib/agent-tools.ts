import type Anthropic from "@anthropic-ai/sdk";

const TESTNET_SYMBOLS = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"] as const;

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
    name: "get_crypto_price",
    description:
      "Gets public market data from Binance Spot Testnet for an allowlisted symbol. " +
      "This is informational only and is separate from x402 and the WDK wallet.",
    input_schema: {
      type: "object",
      properties: {
        symbol: { type: "string", enum: TESTNET_SYMBOLS },
      },
      required: ["symbol"],
      additionalProperties: false,
    },
  },
  {
    name: "get_testnet_balance",
    description:
      "Reads the current virtual Binance Spot Testnet account balances. " +
      "No real funds are involved.",
    input_schema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "get_testnet_portfolio",
    description:
      "Shows the non-zero virtual Binance Spot Testnet portfolio, including USDT " +
      "and crypto balances. Never represents a Mainnet or real-money portfolio.",
    input_schema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "buy_crypto_testnet",
    description:
      "Executes a MARKET BUY on Binance Spot Testnet using a USDT quote amount. " +
      "The application enforces the Testnet-only policy, symbol allowlist, and " +
      "maximum trade size before submitting the order.",
    input_schema: {
      type: "object",
      properties: {
        symbol: { type: "string", enum: TESTNET_SYMBOLS },
        amountUSDT: { type: "number", exclusiveMinimum: 0 },
      },
      required: ["symbol", "amountUSDT"],
      additionalProperties: false,
    },
  },
  {
    name: "sell_crypto_testnet",
    description:
      "Executes a MARKET SELL on Binance Spot Testnet for an asset quantity. " +
      "The application checks the Testnet balance, symbol filters, policy, and " +
      "maximum estimated USDT value before submitting.",
    input_schema: {
      type: "object",
      properties: {
        symbol: { type: "string", enum: TESTNET_SYMBOLS },
        quantity: { type: "number", exclusiveMinimum: 0 },
      },
      required: ["symbol", "quantity"],
      additionalProperties: false,
    },
  },
  {
    name: "get_testnet_orders",
    description:
      "Reads Binance Spot Testnet open orders, or one order by symbol and orderId. " +
      "When a symbol is supplied without orderId, recent Testnet trades are also returned.",
    input_schema: {
      type: "object",
      properties: {
        symbol: { type: "string", enum: TESTNET_SYMBOLS },
        orderId: { type: "string", pattern: "^[1-9][0-9]*$" },
      },
      additionalProperties: false,
    },
  },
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
      "Sends a real USD₮ payment via WDK to the given recipient. Call this " +
      "after check_policy, whether it returned \"APPROVED\" or " +
      "\"REQUIRES_APPROVAL\" — this tool independently re-validates policy " +
      "server-side regardless. If REQUIRES_APPROVAL, this call does not fail: " +
      "it creates a pending approval and pauses the task until a human " +
      "approves or rejects it in the dashboard. Do not call it again while " +
      "waiting; the task resumes automatically once a decision is made.",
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
