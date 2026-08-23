import type Anthropic from "@anthropic-ai/sdk";

const TESTNET_SYMBOLS = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"] as const;
const THRESHOLD_SCHEMA = {
  type: "object",
  properties: {
    value: { type: "number", exclusiveMinimum: 0 },
    unit: { type: "string", enum: ["PERCENT", "RATIO"] },
  },
  required: ["value", "unit"],
  additionalProperties: false,
} as const;

/**
 * Tool schemas for KAI's autonomous agent.
 *
 * These are Anthropic Messages API tool definitions (`{name, description,
 * input_schema}` — verified against
 * node_modules/@anthropic-ai/sdk/resources/messages/messages.d.ts). The
 * agent loop (lib/agent.ts) passes AGENT_TOOLS as the `tools` param on
 * `messages.create` and dispatches `tool_use` blocks to the handlers in
 * lib/agent-tools-handlers.ts.
 *
 * Descriptions are kept terse on purpose — every tool here is sent on every
 * LLM call, and the shared demo LLM key (Groq free tier) has an 8,000
 * token-per-request cap. Trim new tools/fields the same way: one sentence,
 * only the behavior a model would otherwise get wrong.
 */

export const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: "get_crypto_price",
    description: "Public Binance Spot Testnet price for an allowlisted symbol. Informational, separate from x402/WDK.",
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
    description: "Virtual Binance Spot Testnet account balances. No real funds.",
    input_schema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "get_testnet_portfolio",
    description: "Non-zero virtual Binance Spot Testnet portfolio (USDT + crypto). Never real money.",
    input_schema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "buy_crypto_testnet",
    description: "MARKET BUY on Binance Spot Testnet using a USDT amount. Server enforces Testnet-only, allowlist, max size.",
    input_schema: {
      type: "object",
      properties: {
        symbol: { type: "string", enum: TESTNET_SYMBOLS },
        amountUSDT: { type: "number", exclusiveMinimum: 0 },
        stopLoss: THRESHOLD_SCHEMA,
        takeProfit: THRESHOLD_SCHEMA,
      },
      required: ["symbol", "amountUSDT"],
      additionalProperties: false,
    },
  },
  {
    name: "sell_crypto_testnet",
    description: "MARKET SELL on Binance Spot Testnet for a quantity. Server checks balance, filters, policy, max value.",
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
    description: "Binance Testnet open orders, or one order by symbol+orderId. Symbol alone also returns recent trades.",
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
    name: "save_trading_preferences",
    description:
      "Saves default stop-loss/take-profit % and/or free-form notes so you don't ask again. Call after the " +
      "user answers your onboarding questions, or whenever they want to change something.",
    input_schema: {
      type: "object",
      properties: {
        stopLoss: THRESHOLD_SCHEMA,
        takeProfit: THRESHOLD_SCHEMA,
        symbols: {
          type: "array",
          items: { type: "string", enum: TESTNET_SYMBOLS },
        },
        notes: {
          type: "string",
          description: "Optional short summary of anything else important. Omit to leave unchanged.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "set_stop_loss_take_profit",
    description:
      "Creates a stop-loss/take-profit watch on a filled Testnet BUY. Entry price/quantity come from Binance's " +
      "own order record, not your input. Runs unattended and auto-sells the full position on trigger.",
    input_schema: {
      type: "object",
      properties: {
        symbol: { type: "string", enum: TESTNET_SYMBOLS },
        orderId: { type: "string", pattern: "^[1-9][0-9]*$", description: "orderId from buy_crypto_testnet." },
        stopLoss: THRESHOLD_SCHEMA,
        takeProfit: THRESHOLD_SCHEMA,
      },
      required: ["symbol", "orderId"],
      additionalProperties: false,
    },
  },
  {
    name: "cancel_position_watch",
    description: "Cancels an OPEN stop-loss/take-profit watch without selling.",
    input_schema: {
      type: "object",
      properties: {
        watchId: { type: "string" },
      },
      required: ["watchId"],
      additionalProperties: false,
    },
  },
  {
    name: "get_position_watches",
    description: "Lists this agent's stop-loss/take-profit watches (open + closed) with status.",
    input_schema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "get_market_overview",
    description: "24h change/high/low/volume for one or more symbols in one call — prefer over repeated get_crypto_price.",
    input_schema: {
      type: "object",
      properties: {
        symbols: {
          type: "array",
          items: { type: "string", enum: TESTNET_SYMBOLS },
          description: "Defaults to all allowlisted symbols if omitted.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_wallet_balance",
    description: "Agent's current USD₮ (+ gas token) balance. Check before deciding if a payment is affordable.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "check_policy",
    description:
      "Checks a payment/transfer against guardrails (limits, allow/blocklists, approval threshold). ALWAYS call " +
      "before send_payment — it's enforced server-side either way; send_payment re-checks regardless.",
    input_schema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["x402_payment", "direct_transfer"],
          description: "Kind of financial action.",
        },
        amount: {
          type: "string",
          description: "USD₮ amount as a decimal string, e.g. \"0.03\".",
        },
        recipient: {
          type: "string",
          description: "Recipient wallet address.",
        },
        domain: {
          type: "string",
          description: "API domain for x402_payment (e.g. \"api.example.com\").",
        },
      },
      required: ["action", "amount", "recipient"],
    },
  },
  {
    name: "send_payment",
    description:
      "Sends real USD₮ via WDK. Call after check_policy regardless of its result — re-validates server-side. " +
      "If REQUIRES_APPROVAL, this creates a pending approval and pauses the task until a human decides; " +
      "don't retry, it resumes automatically.",
    input_schema: {
      type: "object",
      properties: {
        recipient: {
          type: "string",
          description: "Recipient wallet address.",
        },
        amount: {
          type: "string",
          description: "USD₮ amount as a decimal string, e.g. \"0.03\".",
        },
        reason: {
          type: "string",
          description: "Short reason for the audit log.",
        },
      },
      required: ["recipient", "amount"],
    },
  },
  {
    name: "make_http_request",
    description:
      "HTTP request to an external API. A 402 reply returns a parsed paymentRequired object ({amount, " +
      "recipient, reason}) instead of data — check_policy it, send_payment, then retry this same call.",
    input_schema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Absolute URL to request." },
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
          description: "Optional request body (raw string).",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "log_event",
    description: "Logs an observable action to the audit trail/activity feed, in plain language. No private reasoning.",
    input_schema: {
      type: "object",
      properties: {
        eventType: {
          type: "string",
          description: "Short snake_case event type, e.g. \"api_discovered\".",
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
    description: "Current task, remaining daily budget, wallet balance. Call at task start or to recheck budget.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
];

export type AgentToolName = (typeof AGENT_TOOLS)[number]["name"];
