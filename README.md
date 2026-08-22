# AgentPay

A financial permission layer for autonomous AI agents — built for **Tether WDK
Track 1**. AgentPay gives an AI agent its own WDK-powered USD₮ wallet, a
budget, and deterministic spending guardrails, so it can autonomously pay for
x402-protected APIs (and execute direct transfers) without ever being able to
bypass its policy limits via prompt manipulation.

See [`INFO/CONTEXT.md`](./INFO/CONTEXT.md) for the full project context
(architecture, schema, demo script) and [`INFO/CHECKLIST.md`](./INFO/CHECKLIST.md)
/ [`INFO/GITHUB_ISSUES.md`](./INFO/GITHUB_ISSUES.md) for the hackathon work breakdown.

## Status

- [x] **M0 — Project Foundation**: Next.js + TypeScript + Tailwind + shadcn/ui,
      Supabase schema, WDK CLI + SDK wired up, Claude API client + tool schemas.
- [x] **M1 — WDK Wallet Integration**: WDK wallet connection, cached USD₮
      balance, audited transfer history, and confirmed testnet transfers.
- [x] **M2 — Policy Engine & Guardrails**: domain + recipient allow/block
      lists, per-tx/daily/approval-threshold checks, guardrails CRUD, and a
      full human-approval workflow (pending → approve/reject → on-chain
      execution).
- [x] **M3 — Agent Runtime**: Claude-driven task loop, all 6 tools wired to
      real wallet/policy/x402 logic, transparent x402 pay-and-retry.
- [x] **M4 — x402 & Payments Integration**: HTTP 402 handling, payment
      verification + single-use retry, demo paid-data endpoint.
- [ ] M5 — Dashboard & Frontend
- [ ] M6 — End-to-End Integration
- [ ] M7 — Demo & Submission

## Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui |
| Backend | Next.js API routes, Node.js ≥ 22.18.0 |
| Agent | Claude API (`@anthropic-ai/sdk`), tool calling, autonomous task loop |
| Wallet | `@tetherto/wdk`, `@tetherto/wdk-cli` (bundles `wdk-mcp`) |
| Payments | x402 protocol, USD₮ |
| Database | Supabase (PostgreSQL) — app metadata only, never key material |

## WDK packages & versions

```
@tetherto/wdk       1.0.0-beta.16   — core SDK, used in-process by lib/wdk-client.ts
@tetherto/wdk-cli   1.0.0-beta.3    — wallet creation/inspection + bundled wdk-mcp server
```

Both are required by the Tether WDK Track 1 rules and both are genuinely
exercised — see `wallet-config/README.md` for why each one is used where.

## Setup (from a clean clone)

### 1. Prerequisites

