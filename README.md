# AgentPay

A financial permission layer for autonomous AI agents — built for **Tether WDK
Track 1**. AgentPay gives an AI agent its own WDK-powered USD₮ wallet, a
budget, and deterministic spending guardrails, so it can autonomously pay for
x402-protected APIs (and execute direct transfers) without ever being able to
bypass its policy limits via prompt manipulation.

See [`CONTEXT.md`](./CONTEXT.md) for the full project context (architecture,
schema, demo script) and [`CHECKLIST.md`](./CHECKLIST.md) /
[`GITHUB_ISSUES.md`](./GITHUB_ISSUES.md) for the hackathon work breakdown.

## Status

- [x] **M0 — Project Foundation**: Next.js + TypeScript + Tailwind + shadcn/ui,
      Supabase schema, WDK CLI + SDK wired up, Claude API client + tool schemas.
- [ ] M1 — WDK Wallet Integration
- [ ] M2 — Policy Engine & Guardrails
- [ ] M3 — Agent Runtime
- [ ] M4 — x402 & Payments Integration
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

## Security notes

- Private keys / seed phrases never touch the database — only WDK holds key
  material, in-process, via `lib/wdk-client.ts`.
- Use a dedicated test wallet with limited testnet funds. Never a personal
  wallet with real money.
- All financial operations are validated by a deterministic policy engine in
  application code (M2) — not by the LLM choosing to follow instructions.

## License

Built for a hackathon submission under Tether WDK Track 1.
