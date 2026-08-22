# AgentPay

AgentPay is a financial permission layer for autonomous AI agents, built for
the **Tether WDK Track 1** hackathon. It gives an agent a testnet USD₮ wallet,
deterministic spending controls, an auditable transaction trail, and the
ability to discover and pay for x402-protected APIs.

Public repository:
[github.com/Klashka-Group/Aleph-hackathon](https://github.com/Klashka-Group/Aleph-hackathon).

## What we built

AgentPay combines:

- a WDK-backed EVM wallet initialized from a dedicated test seed;
- USD₮ balance retrieval, transfers, confirmation polling, and transaction history;
- backend-enforced payment policy checks before every transfer;
- x402 HTTP 402 discovery, requirement parsing, payment verification,
  one-time request replay, and audit logging;
- demo endpoints for a small approved payment ($0.03) and a large
  policy-rejected payment ($0.80);
- a Next.js dashboard and Supabase metadata/audit storage.

Wallet keys never go into Supabase. WDK owns the seed in the server process,
while Supabase stores agents, tasks, policies, events, approvals, and
transaction metadata.

Project context and acceptance criteria are in
[INFO/CONTEXT.md](./INFO/CONTEXT.md),
[INFO/CHECKLIST.md](./INFO/CHECKLIST.md), and
[INFO/GITHUB_ISSUES.md](./INFO/GITHUB_ISSUES.md).

## WDK integration permalinks

These links are pinned to immutable commit
[dc1eb83](https://github.com/Klashka-Group/Aleph-hackathon/commit/dc1eb83f4ea375d12faa88766cac5d0665535550),
so their line numbers do not move.

| Integration | Direct permalink |
|---|---|
| WDK and EVM wallet-manager imports | [lib/wdk-client.ts lines 1–2](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wdk-client.ts#L1-L2) |
| Seed and RPC validation | [lib/wdk-client.ts lines 39–59](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wdk-client.ts#L39-L59) |
| WDK creation and registerWallet | [lib/wdk-client.ts lines 68–86](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wdk-client.ts#L68-L86) |
| EVM account retrieval | [lib/wdk-client.ts lines 88–95](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wdk-client.ts#L88-L95) |
| Key-material disposal | [lib/wdk-client.ts lines 97–104](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wdk-client.ts#L97-L104) |
| USD₮ base-unit conversion | [lib/wdk-client.ts lines 106–123](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wdk-client.ts#L106-L123) |
| Wallet connection and address | [lib/wallet.ts lines 94–113](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wallet.ts#L94-L113) |
| WDK ERC-20 USD₮ balance retrieval | [lib/wallet.ts lines 115–153](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wallet.ts#L115-L153) |
| Audited transaction history | [lib/wallet.ts lines 155–166](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wallet.ts#L155-L166) |
| Policy check and WDK USD₮ transfer | [lib/wallet.ts lines 168–221](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wallet.ts#L168-L221) |
| WDK confirmation and audit update | [lib/wallet.ts lines 222–264](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/lib/wallet.ts#L222-L264) |
| Wallet/balance API | [app/api/wallet/route.ts lines 7–21](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/app/api/wallet/route.ts#L7-L21) |
| Transfer API | [app/api/wallet/transfer/route.ts lines 7–40](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/app/api/wallet/transfer/route.ts#L7-L40) |
| Transaction-history API | [app/api/wallet/transactions/route.ts lines 7–20](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/app/api/wallet/transactions/route.ts#L7-L20) |
| WDK CLI wallet creation/export | [wallet-config/README.md lines 29–61](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/wallet-config/README.md#L29-L61) |
| Sepolia and USD₮ configuration | [wallet-config/README.md lines 63–98](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/wallet-config/README.md#L63-L98) |

## WDK packages and installed versions

Exact versions are taken from package-lock.json.

| Package | Version | How AgentPay uses it |
|---|---:|---|
| **@tetherto/wdk** | **1.0.0-beta.16** | Core in-process SDK: seed validation, wallet registration, accounts, transfers, balances, and confirmations |
| **@tetherto/wdk-wallet-evm** | **1.0.0-beta.11** | EVM wallet manager registered with WDK for Ethereum Sepolia |
| **@tetherto/wdk-cli** | **1.0.0-beta.3** | Creates, exports, unlocks, inspects, and funds the demo wallet; also bundles optional wdk-mcp tooling |

See the declarations in
[package.json lines 21–23](https://github.com/Klashka-Group/Aleph-hackathon/blob/dc1eb83f4ea375d12faa88766cac5d0665535550/package.json#L21-L23).

## Network and token details

| Setting | Demo value |
|---|---|
| Chain | Ethereum Sepolia testnet |
| Chain ID | **11155111** |
| WDK/CLI network | **sepolia** |
| x402 CAIP-2 network | **eip155:11155111** |
| Gas token | Sepolia ETH |
| Payment token | USD₮ / USDT, ERC-20, 6 decimals |
| USD₮ contract | **0xd077A400968890Eacc75cdc901F0356c943e4fDb** |
| Default RPC | **https://sepolia.drpc.org** |

We did **not** deploy a mock USD₮. The demo uses the Sepolia USDT registration
exposed by WDK CLI. Verify it with:

~~~bash
npx wdk token info --network sepolia --token usdt --json
~~~

This build uses a standard EOA through WalletManagerEvm and direct JSON-RPC.
It does **not** use ERC-4337:

- BUNDLER_URL: not used;
- PAYMASTER_URL: not used;
- bundler/paymaster contract addresses: not applicable.

## Setup from a clean clone

### 1. Prerequisites

- Git
- Node.js **22.18.0 or newer**
- npm
- A Supabase project
- An Anthropic API key
- Sepolia ETH and Sepolia USD₮ for the test wallet

Never use a seed phrase connected to real funds.

### 2. Clone and install exact dependencies

~~~bash
git clone https://github.com/Klashka-Group/Aleph-hackathon.git
cd Aleph-hackathon
npm ci
~~~

### 3. Create the local environment file

macOS/Linux:

~~~bash
cp .env.example .env.local
~~~

Windows PowerShell:

~~~powershell
Copy-Item .env.example .env.local
~~~

Required configuration:

| Variable | Required | Purpose |
|---|---:|---|
| SUPABASE_URL | Yes | Supabase project URL |
| SUPABASE_SECRET_KEY | Yes | Server-only Supabase secret/service-role credential |
| ANTHROPIC_API_KEY | Yes | Claude API access |
| WDK_WALLET_SEED | Yes | Dedicated test-only BIP-39 seed used by WDK |
| WALLET_ADDRESS | Yes | Address displayed and funded for the demo |
| NETWORK | Yes | sepolia |
| RPC_URL | Yes | Ethereum Sepolia JSON-RPC endpoint |
| USDT_CONTRACT_ADDRESS | Yes | Sepolia USD₮ contract shown above |
| USDT_DECIMALS | Yes | 6 |
| INTERNAL_API_KEY | Yes | Server key sent as x-agentpay-internal-key to financial routes |
| X402_PAYMENT_RECIPIENT | x402 demo | Testnet address receiving demo payments |
| X402_NETWORK | x402 demo | eip155:11155111 |
| DEMO_MODE | Optional | Enables explicit local mock-payment confirmation when true |
| WDK_INDEXER_BASE_URL | Optional | Only for WDK CLI/indexer history |
| WDK_INDEXER_API_KEY | Optional | Indexer credential |

Legacy Supabase names NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
are also supported. Keep secrets only in the git-ignored .env.local file.

### 4. Create and fund the WDK test wallet

~~~bash
npm run wallet:create
npm run wallet:unlock
npx wdk wallet export --name agentpay-test
npm run wallet:address
~~~

Copy the exported seed into WDK_WALLET_SEED. Fund the reported address with
Sepolia ETH for gas and Sepolia USD₮, then verify:

~~~bash
npx wdk get balance --network sepolia --wallet agentpay-test --json
npx wdk get balance --network sepolia --token usdt --wallet agentpay-test --json
~~~

See [wallet-config/README.md](./wallet-config/README.md) for the complete,
testnet-only wallet walkthrough.

### 5. Create the database

Run these files in the Supabase SQL editor, in order:

1. supabase/schema.sql
2. supabase/migrations/20260822203000_x402_support.sql
3. Optional demo data: supabase/seed.sql

### 6. Run and verify

~~~bash
npm run dev
~~~

Open [http://localhost:3000](http://localhost:3000). Check the foundation at
[http://localhost:3000/api/health](http://localhost:3000/api/health).

~~~bash
npm test
npm run typecheck
npm run lint
npm run build
~~~

## Wallet and x402 API

All wallet and x402 routes are private server-side tools and require the
x-agentpay-internal-key header. The deliberate exception is GET /api/paid-data:
it represents the external merchant API that returns HTTP 402, so the agent's
internal credential must not unlock it.

~~~text
GET  /api/wallet?agentId=<uuid>                 # wallet metadata + cached USD₮ balance
GET  /api/wallet/transactions?agentId=<uuid>    # latest 50 audited transfers
POST /api/wallet/transfer                       # policy-checked USD₮ transfer
POST /api/x402-request                          # discovers and stores an upstream 402
POST /api/x402-retry                            # verifies payment and replays once
POST /api/x402-demo                             # resets/runs the demonstration scenario
POST /api/paid-data/reset                       # resets the simulated merchant
GET  /api/paid-data                             # public simulated paid merchant API
~~~

Example wallet calls:

~~~bash
curl "http://localhost:3000/api/wallet?agentId=AGENT_UUID" \
  -H "x-agentpay-internal-key: YOUR_INTERNAL_API_KEY"

curl -X POST "http://localhost:3000/api/wallet/transfer" \
  -H "content-type: application/json" \
  -H "x-agentpay-internal-key: YOUR_INTERNAL_API_KEY" \
  -d '{"agentId":"AGENT_UUID","recipient":"0x...","amount":"0.03","type":"x402_payment"}'
~~~

## Security notes

- Use a dedicated wallet with testnet funds only. Never commit .env.local,
  seed phrases, private keys, Supabase secrets, or internal API keys.
- WDK key material stays in server memory and is explicitly disposed through
  the wrapper; it is never persisted in Supabase.
- Financial and x402 routes fail closed, compare the internal key in constant
  time, reject cross-origin writes, limit JSON body size, reject unknown
  fields, and return no-store responses for sensitive data.
- Transfers validate identifiers and monetary strings, then re-read recipient
  restrictions, policy limits, daily spending, and balance immediately before
  WDK is invoked. A missing or ambiguous policy denies payment.
- A process-wide wallet lock serializes transfers because all agent records
  share one physical WDK account, preventing concurrent nonce/balance races.
- The x402 HTTP tool resolves target DNS and blocks credentials plus localhost,
  private, link-local, and multicast destinations to mitigate SSRF.
- x402 retries bind a proof to the expected amount, token, recipient, and
  network; each confirmed payment can unlock only one replay.
- Rate limiting is in-process for this hackathon runtime. A multi-instance
  production deployment should use a shared edge or datastore limiter.

WDK references: [Core SDK documentation](https://docs.wdk.tether.io/sdk/core-module),
[EVM wallet documentation](https://docs.wdk.tether.io/sdk/wallet-modules/wallet-evm),
and the [WDK CLI guide](https://docs.wdk.tether.io/cli/guides/get-started/).

## License

Built for the Tether WDK Track 1 hackathon.
