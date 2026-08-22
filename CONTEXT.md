# AgentPay - Complete Project Context

**For AI Assistants & Team Members**

---

## 1. What is AgentPay?

AgentPay is a **financial permission layer for autonomous AI agents** competing in the **Tether WDK Track 1** of a hackathon.

### Core Concept

```
User Task → AI Agent → Discovers x402 API → 
Evaluates Payment via Policy Engine → 
Executes Real USD₮ Transfer via WDK → 
Retries API Request → 
Completes Task Autonomously
```

### Key Innovation

- Agents have **wallets** (powered by WDK)
- Agents have **budgets** and **spending policies**
- Agents **autonomously pay** for paid APIs (x402)
- Agents **respect guardrails** (cannot be jailbroken)
- Users **approve high-value payments** via dashboard
- **All transactions auditable** and logged

---

## 2. Hackathon Requirements

**Event:** Tether WDK Track 1  
**Duration:** Saturday 12PM → Sunday 12PM (25 hours)  
**Team Size:** 4 developers  
**Prize:** $1,000 USDt (best WDK CLI project)  

### Mandatory Tech Stack

```
Frontend:     Next.js, React, TypeScript, Tailwind, shadcn/ui
Backend:      Node.js 22.18+, TypeScript, Next.js API routes
Agent:        Claude API with tool calling
Wallet:       @tetherto/wdk (required), @tetherto/wdk-cli (required)
Payments:     x402 protocol, USD₮ tokens
Database:     Supabase PostgreSQL (metadata only, NOT keys)
Network:      Testnet only (never mainnet)
```

### Non-Negotiables

1. **WDK is the wallet** - Not ethers/viem. WDK must execute real payments.
2. **Policies are code** - Guardrails enforced in backend logic, not LLM.
3. **No private keys in DB** - Only metadata. WDK manages keys.
4. **Test wallet only** - Never real money or mainnet.
5. **x402 must work** - Agent autonomously pays for APIs.
6. **Working demo video** - Show real payments, not slides.
7. **No hallucinations** - Test every WDK call against docs.

### Submission Checklist

- [ ] Public GitHub repo exists
- [ ] README explaining what was built
- [ ] Permalinks to WDK integration code (line numbers)
- [ ] Demo video (3-5 minutes, async)
- [ ] List of @tetherto/wdk packages & versions used
- [ ] Setup instructions (clean clone reproducible)
- [ ] .env.example with all required variables
- [ ] Network & token details documented
- [ ] All 7 milestones completed
- [ ] No hardcoded secrets in repo

---

## 3. Database Schema (Ultra-Simple)

```sql
-- Agents
CREATE TABLE agents (
  id UUID PRIMARY KEY,
  name TEXT,
  status TEXT, -- 'IDLE', 'RUNNING', 'PAUSED', 'AWAITING_APPROVAL'
  wallet_address TEXT,
  daily_budget DECIMAL,
  approval_threshold DECIMAL
);

-- Tasks
CREATE TABLE tasks (
  id UUID PRIMARY KEY,
  agent_id UUID REFERENCES agents(id),
  title TEXT,
  status TEXT, -- 'PENDING', 'RUNNING', 'COMPLETED', 'FAILED'
  created_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

-- Transactions (all payments)
CREATE TABLE transactions (
  id UUID PRIMARY KEY,
  agent_id UUID REFERENCES agents(id),
  type TEXT, -- 'x402_payment', 'direct_transfer', 'x402_rejected'
  amount DECIMAL,
  recipient TEXT,
  status TEXT, -- 'PENDING', 'SUCCESS', 'FAILED'
  tx_hash TEXT,
  timestamp TIMESTAMPTZ
);

-- Events (audit trail)
CREATE TABLE events (
  id UUID PRIMARY KEY,
  agent_id UUID REFERENCES agents(id),
  event_type TEXT, -- see section 6
  details JSONB,
  timestamp TIMESTAMPTZ
);

-- Policies (guardrails)
CREATE TABLE policies (
  id UUID PRIMARY KEY,
  agent_id UUID REFERENCES agents(id),
  daily_limit DECIMAL,
  per_tx_limit DECIMAL,
  blocked_domains TEXT[], -- comma-separated or array
  allowed_domains TEXT[],
  approval_threshold DECIMAL
);

-- Approvals (human decisions)
CREATE TABLE approvals (
  id UUID PRIMARY KEY,
  transaction_id UUID REFERENCES transactions(id),
  status TEXT, -- 'APPROVED', 'REJECTED'
  approved_by TEXT,
  approved_at TIMESTAMPTZ
);
```

