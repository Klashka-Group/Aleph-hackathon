# AgentPay - Team Quick Reference

## Project: Tether WDK Track 1 - Financial Permission Layer for AI Agents

**Hackathon:** Saturday 12PM - Sunday 12PM (25 hours effective working time)  
**Team:** 4 developers  
**Prize Track:** Best project built with WDK CLI ($1,000 USDt)

---

## The Product (60 seconds)

A dashboard where users give AI agents financial tasks and budgets. The agent operates autonomously:
- Discovers paid APIs (x402 protocol)
- Evaluates payments against policy guardrails
- Executes USD₮ transfers via WDK
- Retries APIs after payment
- Completes tasks or pauses for human approval

**Demo:** Agent researches crypto market with $0.50 budget → discovers $0.03 API → pays via WDK → gets data → continues. Later: agent encounters $0.80 payment → policy rejects → agent adapts.

---

## Team Assignments

| Developer | Role | Focus Areas | Issue Count |
|-----------|------|------------|------------|
| Dev 1 (Abarca)| AI Agent | Agent loop, tool calling, x402 logic | 8 issues |
| Dev 2 (Shezko)| WDK + Policy | Wallet, balance, transfers, guardrails | 13 issues |
| Dev 3 (Esteban)| x402 + Backend | HTTP 402, paid API, retry logic | 10 issues |
| Dev 4 (Carlos y Esteban)| Dashboard + UX | Frontend, approval UI, demo, submission | 20 issues |

---

## Start Now (First Issues to Tackle)

**All in Parallel (Hour 0-2):**

```
Dev 1: M0-4 (Claude API setup)
Dev 2: M0-3 (WDK setup + test wallet)
Dev 3: M0-1 & M0-2 (Project + DB schema) [coordinate with Dev 4]
Dev 4: M0-1 (Next.js setup) [coordinate with Dev 3]
```

**Then (Hour 2-6):**

```
Dev 1: M3-1, M3-2 (Agent loop + tools)
Dev 2: M1-1, M1-2 (Wallet init + balance)
Dev 3: M4-1, M4-2 (HTTP 402 handler + paid API)
Dev 4: M5-1, M5-2 (Layout + home page)
```

**Then (Hour 6-12):**

```
All: Get one full x402 payment working end-to-end (M6-2)
```

---

## Critical Path to MVP

**You must complete these 20 issues for a working demo:**

| # | Milestone | Issue | Owner | Status |
|---|-----------|-------|-------|--------|
| 1 | M0 | Initialize Next.js | Dev 4 | Ready |
| 2 | M0 | Setup Supabase schema | Dev 3 | Ready |
| 3 | M0 | Setup WDK CLI | Dev 2 | Ready |
| 4 | M0 | Setup Claude API | Dev 1 | Ready |
| 5 | M1 | Wallet initialization | Dev 2 | Ready |
| 6 | M1 | Balance retrieval | Dev 2 | Ready |
| 7 | M1 | Send payment (transfer) | Dev 2 | Ready |
| 8 | M2 | Policy engine logic | Dev 2 | Ready |
| 9 | M2 | Approval workflow | Dev 2 | Ready |
| 10 | M3 | Agent task loop | Dev 1 | Ready |
| 11 | M3 | Tool handlers | Dev 1 | Ready |
| 12 | M3 | x402 detection in agent | Dev 1 | Ready |
| 13 | M4 | HTTP 402 handler | Dev 3 | Ready |
| 14 | M4 | Paid API endpoint | Dev 3 | Ready |
| 15 | M4 | Payment retry | Dev 3 | Ready |
| 16 | M5 | Dashboard layout | Dev 4 | Ready |
| 17 | M5 | Home page | Dev 4 | Ready |
| 18 | M5 | Approval UI | Dev 4 | Ready |
| 19 | M6 | API integration | Dev 1 & 3 | Ready |
| 20 | M6 | Full x402 flow test | All | Ready |

**+ 4 Submission issues (M7):**
- Demo scenario + script
- Record video
- Write README
- Create submission checklist

---

## What Success Looks Like (Minimum Demo)

```
User: "Research ETH market, budget $0.50"
       ↓
Agent: Makes API call → Sees HTTP 402 ($0.03 charge)
       ↓
Policy Engine: Checks guardrails → APPROVED
       ↓
WDK: Sends real USD₮ payment (confirmed on chain)
       ↓
Agent: Retries API → Gets data → Continues task
       ↓
Dashboard: Shows balance decreased, activity logged, task complete
       ↓
Judges: "WDK actually works. Demo works. Submit it."
```

---

## The Stack (No Creativity Required)

