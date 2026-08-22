# 🟧 WDK Track

**Tether** · you can enter 1 track from this sponsor

## 🎯 Overview

WDK (Wallet Development Kit) by Tether is an open-source, non-custodial toolkit for building wallets and payment flows into any app. Instead of learning a different SDK for every chain, you get one consistent interface across Bitcoin, Lightning, EVM, Solana, TON, TRON, and more, plus modules for swaps, bridging, lending, and fiat on/off-ramps, with a seamless web2 experience.

Everything is modular: install only the chains and protocols you need, keep keys on the user’s device, and ship. There’s an SDK (Node.js, Bare, React Native), a CLI with a bundled MCP server so AI agents can operate a wallet, and gasless modules that let your users pay fees in USD₮ instead of holding native gas tokens.

If you’re new to crypto dev: you don’t need to write a single smart contract to win this track. WDK handles keys, addresses, balances, and transactions; you can focus on building the product on top, for humans or agents.

## 🏆 Prize breakdown

**Total Prize Pool:** Up to $1,500 USDt in prizes, to be distributed at the judges’ discretion based on the merit, quality, originality, and impact of the submitted projects.

- **🥇 1st place** — $1,000 USDt — Best project built with the WDK CLI. For projects that use the WDK CLI (and/or its bundled MCP server) as a core building block. Agents with wallets, scripted payment flows, local wallet tooling, developer utilities… surprise us.
- **🥈 2nd place** — $500 USDt — Best gasless project: For projects that use WDK’s gasless wallet modules so users can transact without holding native gas.

## 🧑‍💻 Track focus

Pick one prize track and go deep. Below are starting points; original ideas are more than welcome.

### 🥇 Track 1 — Build with the WDK CLI

The CLI is a local command-line wallet: create and unlock wallets, derive addresses, read balances and history, send native assets and tokens, manage networks and custom tokens, and generate MoonPay on/off-ramp links. It also ships wdk-mcp, an MCP server that exposes those same wallet operations to MCP-compatible clients (Claude Desktop, Claude Code, OpenClaw).

**Project ideas:**

- **Give an AI agent a wallet** — Wire wdk mcp into an MCP client and build an agent that checks balances, quotes and sends USD₮ under user-defined guardrails (spending caps, allowlists, confirmation prompts). Bonus points for a thoughtful safety model.
- **Scripted treasury and payouts** — A shell-based payroll, grants or bounty-payout tool: read a CSV, preview every transfer with wdk send, batch-execute, and produce a receipt log using --json output.
- **Merchant / invoicing tooling** — A terminal POS or invoice checker that watches an address with wdk get, detects incoming USD₮ payments, and fires a webhook or prints a receipt.
- **Developer utilities** — A faucet bot, testnet ops helper, portfolio TUI, or CI job that uses the CLI as its wallet backend.
- **Agentic payments** — Combine the CLI/MCP server with x402 so an agent can pay per API call.

### What we’ll be looking at:

- Does it solve a real user problem
- Does it actually work end-to-end in the demo
- Is the WDK integration meaningful (not a wrapper around one call)
- Is the UX something a non-crypto person could use, or an agent?

## 🛠️ Tech requirements

**Must use:**

- WDK as a core dependency of your project: `@tetherto/wdk`
- Track 1: `@tetherto/wdk-cli` (the scoped package; the unscoped wdk-cli on npm is a different project)

**Environment:**

- Node.js 22.18.0 or later
- WDK packages are currently in beta. Use a dedicated test wallet with limited funds, never a personal wallet with real money in it.

### Reusing code

You may reuse existing code. We will only judge what you built during the hackathon. The WDK integration itself must be new, written this weekend. Do not bolt WDK on in parallel. If we find a project that already has its own wallet/payment layer and simply added WDK alongside it for the prize, we will discard it. The integration has to actually do something in your product.

### AI-assisted coding

Fully allowed, and encouraged, we ship tooling specifically for it:

