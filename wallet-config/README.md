# WDK CLI — Wallet Setup

This project uses **`@tetherto/wdk-cli`** (Tether WDK Track 1 requirement) as the
operator tool for creating and inspecting the hackathon test wallet, and
**`@tetherto/wdk`** (the core SDK) as the runtime dependency our Next.js backend
calls directly to execute payments (see `lib/wdk-client.ts` and `lib/wallet.ts`).

Both packages are "core" to AgentPay:

- `@tetherto/wdk-cli` — used to create/unlock the test wallet, inspect balances
  during development (`wdk get balance --json`), and as the basis for the
  bundled MCP server (`wdk-mcp`) that can expose the same wallet to MCP clients
  like Claude Desktop or Claude Code.
- `@tetherto/wdk` — used programmatically inside the Next.js API routes so the
  autonomous agent's payments run in-process, without depending on a
  long-lived daemon connection between requests.

## 1. Requirements

- Node.js **>= 22.18.0** (this repo pins this in `package.json` → `engines`)
- A funded **testnet** wallet only. Never use a wallet holding real funds.

Check your Node version:

```bash
node --version
```

## 2. Create a test wallet (via the CLI)

The CLI stores wallets encrypted at rest under
`~/.config/wdk-cli/wallets/<name>/seed.enc`. Passphrase prompts are
interactive by default; set `WDK_PASSPHRASE` to automate this in CI/scripts.

```bash
# Create a 24-word test wallet dedicated to this hackathon
npx wdk wallet create --name agentpay-test --words 24

# List wallets and see lock/default status
npx wdk wallet list

# Unlock it (starts the wdk-daemon on first unlock)
npx wdk wallet unlock --name agentpay-test --ttl 0   # ttl 0 = no auto-lock, fine for a hackathon box

# Set as the default wallet used by other commands
npx wdk wallet default --name agentpay-test
```

### Exporting the seed phrase for `.env.local`

Our Next.js backend talks to the chain directly via `@tetherto/wdk`
(`lib/wdk-client.ts`), which needs the raw seed phrase in
`WDK_WALLET_SEED` — **not** the CLI's encrypted wallet file. Export it once:

```bash
npx wdk wallet export --name agentpay-test
```

Copy the printed seed phrase into `.env.local` as `WDK_WALLET_SEED`. Treat this
value like a password: it is in `.gitignore` via `.env.local` and must never be
committed, logged, or pasted into a chat/issue.

## 3. Pick a network and fund the wallet

We target **Ethereum Sepolia (testnet)** by default. In the wdk-cli's network
registry (`npx wdk network list --testnet` / `--mainnet`), `sepolia` is the
testnet and `ethereum` is Ethereum **mainnet** — use `--network sepolia` for
every command below, `--network ethereum` would target mainnet. This is a
separate namespace from the arbitrary blockchain label our own SDK code
passes to `wdk.registerWallet()` in `lib/wdk-client.ts` (we chose to also
call that label `"sepolia"` for consistency, but it's a free-form per-instance
string, not the CLI's registry).

1. Get the wallet's address:
   ```bash
   npx wdk get address --network sepolia --wallet agentpay-test
   ```
2. Fund it with testnet ETH (for gas) from a faucet, e.g.
   https://sepoliafaucet.com or https://www.alchemy.com/faucets/ethereum-sepolia
3. Fund it with testnet USD₮. **No mock deployment needed** — the CLI ships a
   built-in USDT registration for Sepolia (confirmed with
   `npx wdk token info --network sepolia --token usdt --json`):
   ```json
   {
     "network": "sepolia", "token": "usdt", "symbol": "USDT", "decimals": 6,
     "isNative": false, "address": "0xd077A400968890Eacc75cdc901F0356c943e4fDb"
   }
   ```
   This address is already set as `USDT_CONTRACT_ADDRESS` in `.env.example`.
   Find a Sepolia USDT faucet or ask a mentor/teammate to send you a small
   amount from this contract. If none is available at hackathon time, deploy
   your own minimal mock ERC-20 (6 decimals, symbol `USDT`) instead, and
   update both `.env.example` and the submission README with its address.
4. Verify:
   ```bash
   npx wdk get balance --network sepolia --wallet agentpay-test --json
   npx wdk get balance --network sepolia --token usdt --wallet agentpay-test --json
   ```

## 4. Send a test transfer (sanity check)

```bash
npx wdk send --to 0x000000000000000000000000000000000000dEaD \
  --amount 0.01 --token usdt --network sepolia --wallet agentpay-test \
  --dry-run --json   # preview first — no funds move

npx wdk send --to 0x000000000000000000000000000000000000dEaD \
  --amount 0.01 --token usdt --network sepolia --wallet agentpay-test --json
```

If this works, `lib/wallet.ts` (M1) will work too — it uses the same
underlying `@tetherto/wdk` SDK the CLI is built on, just called in-process
instead of shelled out.

## 5. MCP server (optional, for demo/bonus points)

`@tetherto/wdk-cli` bundles an MCP server (`wdk-mcp`) exposing
`get_address`, `get_balance`, `get_history`, `send_token`, etc. as structured
tools for MCP-compatible clients (Claude Desktop, Claude Code, OpenClaw).

```bash
npx wdk mcp setup --ai-tool claude-code     # wires wdk-mcp into this Claude Code install
npx wdk mcp verify-setup --ai-tool claude-code
npx wdk mcp list
```

We do **not** run this automatically as part of `npm run dev` — it edits your
local Claude Code / Claude Desktop configuration, which is a per-developer
choice, not something the app should do for you. AgentPay's own autonomous
agent (Developer 1's work, M3) talks to the wallet through
`lib/wallet.ts` → `@tetherto/wdk` directly, not through `wdk-mcp` — MCP is a
stdio protocol for MCP *clients* like Claude Desktop, and AgentPay's agent
loop calls the plain Anthropic Messages API with its own tool schemas (see
`lib/agent-tools.ts`), so it doesn't speak MCP itself. If you want a second,
bonus demo of "any MCP client can also operate this wallet," `wdk mcp setup`
is how you'd show it.

## 6. Locking the wallet

```bash
npx wdk wallet lock --name agentpay-test   # locks this wallet
npx wdk wallet lock --all                  # locks everything, stops the daemon
```

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `command not found: wdk` | Use `npx wdk ...` (it's a local devDependency, not global) |
| `get balance` hangs / errors | `RPC_URL` unreachable, or wallet not unlocked (`wdk wallet unlock`) |
| `INVALID_AMOUNT` on send | Amount has more decimal places than the token's registered `decimals` |
| Agent can't read `WDK_WALLET_SEED` | You copied the CLI's encrypted file path instead of running `wdk wallet export` |