- **Frontend:** Next.js, React, TypeScript, Tailwind, shadcn/ui
- **Backend:** Next.js API routes, Node.js 22.18+
- **Wallet:** @tetherto/wdk (required), @tetherto/wdk-cli (required)
- **Agent:** Claude API, tool calling, autonomous loop
- **Payments:** x402 protocol, USD₮ tokens
- **Database:** Supabase PostgreSQL (metadata only, not keys)
- **Network:** Testnet (Sepolia, Solana devnet, etc.) — use mock USD₮

---

## Non-Negotiable Rules

1. **WDK is the wallet.** Do not use ethers/viem as main wallet. WDK must do the actual payment.
2. **Policies are code.** Guardrails enforced in backend logic, not just LLM prompt. No bypassing.
3. **No private keys in database.** Only metadata. WDK manages keys.
4. **Test wallet only.** Fund with testnet faucet. Never real money.
5. **x402 must work.** Agent must autonomously pay for API. Not optional.
6. **Dashboard is for non-crypto users.** No crypto jargon. Just "balance" and "transaction."
7. **Video demo is required.** Show it working, don't narrate slides.

---

## Database Schema (Ultra-Simple)

```sql
agents (id, name, status, wallet_address, daily_budget, approval_threshold)
tasks (id, agent_id, title, status, created_at, completed_at)
transactions (id, agent_id, type, amount, recipient, status, tx_hash, timestamp)
events (id, agent_id, event_type, details, timestamp)
policies (id, agent_id, daily_limit, per_tx_limit, blocked_domains, allowed_domains)
approvals (id, transaction_id, status, approved_by, approved_at)
```

No complex joins. No normalization beyond sanity. Just store what you need.

---

## Common Pitfalls (Don't Do These)

- ❌ Hallucinating WDK methods (test every call)
- ❌ Hardcoding private keys
- ❌ Complex multi-chain support (one chain is fine)
- ❌ Over-engineering the policy engine (simple if/else logic)
- ❌ Hiding agent activity from dashboard (log everything)
- ❌ Using real cryptocurrency
- ❌ Forking WDK to fix issues (contact support in Discord)
- ❌ Building without testing (test every 1-2 hours)

---

## Communication Cadence

**Saturday (Day 1):**
- **12PM:** Kickoff, start M0
- **2PM:** Sync call (15 min) - check blockers
- **4PM:** Sync call (15 min) - progress
- **6PM:** Sync call (15 min) - prep for integration
- **8PM:** Optional sync (if issues)

**Sunday (Day 2):**
- **10AM:** Sync call (15 min) - recap + plan
- **12PM:** Submission deadline
- **1PM:** Judging starts

---

## Testing Checklist (By Milestone)

- **M0 done?** → Can run `npm run dev` locally
- **M1 done?** → Can retrieve balance from test wallet
- **M2 done?** → Policy engine approves/rejects correctly
- **M3 done?** → Agent can call tools and loop
- **M4 done?** → Can trigger and handle HTTP 402
- **M5 done?** → Dashboard shows agent status
- **M6 done?** → Full payment flow works end-to-end
- **M7 done?** → Video recorded, README complete, ready to submit

---

## Judges Are Looking For

1. **Does it solve a real problem?** ✓ Yes - autonomous agents with spending controls
2. **Does it actually work?** ✓ Yes - demo must show real payments
3. **Is WDK meaningful?** ✓ Yes - WDK is the wallet; no workaround
4. **Is the UX usable?** ✓ Yes - non-crypto person can understand dashboard
5. **Is it auditable?** ✓ Yes - all transactions logged with timestamps

---

## Resource Links

- **WDK Docs:** https://docs.wdk.tether.io
- **WDK CLI Guide:** https://docs.wdk.tether.io/cli/guides/get-started/
- **Claude API:** https://claude.ai/api/docs
- **x402 Spec:** (will be shared by organizers)
- **Hackathon Discord:** https://discord.gg/tetherdev

---

## Estimated Timeline

| Phase | Time | Goal |
|-------|------|------|
| Setup (M0) | 2 hours | All tools configured, DB ready |
| Foundation (M1-M2) | 6 hours | Wallet working, policies in place |
| Agent + x402 (M3-M4) | 8 hours | Agent can pay for APIs |
| Dashboard (M5) | 4 hours | User can see activity |
| Integration (M6) | 3 hours | Everything connected |
| Demo + Submission (M7) | 2 hours | Video + README ready |
| **Buffer** | 0 hours | (tight schedule) |

**Total: ~25 hours actual work** (accounting for meals, minimal sleep, setup time)

If you're falling behind → drop P2 issues → drop some M5 polish → focus on core demo.

---

## Success Metric

By Sunday 12PM, you should be able to:

1. Give agent a task with a budget
2. Agent encounters a paid API (x402)
3. Agent evaluates the payment
4. Agent pays via WDK using real wallet balance
5. Agent retries and gets data
6. Dashboard shows it all happened
7. You have a 2-minute video proving it works
8. README explains how judges can reproduce it

If all 7 are true, you're competitive. Good luck! 🚀