- [Build with AI](https://docs.wdk.tether.io/start-building/build-with-ai/)
- [MCP Toolkit](https://docs.wdk.tether.io/ai/mcp-toolkit/)
- [Agent Skills](https://docs.wdk.tether.io/ai/agent-skills/)
- [OpenClaw](https://docs.wdk.tether.io/ai/openclaw/)
- [x402](https://docs.wdk.tether.io/ai/x402/)

But review what your model writes. WDK integrations are only a few lines of code; models tend to over-engineer them, invent methods that don’t exist, and hallucinate config. Obvious AI slop (hallucinated APIs, dead code, a README describing features that aren’t there) gets discarded without further review. Use the Agent Skills and docs above to keep your assistant grounded, and run the thing before you submit it.

### Submission must include

- Public repo with a README explaining what you built and which WDK modules you used
- Permalinks to the WDK integration, direct GitHub links to the specific files/lines where WDK is used. This is what we look at first, so make it easy
- Recorded demo video (async, see Judges section) showing the flow actually running
- List of WDK packages and versions you installed
- Setup instructions that work from a clean clone: install steps, .env.example with the variables you need (RPC, bundler, paymaster, token addresses), and the command to run it
- Network and token details, which chain you demoed on, and if you deployed a mock USD₮, its contract address

## 📚 Developer resources

### Start here

- **Documentation home:** https://docs.wdk.tether.io
- **Node.js & Bare quickstart:** https://docs.wdk.tether.io/start-building/nodejs-bare-quickstart/
- **React Native quickstart:** https://docs.wdk.tether.io/start-building/react-native-quickstart/
- **Which wallet module do I need?:** https://docs.wdk.tether.io/sdk/wallet-modules/which-wallet-module/
- **Concepts & glossary:** https://docs.wdk.tether.io/resources/concepts/

### Building with AI

- **Build with AI:** https://docs.wdk.tether.io/start-building/build-with-ai/
- **MCP Toolkit:** https://docs.wdk.tether.io/ai/mcp-toolkit/
- **Agent Skills:** https://docs.wdk.tether.io/ai/agent-skills/
- **OpenClaw:** https://docs.wdk.tether.io/ai/openclaw/
- **x402:** https://docs.wdk.tether.io/ai/x402/

### Track 1 — CLI

- **WDK CLI overview:** https://docs.wdk.tether.io/cli/
- **Get started:** https://docs.wdk.tether.io/cli/guides/get-started/
- **API reference (all commands):** https://docs.wdk.tether.io/cli/api-reference/
- **Configuration:** https://docs.wdk.tether.io/cli/configuration/
- **Use the MCP server:** https://docs.wdk.tether.io/cli/guides/use-mcp-server/
- **Security model (read before unlocking a funded wallet):** https://docs.wdk.tether.io/cli/reference/security-model/

### Tools & extras

- **Indexer API (balances & transactions):** https://docs.wdk.tether.io/tools/indexer-api/
- **React Native starter:** https://docs.wdk.tether.io/examples-and-starters/react-native-starter/
- **React Native UI Kit:** https://docs.wdk.tether.io/ui-kits/react-native-ui-kit/
- **Changelog:** https://docs.wdk.tether.io/overview/changelog/

### Community & support

- **GitHub:** https://github.com/tetherto/wdk
- **Discord:** https://discord.gg/tetherdev
- **X / Twitter:** https://x.com/WDK_tether

## 💬 Mentors

**Raquel DevRel**  
Telegram: @rraigal | Twitter: @rraigal_

Mentorship is IRL & online: you will have your dedicated topic in the hackathon Telegram group chat, and hackers can ping mentors whenever they need them.

For deeper technical questions, mentors will point you to the channels where the WDK engineering team lives:

- **Discord:** https://discord.gg/tetherdev
- **Keet:** keet://chat/gfo4d3jdeokkg3uouq4obczt1wzepyb1e5ip9694f8c4ow9opsof6nnnj4mis3aer3acu1do14hgax8anggkd4i4w8ssonwa7icctc4t1c85anm518x45mendcrqjcntn9d1zm31wi8g9xosqtuid7cf6sfhcyedtjnjgnbszntxzenp4p3jpn8pueo4yya

**Timeline:** The hackathon kicks off on Saturday at 12PM (ARG time) and wraps up on Sunday at 12PM (ARG time). Mentors will be especially available on Saturday (the peak day for support and guidance).

## 🎓 Judge

**Raquel DevRel**  
Telegram: @rraigal | Twitter: @rraigal_

- **Judging will start** at 1PM (Arg time) on Sunday 23rd, for about 4 hours
- **Everything happens online**
- **The demo is async:** hackers will record a demo and attach it to their project submission

## 💻 Workshop

### WDK Essentials: and how to vibe-code with it without shipping slop

**Saturday 10AM (ARG time)**, before kickoff. Live at the hackathon venue and streamed online.

A hands-on session covering everything you need to build on WDK this weekend, plus the AI-coding practices that separate a winning submission from a discarded one. We’ll cover the WDK essentials: installing the CLI, creating and unlocking a wallet, reading balances, sending a transfer, and setting up a gasless account so fees are paid in USD₮ instead of native gas. Then we’ll get into working with AI assistants: how to use WDK’s Agent Skills and MCP Toolkit to keep your model grounded in the real API, why WDK integrations should stay short, and how to spot the hallucinated methods and over-engineered wrappers that judges will notice immediately. Bring a laptop: you’ll leave with a working wallet and a setup that lets your AI assistant write WDK code that actually runs.