- Node.js **≥ 22.18.0** — check with `node --version`
- A [Supabase](https://supabase.com) project (free tier is fine)
- An [Anthropic API key](https://console.anthropic.com/settings/keys)

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — from your Supabase
  project's Settings → API
- `ANTHROPIC_API_KEY` — from console.anthropic.com
- `WDK_WALLET_SEED`, `WALLET_ADDRESS`, `RPC_URL`, `USDT_CONTRACT_ADDRESS` —
  see [`wallet-config/README.md`](./wallet-config/README.md) for the full
  walkthrough (create a **test-only** wallet with the WDK CLI, fund it from a
  testnet faucet, never use a wallet holding real funds)

### 4. Set up the database

In the Supabase SQL editor, run:

```
supabase/schema.sql
```

Optionally seed a demo agent:

```
supabase/seed.sql
```

### 5. Create & fund the WDK test wallet

```bash
npm run wallet:create     # npx wdk wallet create --name agentpay-test --words 24
npm run wallet:unlock     # npx wdk wallet unlock --name agentpay-test --ttl 0
npx wdk wallet export --name agentpay-test   # copy the seed into WDK_WALLET_SEED
npm run wallet:address    # get the address to fund from a testnet faucet
npm run wallet:balance    # verify funds arrived
```

Full details, including registering a mock USD₮ token on your chosen testnet,
are in [`wallet-config/README.md`](./wallet-config/README.md).

### 6. Run it

```bash
npm run dev
```

Visit http://localhost:3000, and check foundation wiring at
http://localhost:3000/api/health — it exercises Claude, Supabase, and WDK with
real calls and reports which pieces are (mis)configured.

### 7. Other useful commands

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm run build       # production build
```

## Network & token details

- **Network:** Ethereum Sepolia testnet — wdk-cli network id `sepolia`
  (confirmed via `npx wdk network list --testnet`). Configurable via
  `NETWORK` / `RPC_URL` in `.env.local`.
- **Token:** USD₮, using WDK's own built-in Sepolia testnet USDT registration
  (confirmed via `npx wdk token info --network sepolia --token usdt --json`):
  contract `0xd077A400968890Eacc75cdc901F0356c943e4fDb`, 6 decimals. No mock
  token deployment was needed. If the team deploys a different mock for the
  demo instead, update `USDT_CONTRACT_ADDRESS` here and in `.env.example`.

## WDK wallet integration

AgentPay uses WDK directly for every wallet action; the application never
derives or stores a private key itself. All operations use a **test-only
Sepolia** wallet and USD₮ ERC-20 token configured in `.env.local`.

| Capability | Implementation | WDK method |
|---|---|---|
| Initialize and connect | [`lib/wdk-client.ts:81`](./lib/wdk-client.ts#L81), [`:94`](./lib/wdk-client.ts#L94) | `new WDK(seed).registerWallet(...)`, `getAccount(...)` |
| Address / network metadata | [`lib/wallet.ts:93`](./lib/wallet.ts#L93) | `account.getAddress()` |
| USD₮ balance | [`lib/wallet.ts:114`](./lib/wallet.ts#L114) | `account.getTokenBalance(tokenAddress)` |
| Send USD₮ | [`lib/wallet.ts:170`](./lib/wallet.ts#L170) | `account.transfer({ token, recipient, amount })` |
| Confirm transfer | [`lib/wallet.ts:170`](./lib/wallet.ts#L170) | `account.waitForTransaction(hash, { target, timeout })` |

The balance read retries transient RPC errors three times and is cached for
7.5 seconds. Supplying an `agentId` logs a `balance_checked` audit event.
Transfers validate the EVM recipient, USD₮ decimal precision and available
balance; a `PENDING` database record is created before broadcasting, the hash
is saved as soon as WDK returns it, and WDK polls for confirmed finality for a
maximum of 30 seconds. The record is then marked `SUCCESS` or `FAILED`.

### API routes

All routes are server-side Node.js route handlers; do not call WDK from the
browser or expose `WDK_WALLET_SEED`.

Every route below is private by default — they're the agent runtime's own
trusted tools, not public endpoints. Set a high-entropy `INTERNAL_API_KEY` in
the server environment and provide it only from trusted backend callers as
`X-AgentPay-Internal-Key`; a missing or incorrect key is rejected. This is not
a browser session credential and must never be exposed in frontend code. The
one deliberate exception is `GET /api/paid-data`, which must stay
unauthenticated — it plays the role of the external, unrelated merchant API
the agent is paying, so it's the one thing the agent's own key should *not*
unlock.

```text
GET  /api/wallet?agentId=<uuid>                 # wallet metadata + cached USD₮ balance
GET  /api/wallet/transactions?agentId=<uuid>    # latest 50 transfers, newest first
POST /api/wallet/transfer                       # sends and confirms a direct USD₮ payment

GET  /api/guardrails?agentId=<uuid>             # current guardrails + today's spending
PATCH /api/guardrails?agentId=<uuid>            # partial guardrail update

GET  /api/approvals?agentId=&status=            # list approvals (default status=PENDING)
POST /api/approvals/[id]/approve                # approve; executes the WDK transfer
POST /api/approvals/[id]/reject                 # reject; no on-chain call is made

POST /api/agent/task                            # create + synchronously run a task to completion/pause/failure
GET  /api/agent/status?agentId=<uuid>           # agent state, latest task, pending approvals, recent activity

POST /api/x402-request                          # agent's HTTP tool; turns an upstream 402 into a stored requirement
POST /api/x402-retry                            # verifies a payment and replays the original request once
POST /api/x402-demo                             # reset demo state; mint a mock proof only when DEMO_MODE=true
POST /api/paid-data/reset                       # convenience reset for the demo paid-data endpoint
GET  /api/paid-data                             # public — simulates the external paid merchant API
```

Example transfer body:

```json
{
  "agentId": "your-agent-uuid",
  "recipient": "0x1234567890123456789012345678901234567890",
  "amount": "0.03"
}
```

Example task body:

```json
{ "agentId": "your-agent-uuid", "title": "Research ETH market activity. Your task budget is $0.50." }
```

The transaction-history endpoint reads AgentPay's `transactions` audit table,
so it remains available even when an external chain indexer is not configured.
It returns an empty array for an agent with no payments.

WDK references: [Core SDK documentation](https://docs.wdk.tether.io/sdk/core-module),
[EVM wallet documentation](https://docs.wdk.tether.io/sdk/wallet-modules/wallet-evm),
and the [WDK CLI guide](https://docs.wdk.tether.io/cli/guides/get-started/).

### Agent runtime

`lib/agent.ts`'s `runAgentTask(taskId)` loads the task + agent, builds the
system prompt (`lib/system-prompt.ts`) with the agent's real daily budget and
approval threshold, then calls Claude with the 6 tools from
`lib/agent-tools.ts` in a loop (50-iteration cap), dispatching each tool call
via `lib/agent-tools-handlers.ts` to the real wallet/policy/x402 modules.

- `check_policy` re-evaluates the (now domain-aware) policy engine and logs
  `policy_evaluation_started`/`policy_approved`/`policy_rejected`/
  `policy_requires_approval` events.
- `send_payment` calls `sendUsdtPayment` — on `AWAITING_APPROVAL` it does not
  fail the task; it stops the loop cleanly (the agent's status was already
  flipped by `lib/wallet.ts`) and returns `{outcome:"AWAITING_APPROVAL", ...}`.
  A later call to `/api/agent/task` after the approval is decided starts a
  fresh loop for a new task — there is no automatic mid-conversation resume
  in this MVP (out of scope; see M6).
- `make_http_request` **transparently retries** a paid x402 request: it
  tracks pending unpaid requirements per URL in-memory for the task's
  lifetime, and when the model calls it again for the same URL, checks
  whether a matching `SUCCESS` payment now exists and — if so — verifies +
  replays the original request via `lib/x402/service.ts`'s `retryX402Payment`
  automatically. The model never sees a requirement ID or transaction hash;
  it just calls `make_http_request` again, exactly as `lib/system-prompt.ts`
  instructs.

Any unexpected failure anywhere in the loop (a Claude API error the bounded
retry couldn't recover, a tool-glue bug, etc.) is caught by one outer
try/catch that marks the task `FAILED`, the agent `ERROR`, and logs
`task_failed` — a task can never end up stuck `RUNNING` with no audit trail.

## Security controls

- Financial, health, x402, guardrails, approvals, and agent routes all fail
  closed, use constant-time internal-key comparison, reject cross-origin
  write requests, restrict JSON body size and reject unknown request fields.
  `GET /api/paid-data` is the sole intentional exception — it plays the
  external merchant, not an AgentPay-trusted caller.
- A human's approval decision is immutable and distinct from execution
  outcome: rejecting a payment never touches the chain; approving one
  re-checks the daily budget (not recipient/domain/per-tx — those were the
  human's call) before broadcasting, and `decideApproval` is double-click-safe
  (an already-decided approval returns 409, not a second execution).
- Transfers validate identifiers and monetary strings, then re-read policy,
  recipient restrictions, per-payment cap, daily spending and balance directly
  before WDK is invoked. A missing or ambiguous policy denies payment. A
  single in-process lock serializes payments across the whole wallet (not
  per-agent) since every agent row shares one physical WDK account — this
  avoids two concurrent transfers racing the same on-chain balance/nonce.
- `/api/x402-request` resolves the target host's DNS and rejects
  localhost/private/link-local/multicast destinations and URLs containing
  credentials before fetching, to stop the agent's HTTP tool from being used
  as an SSRF vector against internal infrastructure.
- Responses containing wallet/health data are `no-store`; error responses do
  not disclose configuration, RPC or database details. Browser security headers
  include CSP, frame denial, MIME sniffing prevention, referrer restrictions and
  a restrictive permissions policy.
- Rate limiting is in-process for the hackathon runtime (15-30 reads/writes
  per minute depending on route, 5 wallet-transfer attempts/minute, per
  client). Production multi-instance deployment needs a shared edge/datastore
  limiter.

## Security notes

- Private keys / seed phrases never touch the database — only WDK holds key
  material, in-process, via `lib/wdk-client.ts`.
- Use a dedicated test wallet with limited testnet funds. Never a personal
  wallet with real money.
- All financial operations are validated by a deterministic policy engine in
  application code (M2) — not by the LLM choosing to follow instructions.

## License

Built for a hackathon submission under Tether WDK Track 1.