---

## 4. Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                      Dashboard (Frontend)               │
│  Next.js • React • TypeScript • Tailwind • shadcn/ui   │
│                                                         │
│  Pages:                                                 │
│  - Home (overview, status, balance, budget)            │
│  - Tasks (create, view, manage)                        │
│  - Wallet (balance, transaction history)               │
│  - Guardrails (view/edit policies)                     │
│  - Activity (real-time event feed)                     │
│  - Approvals (human approval UI)                       │
└─────────────────────────────────────────────────────────┘
                         ↓ (API)
┌─────────────────────────────────────────────────────────┐
│                    Backend API Routes                   │
│                  Next.js API Routes                     │
│                                                         │
│  POST  /api/agent/task           → Start new task      │
│  GET   /api/agent/status         → Get agent state     │
│  GET   /api/events               → Get event log       │
│  POST  /api/approvals/:id        → Approve/reject      │
│  POST  /api/x402-request         → Make HTTP req       │
│  POST  /api/x402-retry           → Retry after payment │
│  GET   /api/paid-data            → Demo endpoint       │
└─────────────────────────────────────────────────────────┘
         ↓               ↓               ↓
    ┌────────┐       ┌──────────┐   ┌─────────┐
    │ Supabase│       │   WDK    │   │Claude   │
    │PostgreSQL│      │ Wallet   │   │API      │
    │         │       │          │   │         │
    │•agents  │       │• Balance │   │• Task   │
    │•tasks   │       │• Transfer│   │• Tools  │
    │•txns    │       │• History │   │• Loop   │
    │•events  │       │          │   │         │
    │•policies│       └──────────┘   └─────────┘
    │•approvals│
    └────────┘

Agent Loop (Autonomous):
┌──────────────────────────────────────────────────┐
│ 1. Load task from DB                             │
│ 2. Call Claude with system prompt                │
│ 3. Claude returns tool calls                     │
│ 4. Execute tools:                                │
│    - get_wallet_balance()                        │
│    - make_http_request(url)                      │
│    - check_policy(amount, recipient)             │
│    - send_payment(recipient, amount)             │
│    - log_event(event_type)                       │
│ 5. If HTTP 402:                                  │
│    a) Parse payment requirement                  │
│    b) Call policy engine                         │
│    c) If APPROVED → send_payment() → retry       │
│    d) If REJECTED → log and continue             │
│    e) If NEEDS_APPROVAL → pause, wait for human  │
│ 6. Repeat until task completes or max iterations │
│ 7. Update DB with final state                    │
└──────────────────────────────────────────────────┘
```

---

## 5. Team Ownership

| Developer | Role | Issues | Responsibility |
|-----------|------|--------|-----------------|
| Dev 1 | AI Agent | #4, #14-18 | Agent loop, tools, x402 logic, system prompt |
| Dev 2 | WDK + Policy | #3, #5-13 | Wallet init, balance, transfers, policy engine, guardrails, approvals |
| Dev 3 | x402 + Backend | #2, #19-22, #31 | Database, HTTP 402 handler, paid API, retry logic, API integration |
| Dev 4 | Dashboard | #1, #23-30, #35-39 | Next.js setup, all pages, real-time, demo, README, submission |

---

## 6. Event Types (Activity Feed)

Dashboard displays these events in real-time:

```
SYSTEM_EVENTS:
  - task_started
  - task_completed
  - task_failed
  - agent_status_changed

API_EVENTS:
  - searching_for_service
  - api_discovered
  - http_402_received
  - http_request_made
  - http_request_succeeded

PAYMENT_EVENTS:
  - payment_requirement_parsed
  - policy_evaluation_started
  - policy_approved
  - policy_rejected
  - policy_requires_approval
  - payment_started
  - payment_confirmed
  - payment_failed
  - payment_retried

APPROVAL_EVENTS:
  - approval_requested
  - approval_granted
  - approval_denied
  - approval_expired
```

---

## 7. Execution Order (Critical Path)

### HOUR 0-2: FOUNDATION (Parallel - No Blocking)

```
Dev 1: #4   Claude API setup
Dev 2: #3   WDK CLI + test wallet
Dev 3: #2   Supabase schema
Dev 4: #1   Next.js project

SYNC: Verify all 4 run locally, no errors
```

### HOUR 2-6: WDK + POLICY (Dev 2 Blocks Others)

```
Dev 2: #5   Wallet initialization       ← BLOCKER
       #6   Balance retrieval            ← BLOCKER
       #10  Policy engine logic          ← BLOCKER
       #11  Guardrails DB ops           ← BLOCKER
       #12  Approval workflow            ← BLOCKER

Dev 1 (waiting): #14  Agent task loop
Dev 3 (parallel): #19  HTTP 402 handler
Dev 4 (parallel): #23  Dashboard layout

CHECKPOINT 1: #5 and #6 must work 100% before Dev 1/3 continue
```

### HOUR 6-12: AGENT + x402 INTEGRATION (Agent Blocks x402)

```
Dev 2: #7   Send payment (transfer)     ← NEW BLOCKER

Dev 1: #15  Tool handlers (waits for #7)
       #16  x402 detection (waits for #15)

Dev 3: #20  Paid API endpoint (waits for #19)
       #21  Payment retry logic

Dev 4: #24  Home page
       #26  Wallet page
       #27  Guardrails page
       #29  Approval UI

CHECKPOINT 2: Full x402 flow test (#32) - GO/NO-GO MOMENT
  Can agent pay for x402 API end-to-end? If NO, debug NOW.
```

### HOUR 12-18: DASHBOARD COMPLETION

```
Dev 4: #25  Tasks page
       #28  Activity feed
       #30  Real-time updates

Dev 1: #17  Financial action detection
       #18  System prompt polish

Dev 2: (support/debug)
Dev 3: (support/debug)
```

### HOUR 18-23: INTEGRATION + TESTING

```
Dev 1+3: #31  Connect agent ↔ dashboard API
Dev 2+4: #33  Test approval workflow
Dev 1+2: #34  Test policy rejection
```

### HOUR 23-25: DEMO + SUBMISSION

```
Dev 4: #35  Demo scenario script
       #36  Record demo video
       #37  Write README
       #38  WDK integration permalinks
       #39  Submission checklist
```

---

## 8. Critical Dependencies

**If any of these blocks, nothing after it works:**

```
#2   (Supabase) blocks #10-13, #31, #35-39
#3   (WDK CLI) blocks #5-9, #19-22
#4   (Claude API) blocks #14-18, #35-39
#5   (Wallet init) blocks #6, #7, #14, #15, #19
#6   (Balance) blocks #14, #24
#7   (Send payment) blocks #15, #16, #20, #21
#10  (Policy engine) blocks #16, #32, #33, #34
#14  (Agent loop) blocks #15, #16, #17, #18
#15  (Tool handlers) blocks #16, #32
#19  (HTTP 402) blocks #20, #21, #32
#20  (Paid API) blocks #32
#23  (Dashboard layout) blocks #24-30
#31  (API integration) blocks #32, #33, #34
```

---

## 9. Acceptance Criteria by Issue

### M0 - Foundation

**#1 Initialize Next.js**
- [ ] Next.js 14+ with TypeScript
- [ ] Tailwind + shadcn/ui configured
- [ ] .env.example created with all variables
- [ ] Folder structure: /app, /components, /lib, /api
- [ ] `npm run dev` starts on localhost:3000

**#2 Supabase Schema**
- [ ] All 6 tables created (agents, tasks, transactions, events, policies, approvals)
- [ ] Foreign keys configured
- [ ] RLS policies set
- [ ] Indexes on agent_id, status, timestamp
- [ ] Can connect via Supabase.js

**#3 WDK CLI Setup**
- [ ] @tetherto/wdk@latest installed
- [ ] @tetherto/wdk-cli@latest installed
- [ ] `wdk wallet list` works
- [ ] Test wallet created (seed in .env)
- [ ] `wdk wallet balance` returns balance

**#4 Claude API Client**
- [ ] @anthropic-ai/sdk installed
- [ ] Claude API key in .env
- [ ] Can call Claude API successfully
- [ ] Tool schemas defined for 6 tools
- [ ] Basic system prompt skeleton ready

### M1 - WDK Wallet

**#5 Wallet Initialization**
- [ ] Wallet initializes from seed
- [ ] Wallet address retrievable
- [ ] Network name logged
- [ ] Works with test wallet
- [ ] Error handling for bad seed

**#6 Balance Retrieval**
- [ ] Returns USD₮ balance (not native gas)
- [ ] Cached for 5-10 seconds
- [ ] Handles network errors with retry
- [ ] Balance event logged to DB
- [ ] Works with testnet

**#7 Send Payment**
- [ ] Can send USD₮ to valid address
- [ ] Returns tx hash immediately
- [ ] Polls for confirmation (30s max)
- [ ] Validates address format
- [ ] Handles insufficient balance error
- [ ] Recorded in transactions table

**#8 Transaction History** (P1 - optional if time-pressed)
- [ ] Retrieves last 50 transactions
- [ ] Includes hash, amount, recipient, timestamp
- [ ] Sorted newest first
- [ ] Can handle empty history

**#9 README WDK Section** (P1 - optional)
- [ ] WDK methods listed with line numbers
- [ ] Code examples for key functions
- [ ] Setup instructions included
- [ ] Links to docs.wdk.tether.io

### M2 - Policy Engine

**#10 Policy Engine Logic**
- [ ] `evaluatePolicy(agentId, action, amount, recipient)` implemented
- [ ] Returns {decision, reason} where decision ∈ {APPROVED, REJECTED, REQUIRES_APPROVAL}
- [ ] All 7 checks implemented (see section 10)
- [ ] Logged to events table
- [ ] Unit tests pass

**#11 Guardrails DB Operations**
- [ ] Load guardrails for agent
- [ ] Create default guardrails for new agent
- [ ] Update guardrails
- [ ] Calculate daily spending
- [ ] All queries use indexes

**#12 Approval Workflow**
- [ ] Create approval request in DB
- [ ] Query pending approvals
- [ ] Approve/reject with timestamp
- [ ] Agent state = AWAITING_APPROVAL
- [ ] Agent resumes after approval

**#13 Daily Spending Tracker** (P1 - optional)
- [ ] Query today's spending (UTC)
- [ ] Calculate remaining budget
- [ ] Handles date rollover correctly

### M3 - Agent Runtime

**#14 Agent Task Loop**
- [ ] Agent initializes with task
- [ ] State persisted to DB per iteration
- [ ] Tool calls executed correctly
- [ ] Stops after completion or 50 iterations max
- [ ] Handles Claude API errors

**#15 Tool Handlers**
- [ ] get_wallet_balance() → returns balance
- [ ] check_policy() → returns APPROVED/REJECTED/REQUIRES_APPROVAL
- [ ] send_payment() → returns tx hash
- [ ] make_http_request() → handles x402 responses
- [ ] log_event() → stores to events table
- [ ] get_task_context() → returns current task

**#16 x402 Detection & Handling**
- [ ] Agent recognizes HTTP 402 from make_http_request
- [ ] Parses payment requirement (amount, recipient)
- [ ] Calls check_policy before paying
- [ ] Retries after payment without user intervention
- [ ] Pauses for approval if needed
- [ ] Logs rejection if rejected

**#17 Financial Action Detection** (P1 - optional)
- [ ] Agent interprets "Send X USD₮ to ADDRESS"
- [ ] Calls policy engine before payment
- [ ] Executes only if APPROVED
- [ ] Clear error if REJECTED
- [ ] Pauses if REQUIRES_APPROVAL

**#18 System Prompt** (P1 - optional)
- [ ] Explains all tools
- [ ] Examples for x402 flow
- [ ] Examples for direct transfers
- [ ] Warns against bypassing policies
- [ ] Concise (< 1000 tokens)

### M4 - x402 Payments

**#19 HTTP 402 Handler**
- [ ] Endpoint: POST /api/x402-request
- [ ] Makes HTTP requests to external APIs
- [ ] Recognizes and parses 402 responses
- [ ] Stores 402 requirement in DB
- [ ] Returns structured response to agent
- [ ] Timeout: 30 seconds

**#20 Paid API Endpoint**
- [ ] Endpoint: GET /api/paid-data
- [ ] Returns HTTP 402 if unpaid
- [ ] Returns HTTP 200 + data if paid
- [ ] Configurable cost (query param)
- [ ] Mock data realistic
- [ ] Idempotent after payment

**#21 Payment Retry Logic**
- [ ] Endpoint: POST /api/x402-retry
- [ ] Verifies payment was made (checks tx hash)
- [ ] Replays original request
- [ ] Returns 200 + data if successful
- [ ] Clear error if payment failed
- [ ] One retry per payment

**#22 Demo Scenario Support** (P1 - optional)
- [ ] Scenario 1: $0.03 payment works
- [ ] Scenario 2: $0.80 payment rejected
- [ ] Can reset state between demos

### M5 - Dashboard

**#23 Dashboard Layout**
- [ ] 5 pages: Home, Tasks, Wallet, Guardrails, Activity
- [ ] Sidebar navigation
- [ ] Agent status in navbar
- [ ] Responsive design
- [ ] Tailwind + shadcn/ui

**#24 Home Page**
- [ ] Agent status widget
- [ ] Current task widget
- [ ] USD₮ balance widget
- [ ] Daily budget + spending widget
- [ ] Recent activity (last 5 events)
- [ ] Real-time updates

**#25 Tasks Page** (P1 - optional)
- [ ] List all tasks
- [ ] Filter by status
- [ ] Create new task form
- [ ] View task details
- [ ] Start/cancel buttons

**#26 Wallet Page**
- [ ] USD₮ balance prominent
- [ ] Network + wallet address
- [ ] Transaction history table
- [ ] Sortable by timestamp/amount
- [ ] Status indicators

**#27 Guardrails Page**
- [ ] Display all policy values
- [ ] Editable guardrails
- [ ] Save changes to backend
- [ ] Form validation

**#28 Activity Feed** (P1 - optional)
- [ ] Real-time events from DB
- [ ] Reverse chronological
- [ ] Filterable by type
- [ ] Human-readable descriptions
- [ ] Auto-scroll to latest

**#29 Approval UI**
- [ ] Shows pending approval
- [ ] Display amount, recipient, reason
- [ ] Approve/Reject buttons
- [ ] Memo field (optional)
- [ ] Persists decision
- [ ] Agent resumes after

**#30 Real-Time Updates** (P1 - optional)
- [ ] SSE or Supabase Realtime
- [ ] Subscribe to agent state, events, transactions
- [ ] Updates without page refresh
- [ ] Handles reconnection
- [ ] Fallback to polling

### M6 - Integration

**#31 Connect Agent ↔ Dashboard API**
- [ ] POST /api/agent/task → start task
- [ ] GET /api/agent/status → get state
- [ ] GET /api/events → get event log
- [ ] POST /api/approvals/:id → approve/reject
- [ ] All endpoints tested
- [ ] Secure authentication (if needed)

**#32 Test Full x402 Flow** (GO/NO-GO)
- [ ] Agent task: "Research market, $0.50 budget"
- [ ] Discovers paid API ($0.03)
- [ ] Policy engine: APPROVED
- [ ] WDK executes payment
- [ ] Agent retries API
- [ ] Agent gets data
- [ ] Task completes
- [ ] All events visible in dashboard

**#33 Test Approval Workflow** (P0)
- [ ] Set approval threshold $1
- [ ] Task with $2 payment
- [ ] Agent pauses (AWAITING_APPROVAL)
- [ ] Dashboard shows approval
- [ ] User approves
- [ ] Agent resumes
- [ ] Payment executes
- [ ] Task completes

**#34 Test Policy Rejection** (P0)
- [ ] Daily limit $0.10, spent $0.08
- [ ] x402 charges $0.05 (exceeds limit)
- [ ] Policy engine: REJECTED
- [ ] Agent continues without paying
- [ ] Event logged in activity feed

### M7 - Demo & Submission

**#35 Demo Scenario Script**
- [ ] Documented, tested, reproducible
- [ ] Scenario A: Small payment succeeds
- [ ] Scenario B: Large payment rejected
- [ ] Wallet state resettable
- [ ] Both scenarios < 3 minutes each

**#36 Demo Video**
- [ ] Screen recording of dashboard + agent
- [ ] Narration explaining each step
- [ ] Both scenarios shown
- [ ] Clear audio, 3-5 minutes
- [ ] MP4 format

**#37 Write README**
- [ ] Project overview + WDK alignment
- [ ] Architecture diagram
- [ ] WDK integration with code links
- [ ] Setup instructions (clean clone)
- [ ] .env.example explained
- [ ] How to run demo

**#38 WDK Integration Permalinks**
- [ ] File:line for each WDK usage
- [ ] Wallet initialization link
- [ ] Balance retrieval link
- [ ] Transfer execution link
- [ ] MCP server setup link
- [ ] Package versions listed

**#39 Submission Checklist**
- [ ] All items in section 2 checked
- [ ] Ready to submit

---

## 10. Policy Engine Decision Logic

**Function: `evaluatePolicy(agentId, action, amount, recipient)`**

Returns: `{decision: "APPROVED" | "REJECTED" | "REQUIRES_APPROVAL", reason: string}`

```javascript
function evaluatePolicy(agentId, action, amount, recipient) {
  const policy = loadPolicy(agentId);
  
  // Check 1: Recipient in blocked list?
  if (policy.blocked_recipients?.includes(recipient)) {
    return { decision: "REJECTED", reason: "Recipient is blocked" };
  }
  
  // Check 2: Recipient NOT in allowed list (if list exists)?
  if (policy.allowed_recipients?.length > 0 && 
      !policy.allowed_recipients.includes(recipient)) {
    return { decision: "REJECTED", reason: "Recipient not in allowed list" };
  }
  
  // Check 3: Domain in blocked list?
  const domain = extractDomain(recipient); // if applicable
  if (policy.blocked_domains?.includes(domain)) {
    return { decision: "REJECTED", reason: "Domain is blocked" };
  }
  
  // Check 4: Amount exceeds per-transaction limit?
  if (amount > policy.per_tx_limit) {
    return { decision: "REJECTED", reason: `Exceeds per-transaction limit ($${policy.per_tx_limit})` };
  }
  
  // Check 5: Would exceed daily limit?
  const dailySpent = getTodaysSpending(agentId);
  if (dailySpent + amount > policy.daily_limit) {
    return { decision: "REJECTED", reason: `Would exceed daily limit ($${policy.daily_limit})` };
  }
  
  // Check 6: Amount >= approval threshold?
  if (amount >= policy.approval_threshold) {
    return { decision: "REQUIRES_APPROVAL", reason: `Amount $${amount} requires human approval` };
  }
  
  // Default
  return { decision: "APPROVED", reason: "Passed all checks" };
}
```

---

## 11. Demo Scenario Flow

### Scenario A: Small Payment (Succeeds)

```
User: "Research ETH market. Budget: $0.50"
      ↓
Agent: Makes API calls
       ↓
       Discovers paid API (x402)
       ↓
       API returns: HTTP 402
       Status: 402 Payment Required
       Cost: $0.03
       ↓
Agent: Evaluates policy
       - $0.03 < $0.10 per-transaction limit ✓
       - $0.03 < $0.50 daily limit ✓
       - No approval threshold reached ✓
       Decision: APPROVED
       ↓
Agent: Calls send_payment($0.03)
       WDK: Executes real transfer on testnet
       Result: tx_hash = "0x123..."
       ↓
Agent: Retries original API request
       API returns: HTTP 200 + data
       ↓
Agent: Processes data, completes task
       ↓
Dashboard: Shows all events in real-time
```

### Scenario B: Large Payment (Rejected)

```
User: "Research ETH market. Budget: $0.50"
      ↓
Agent: (continues from previous...)
       Discovers another API (x402)
       ↓
       API returns: HTTP 402
       Cost: $0.80
       ↓
Agent: Evaluates policy
       - $0.80 > $0.10 per-transaction limit ✗
       Decision: REJECTED
       Reason: Exceeds per-transaction limit
       ↓
Agent: Logs rejection event
       Does NOT attempt payment
       Tries alternative approach or completes task
       ↓
Dashboard: Shows rejection in activity feed
           User sees "Payment rejected: exceeds limit"
```

---

## 12. WDK Integration Points

**Files to check for WDK usage (for submission):**

- `lib/wallet.ts` - Wallet initialization, balance, transfers
- `lib/wdk-client.ts` - WDK client setup
- `pages/api/payment.ts` - Payment execution
- `pages/api/balance.ts` - Balance retrieval

**Key WDK methods used:**

```typescript
import { WDK } from "@tetherto/wdk";

// Initialize wallet from seed
const wallet = WDK.createWallet(seed);

// Get balance
const balance = await wallet.getBalance("USD₮");

// Send transfer
const tx = await wallet.transfer({
  to: recipientAddress,
  amount: "0.03",
  tokenSymbol: "USD₮"
});

// Get transaction status
const status = await wallet.getTransactionStatus(tx.hash);

// Get transaction history
const history = await wallet.getTransactionHistory();
```

**WDK packages used:**

```json
{
  "@tetherto/wdk": "^1.x.x",
  "@tetherto/wdk-cli": "^1.x.x"
}
```

---

## 13. Event Flow Examples

### Payment Event Chain

```
Log: payment_requirement_parsed
  details: { amount: 0.03, recipient: "0x...", domain: "api.example.com" }
  
Log: policy_evaluation_started
  details: { agentId: "...", action: "x402_payment" }
  
Log: policy_approved
  details: { reason: "Passed all checks", decision: "APPROVED" }
  
Log: payment_started
  details: { amount: 0.03, recipient: "0x..." }
  
Log: payment_confirmed
  details: { txHash: "0x...", status: "SUCCESS", blockNumber: 123 }
  
Log: api_request_retried
  details: { url: "https://...", method: "GET", paymentTx: "0x..." }
  
Log: http_request_succeeded
  details: { status: 200, dataSize: 1024, url: "https://..." }
  
Log: data_received
  details: { type: "market_data", records: 50 }
```

### Approval Event Chain

```
Log: policy_requires_approval
  details: { reason: "Amount exceeds threshold", amount: 2.00, threshold: 1.00 }
  
Log: approval_requested
  details: { agentId: "...", amount: 2.00, recipient: "0x..." }
  
Log: agent_status_changed
  details: { newStatus: "AWAITING_APPROVAL", reason: "Pending human approval" }
  
[User approves in dashboard]
  
Log: approval_granted
  details: { approverEmail: "user@example.com", memo: "Approved for testing" }
  
Log: payment_started
  details: { amount: 2.00, recipient: "0x..." }
  
Log: payment_confirmed
  details: { txHash: "0x...", status: "SUCCESS" }
  
Log: agent_status_changed
  details: { newStatus: "RUNNING", reason: "Resumed after approval" }
```

---

## 14. How to Use This Document

### For New Developers Joining

1. Read sections 1-3 (What is it, Requirements, Stack)
2. Read section 5 (Team Ownership) - find your role
3. Read section 7 (Execution Order) - understand your issues
4. Go to section 9 - read acceptance criteria for YOUR issues
5. Check section 10 (Dependencies) - see what you're blocked by
6. Start with the first issue in your ownership list

### For AI Assistants / LLMs

1. This document is the **single source of truth**
2. All references are internal (sections, issues #1-39)
3. Use section 9 as the spec for each issue
4. Check section 10 for blockers
5. Use section 7 for execution order
6. When asked "what's the context?", refer to this document

### For Debugging

1. Find the issue number in section 9
2. Check section 10 for its dependencies
3. Verify blockers are complete
4. Check section 11 (events) or 13 (WDK) for integration points
5. Refer to section 8 (architecture) for how components connect

### For the Hackathon Demo

- Use section 12 (Demo Scenario Flow)
- Reference section 6 (Event Types) for what should appear in dashboard
- Follow section 11 (Acceptance Criteria for #32) as the test

---

## 15. Quick Reference: Issue Numbers

```
M0 - Foundation:    #1, #2, #3, #4
M1 - WDK Wallet:    #5, #6, #7, #8, #9
M2 - Policy:        #10, #11, #12, #13
M3 - Agent:         #14, #15, #16, #17, #18
M4 - x402:          #19, #20, #21, #22
M5 - Dashboard:     #23, #24, #25, #26, #27, #28, #29, #30
M6 - Integration:   #31, #32, #33, #34
M7 - Demo:          #35, #36, #37, #38, #39
```

---

## 16. Critical Checkpoint Moments

| Time | Checkpoint | Must Work |
|------|-----------|-----------|
| Hour 2 | M0 complete | All 4 tools installed, configured, tested |
| Hour 6 | WDK working | #5 (wallet init), #6 (balance) proven |
| Hour 10 | Policy engine live | #10-12 complete, policy logic verified |
| Hour 12 | Agent + x402 integrated | Agent can detect 402, call policy, pay |
| **Hour 12** | **#32 GO/NO-GO** | **Full x402 flow works end-to-end** |
| Hour 18 | Dashboard minimal | Home + wallet pages live |
| Hour 23 | Everything integrated | All components talking |
| Hour 24 | Demo ready | Video recorded, README written |

---

## 17. Files Reference

**In `/Users/estebancanales/Work/Aleph/`:**

```
├── CONTEXT.md              ← This file (context for all IAs)
├── GITHUB_ISSUES.md        ← Full issue descriptions
├── TEAM_SUMMARY.md         ← Quick reference
├── info.md                 ← Hackathon requirements
├── README.md               ← To be expanded with setup
└── (generated GitHub issues in repo linked above)
```

**GitHub repo:**

```
https://github.com/Klashka-Group/Aleph-hackathon
├── Issues #1-39 (all created and assigned to milestones)
├── Milestones M0-M7
└── Labels: agent, wdk, x402, policy, backend, frontend, database, security, integration, demo, P0, P1, P2, submission
```

---

## 18. Success Criteria

**Project succeeds if by Sunday 12PM:**

1. ✅ **Demo works end-to-end**: Agent discovers x402, pays via WDK, retries API, completes
2. ✅ **All events logged**: Activity feed shows full transaction audit trail
3. ✅ **Dashboard operational**: All pages work, real-time updates flow
4. ✅ **Policies enforced**: Agent respects guardrails, pauses for approval
5. ✅ **WDK integration clear**: Code permalinks show WDK methods in use
6. ✅ **Video demonstration**: 3-5 minutes showing real payments working
7. ✅ **Setup reproducible**: Clean clone, follows README, works from scratch
8. ✅ **No hardcoded secrets**: All config in .env.example

---

**Last Updated:** 2026-08-22  
**Total Issues:** 39 across 8 milestones  
**Team Size:** 4 developers  
**Duration:** 25 hours  
**Prize:** $1,000 USDt

**Good luck! 🚀**
