# AgentPay - Complete Execution Checklist

**48-Hour Hackathon Masterplan**  
**Saturday 12PM → Sunday 12PM**

---

## 🚀 HOUR 0-2: FOUNDATION SETUP (Parallel)

### Developer 1: #4 - Claude API Setup
**Estimated Time:** 45 minutes  
**Blocking:** #14, #15, #16, #17, #18

- [ ] Install @anthropic-ai/sdk@latest
  ```bash
  npm install @anthropic-ai/sdk
  ```
- [ ] Create `.env` file with CLAUDE_API_KEY
- [ ] Create `lib/claude-client.ts` with Claude wrapper
- [ ] Define tool schemas in TypeScript:
  - [ ] `get_wallet_balance` schema
  - [ ] `send_payment` schema
  - [ ] `check_policy` schema
  - [ ] `make_http_request` schema
  - [ ] `log_event` schema
  - [ ] `get_task_context` schema
- [ ] Create `system-prompt-template.ts` with skeleton
- [ ] Test Claude API call works
  ```bash
  node -e "const c = require('./lib/claude-client'); c.test()"
  ```
- [ ] Push to git with message "chore: set up Claude API client"

**Acceptance Criteria:**
- [ ] Can call Claude API successfully
- [ ] Tool schemas defined and exported
- [ ] System prompt skeleton created
- [ ] No errors on `npm run dev`

---

### Developer 2: #3 - WDK CLI Setup
**Estimated Time:** 1 hour  
**Blocking:** #5, #6, #7, #8, #9, #10, #11, #12

- [ ] Install WDK packages
  ```bash
  npm install @tetherto/wdk @tetherto/wdk-cli
  ```
- [ ] Create wallet config directory
  ```bash
  mkdir -p ./wallet-config
  ```
- [ ] Generate test wallet (testnet ONLY)
  ```bash
  wdk wallet create --name test-agent --network sepolia
  ```
- [ ] Save wallet seed to `.env` as `WDK_WALLET_SEED`
- [ ] Verify wallet is readable
  ```bash
  wdk wallet list
  ```
- [ ] Get wallet address and save to `.env` as `WALLET_ADDRESS`
- [ ] Fund wallet with testnet faucet
  - [ ] Go to https://sepoliafaucet.com (if Ethereum)
  - [ ] Wait for funding (usually < 5 minutes)
- [ ] Verify balance retrieved
  ```bash
  wdk wallet balance --network sepolia
  ```
- [ ] Document which testnet and USD₮ contract address in `.env.example`
- [ ] Create `lib/wdk-client.ts` wrapper
- [ ] Test WDK CLI works in code
- [ ] Push to git with message "chore: set up WDK CLI"

**Acceptance Criteria:**
- [ ] @tetherto/wdk@latest installed
- [ ] @tetherto/wdk-cli@latest installed
- [ ] `wdk wallet list` works
- [ ] Test wallet created and funded
- [ ] `wdk wallet balance` returns > 0
- [ ] Wallet seed safely in .env (never committed)
- [ ] Contract address documented

---

### Developer 3: #2 - Supabase Database Schema
**Estimated Time:** 1 hour  
**Blocking:** #10, #11, #12, #13, #14, #19, #31, #35-39

- [ ] Create Supabase account and project
- [ ] Get Supabase URL and API key, add to `.env`
- [ ] Install Supabase client
  ```bash
  npm install @supabase/supabase-js
  ```
- [ ] Create all tables (run in Supabase SQL editor):

```sql
-- Agents
CREATE TABLE agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  status TEXT DEFAULT 'IDLE',
  wallet_address TEXT,
  daily_budget DECIMAL(18,2),
  approval_threshold DECIMAL(18,2),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Tasks
CREATE TABLE tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID REFERENCES agents(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT DEFAULT 'PENDING',
  created_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ,
  result TEXT
);

-- Transactions
CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID REFERENCES agents(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  amount DECIMAL(18,2),
  recipient TEXT,
  status TEXT DEFAULT 'PENDING',
  tx_hash TEXT,
  timestamp TIMESTAMPTZ DEFAULT now()
);

-- Events (Audit Log)
CREATE TABLE events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID REFERENCES agents(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  details JSONB,
  timestamp TIMESTAMPTZ DEFAULT now()
);

-- Policies (Guardrails)
CREATE TABLE policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID REFERENCES agents(id) ON DELETE CASCADE,
  daily_limit DECIMAL(18,2),
  per_tx_limit DECIMAL(18,2),
  blocked_domains TEXT[],
  allowed_domains TEXT[],
  blocked_recipients TEXT[],
  allowed_recipients TEXT[],
  approval_threshold DECIMAL(18,2),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Approvals
CREATE TABLE approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID REFERENCES transactions(id) ON DELETE CASCADE,
  status TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  memo TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

- [ ] Create indexes:
```sql
CREATE INDEX idx_agents_id ON agents(id);
CREATE INDEX idx_tasks_agent_id ON tasks(agent_id);
CREATE INDEX idx_transactions_agent_id ON transactions(agent_id);
CREATE INDEX idx_events_agent_id ON events(agent_id);
CREATE INDEX idx_policies_agent_id ON policies(agent_id);
CREATE INDEX idx_approvals_transaction_id ON approvals(transaction_id);
```

- [ ] Enable RLS (Row Level Security) - allow all for now (dev)
- [ ] Create `lib/supabase-client.ts` with Supabase initialization
- [ ] Test connection:
  ```typescript
  const supabase = createClient(url, key);
  const { data } = await supabase.from('agents').select();
  console.log(data); // Should work
  ```
- [ ] Create seed data script (optional, for testing)
- [ ] Push to git with message "chore: set up Supabase schema"

**Acceptance Criteria:**
- [ ] All 7 tables created
- [ ] Foreign keys configured
- [ ] Indexes created
- [ ] Can connect via @supabase/supabase-js
- [ ] Test query returns data
- [ ] No errors on startup

---

### Developer 4: #1 - Next.js Project Setup
**Estimated Time:** 1.5 hours  
**Blocking:** #23, #24, #25, #26, #27, #28, #29, #30

- [ ] Create Next.js project with TypeScript
  ```bash
  npx create-next-app@latest aleph --typescript --tailwind --shadcn-ui
  cd aleph
  ```
- [ ] Install additional dependencies
  ```bash
  npm install axios react-hot-toast zustand date-fns
  ```
- [ ] Set up Tailwind + shadcn/ui (already done by create-next-app)
- [ ] Create folder structure:
  ```
  app/
  ├── layout.tsx
  ├── page.tsx
  ├── dashboard/
  │   ├── layout.tsx
  │   ├── page.tsx (home)
  │   ├── tasks/page.tsx
  │   ├── wallet/page.tsx
  │   ├── guardrails/page.tsx
  │   └── activity/page.tsx
  ├── api/
  │   ├── agent/
  │   │   ├── task/route.ts
  │   │   └── status/route.ts
  │   ├── events/route.ts
  │   ├── approvals/route.ts
  │   ├── x402-request/route.ts
  │   ├── x402-retry/route.ts
  │   └── paid-data/route.ts
  components/
  ├── ui/
  │   ├── button.tsx
  │   ├── card.tsx
  │   └── ... (shadcn components)
  ├── Navbar.tsx
  ├── Sidebar.tsx
  ├── widgets/
  │   ├── BalanceWidget.tsx
  │   ├── StatusWidget.tsx
  │   └── ActivityWidget.tsx
  lib/
  ├── claude-client.ts
  ├── supabase-client.ts
  ├── wdk-client.ts
  ├── types.ts
  └── utils.ts
  public/
  .env.example
  .env.local
  ```
- [ ] Create `.env.example` with all variables:
  ```env
  # Supabase
  NEXT_PUBLIC_SUPABASE_URL=
  NEXT_PUBLIC_SUPABASE_ANON_KEY=
  
  # Claude API
  CLAUDE_API_KEY=
  
  # WDK
  WDK_WALLET_SEED=
  WALLET_ADDRESS=
  
  # Network
  NETWORK=sepolia
  RPC_URL=
  USDT_CONTRACT_ADDRESS=
  
  # Demo
  DEMO_MODE=false
  ```
- [ ] Create basic layout.tsx with navbar
- [ ] Create basic Sidebar component
- [ ] Update package.json engines field:
  ```json
  "engines": {
    "node": ">=22.18.0"
  }
  ```
- [ ] Test project runs
  ```bash
  npm run dev
  # Should be accessible at http://localhost:3000
  ```
- [ ] Commit with message "chore: initialize Next.js project with TypeScript and Tailwind"

**Acceptance Criteria:**
- [ ] Next.js 14+ with TypeScript
- [ ] Tailwind CSS configured
- [ ] shadcn/ui installed
- [ ] .env.example created
- [ ] Folder structure as above
- [ ] `npm run dev` runs without errors
- [ ] http://localhost:3000 loads basic page
- [ ] Node.js version requirement documented

---

### 🛑 SYNC POINT #1 (Hour ~2)

**All 4 developers stop and verify:**

- [ ] Dev 1: Claude API client works
  ```bash
  npm test -- claude-client.test.ts
  ```
- [ ] Dev 2: WDK CLI works
  ```bash
  wdk wallet balance
  ```
- [ ] Dev 3: Supabase connects
  ```bash
  npm test -- supabase-client.test.ts
  ```
- [ ] Dev 4: Next.js runs
  ```bash
  npm run dev
  ```

**If any fail:**
- Debug immediately
- No one proceeds until all 4 pass
- Use Discord/Slack for troubleshooting

---

## 🔐 HOUR 2-6: WDK + POLICY ENGINE (Dev 2 Blocks)

### Developer 2: #5 - Wallet Initialization
**Estimated Time:** 1 hour  
**Blocking:** #6, #7, #14, #15, #19

- [ ] Create `lib/wallet.ts` with WDK initialization
  ```typescript
  import { WDK } from "@tetherto/wdk";
  
  export class WalletManager {
    private wallet: any;
    
    async initialize(seed: string) {
      // Implement wallet init
    }
    
    async getAddress() {
      // Return wallet address
    }
    
    async getNetwork() {
      // Return network name
    }
  }
  ```
- [ ] Implement `initialize(seed)` method
  - [ ] Validates seed format
  - [ ] Initializes WDK wallet
  - [ ] Stores wallet instance in memory
  - [ ] Returns address
- [ ] Implement `getAddress()` method
  - [ ] Returns wallet address
  - [ ] Logs to database
- [ ] Implement `getNetwork()` method
  - [ ] Returns network name (e.g., "sepolia")
- [ ] Create API endpoint `pages/api/wallet/init.ts`
- [ ] Add error handling for invalid seeds
- [ ] Write unit tests
  ```bash
  npm test -- wallet.test.ts
  ```
- [ ] Test with environment seed
  ```bash
  curl http://localhost:3000/api/wallet/init
  ```
- [ ] Commit: "feat: implement wallet initialization with WDK"

**Acceptance Criteria:**
- [ ] Wallet initializes from seed
- [ ] Wallet address retrievable
- [ ] Network name logged
- [ ] Works with test wallet from #3
- [ ] Error handling for bad seed
- [ ] API endpoint accessible

---

### Developer 2: #6 - Balance Retrieval
**Estimated Time:** 45 minutes  
**Blocking:** #14, #15, #24

- [ ] Add `getBalance()` method to WalletManager
  ```typescript
  async getBalance(token: "USD₮"): Promise<string> {
    // Use WDK to query balance
  }
  ```
- [ ] Implement caching (5-10 second TTL)
  ```typescript
  private balanceCache = { value: "0", timestamp: 0 };
  
  async getBalance() {
    if (Date.now() - this.balanceCache.timestamp < 5000) {
      return this.balanceCache.value;
    }
    // Fetch fresh balance
  }
  ```
- [ ] Add retry logic for network failures (max 3 attempts)
- [ ] Create `pages/api/wallet/balance.ts` endpoint
- [ ] Log balance queries to events table
- [ ] Test with actual testnet
  ```bash
  curl http://localhost:3000/api/wallet/balance
  # Should return { balance: "10.50" }
  ```
- [ ] Verify balance event logged to database
- [ ] Commit: "feat: implement balance retrieval with caching"

**Acceptance Criteria:**
- [ ] Returns current USD₮ balance (not native gas)
- [ ] Formatted as decimal (e.g., "10.50")
- [ ] Network errors handled with retry
- [ ] Cached for 5-10 seconds
- [ ] Works with testnet RPC
- [ ] Balance event logged to DB

---

### Developer 2: #7 - Send Payment (USD₮ Transfer)
**Estimated Time:** 1.5 hours  
**Blocking:** #15, #16, #20, #21, #32, #33, #34

- [ ] Add `sendPayment()` method to WalletManager
  ```typescript
  async sendPayment(
    recipient: string,
    amount: string
  ): Promise<{ hash: string; status: string }> {
    // Validate address
    // Construct transaction
    // Sign with WDK
    // Broadcast
    // Return tx hash
  }
  ```
- [ ] Implement address validation
  ```typescript
  private validateAddress(addr: string): boolean {
    // Check if valid Ethereum/Solana/etc address
  }
  ```
- [ ] Construct transaction using WDK
- [ ] Sign transaction (WDK handles this)
- [ ] Broadcast to network
- [ ] Return transaction hash immediately
- [ ] Implement polling for confirmation (up to 30 seconds)
  ```typescript
  async waitForConfirmation(txHash: string, maxWaitSeconds = 30) {
    // Poll every 2 seconds
  }
  ```
- [ ] Create `pages/api/payment/send.ts` endpoint
  ```typescript
  POST /api/payment/send
  Body: { recipient, amount }
  Response: { txHash, status }
  ```
- [ ] Handle errors:
  - [ ] Invalid address format
  - [ ] Insufficient balance
  - [ ] Network errors
  - [ ] Gas errors
- [ ] Record transaction to DB before sending (for audit trail)
- [ ] Update transaction status after confirmation
- [ ] Test with small amount on testnet
  ```bash
  curl -X POST http://localhost:3000/api/payment/send \
    -H "Content-Type: application/json" \
    -d '{"recipient":"0x...","amount":"0.01"}'
  # Should return { txHash: "0x...", status: "PENDING" }
  ```
- [ ] Verify transaction appears in database
- [ ] Commit: "feat: implement USD₮ transfer with WDK"

**Acceptance Criteria:**
- [ ] Can send USD₮ to valid address
- [ ] Returns tx hash immediately
- [ ] Polls and confirms transaction status
- [ ] Validates address format
- [ ] Handles insufficient balance error
- [ ] Handles network/gas errors gracefully
- [ ] Transaction recorded in DB
- [ ] Works end-to-end on testnet

---

### Developer 2: #10 - Policy Engine Core Logic
**Estimated Time:** 1.5 hours  
**Blocking:** #16, #32, #33, #34

- [ ] Create `lib/policy-engine.ts`
  ```typescript
  export class PolicyEngine {
    async evaluatePolicy(
      agentId: string,
      action: string,
      amount: string,
      recipient: string
    ): Promise<{
      decision: "APPROVED" | "REJECTED" | "REQUIRES_APPROVAL";
      reason: string;
    }> {
      // Implement 7-point check logic
    }
  }
  ```
- [ ] Implement all 7 checks:
  - [ ] Check 1: Recipient in blocked list?
  - [ ] Check 2: Domain in blocked list?
  - [ ] Check 3: Amount exceeds per-transaction limit?
  - [ ] Check 4: Would exceed daily limit?
  - [ ] Check 5: Amount >= approval threshold?
  - [ ] Default: APPROVED
- [ ] Load policy from database
- [ ] Log evaluation to events table
- [ ] Create `pages/api/policy/evaluate.ts` endpoint
  ```typescript
  POST /api/policy/evaluate
  Body: { agentId, action, amount, recipient }
  Response: { decision, reason }
  ```
- [ ] Write unit tests for all 7 scenarios
  ```bash
  npm test -- policy-engine.test.ts
  ```
- [ ] Test edge cases:
  - [ ] Recipient exactly at limit
  - [ ] Daily budget exactly exhausted
  - [ ] Very large amounts
  - [ ] Invalid recipients
- [ ] Commit: "feat: implement policy engine with 7-point evaluation"

**Acceptance Criteria:**
- [ ] Function evaluates policy correctly
- [ ] All 7 checks work independently
- [ ] Returns decision + reason
- [ ] Handles missing guardrails (assume open)
- [ ] Policy evaluations logged to events
- [ ] Unit tests pass for all scenarios

---

### Developer 2: #11 - Guardrails Database Operations
**Estimated Time:** 1 hour  
**Blocking:** #10, #12, #13

- [ ] Create `lib/guardrails.ts`
  ```typescript
  export async function loadGuardrails(agentId: string) {
    // Query from DB
  }
  
  export async function initializeDefaultGuardrails(agentId: string) {
    // Create defaults
  }
  
  export async function updateGuardrails(agentId: string, updates: any) {
    // Update DB
  }
  
  export async function getDailySpending(agentId: string) {
    // Sum today's transactions
  }
  ```
- [ ] Implement `loadGuardrails()`
  - [ ] Query policies table by agent_id
  - [ ] Handle not found (return defaults)
  - [ ] Return full policy object
- [ ] Implement `initializeDefaultGuardrails()`
  - [ ] Set daily_limit = $1
  - [ ] Set per_tx_limit = $0.50
  - [ ] Set approval_threshold = $0.50
  - [ ] Initialize empty lists for domains/recipients
- [ ] Implement `updateGuardrails()`
  - [ ] Validate amounts are positive
  - [ ] Update DB
  - [ ] Return updated policy
  - [ ] Log change to events
- [ ] Implement `getDailySpending()`
  - [ ] Query transactions from 00:00 UTC today
  - [ ] Filter by agent_id and status=SUCCESS
  - [ ] Sum amounts
  - [ ] Return total
- [ ] Create `pages/api/guardrails/list.ts` endpoint
- [ ] Create `pages/api/guardrails/update.ts` endpoint
- [ ] Test all operations:
  ```bash
  curl http://localhost:3000/api/guardrails/list?agentId=xxx
  curl -X POST http://localhost:3000/api/guardrails/update \
    -d '{"agentId":"xxx","daily_limit":"2.00"}'
  ```
- [ ] Commit: "feat: implement guardrails database operations"

**Acceptance Criteria:**
- [ ] Can load guardrails for agent
- [ ] Default guardrails created for new agent
- [ ] Can update all guardrail fields
- [ ] Daily spending calculation works
- [ ] All queries use indexes
- [ ] Proper error handling

---

### Developer 2: #12 - Approval Workflow Backend
**Estimated Time:** 1 hour  
**Blocking:** #29, #33

- [ ] Create `lib/approval-workflow.ts`
  ```typescript
  export async function createApprovalRequest(
    transactionId: string,
    agentId: string,
    amount: string,
    recipient: string
  ) {
    // Create record in approvals table
  }
  
  export async function getPendingApprovals(agentId: string) {
    // Query pending approvals
  }
  
  export async function approveRequest(
    approvalId: string,
    approverEmail: string,
    memo?: string
  ) {
    // Update status to APPROVED
  }
  
  export async function rejectRequest(
    approvalId: string,
    approverEmail: string
  ) {
    // Update status to REJECTED
  }
  ```
- [ ] Implement `createApprovalRequest()`
  - [ ] Insert into approvals table
  - [ ] Set status = PENDING
  - [ ] Return approval ID
  - [ ] Log event: "approval_requested"
- [ ] Implement `getPendingApprovals()`
  - [ ] Query approvals with status=PENDING
  - [ ] Join with transactions for details
  - [ ] Return all pending for agent
- [ ] Implement `approveRequest()`
  - [ ] Update status = APPROVED
  - [ ] Set approved_at timestamp
  - [ ] Set approved_by email
  - [ ] Log event: "approval_granted"
  - [ ] Update agent state back to RUNNING
  - [ ] Trigger payment execution
- [ ] Implement `rejectRequest()`
  - [ ] Update status = REJECTED
  - [ ] Log event: "approval_rejected"
  - [ ] Update agent state back to RUNNING
  - [ ] Return to agent (don't execute payment)
- [ ] Create `pages/api/approvals/list.ts` endpoint
- [ ] Create `pages/api/approvals/approve.ts` endpoint
- [ ] Create `pages/api/approvals/reject.ts` endpoint
- [ ] Test approval flow:
  ```bash
  # Create approval
  curl -X POST http://localhost:3000/api/approvals/create \
    -d '{"transactionId":"xxx","agentId":"yyy","amount":"2.00"}'
  
  # Get pending
  curl http://localhost:3000/api/approvals/list?agentId=yyy
  
  # Approve
  curl -X POST http://localhost:3000/api/approvals/approve \
    -d '{"approvalId":"zzz","approverEmail":"user@example.com"}'
  ```
- [ ] Commit: "feat: implement approval workflow backend"

**Acceptance Criteria:**
- [ ] Approval records created when REQUIRES_APPROVAL
- [ ] Pending approvals queryable
- [ ] Can approve/reject with timestamp
- [ ] Agent state reflects approval status
- [ ] Agent resumes after approval
- [ ] All state changes logged

---

### 🛑 SYNC POINT #2 (Hour ~6)

**Dev 2 presents to team:**

- [ ] Demo #5: Wallet initializes from seed ✓
- [ ] Demo #6: Get balance from testnet ✓
- [ ] Demo #7: Send real payment, see tx hash ✓
- [ ] Demo #10: Policy engine approves/rejects ✓
- [ ] Demo #11: Load/update guardrails ✓
- [ ] Demo #12: Create approval request ✓

**If any fail:** Debug immediately, don't proceed

---

## 🤖 HOUR 6-12: AGENT + x402 INTEGRATION

### Developer 1: #14 - Agent Task Loop
**Estimated Time:** 1.5 hours  
**Blocking:** #15, #16, #17, #18

**Prerequisites:** #4 (Claude API), #5 (Wallet), #6 (Balance)

- [ ] Create `lib/agent.ts`
  ```typescript
  export class Agent {
    constructor(agentId: string) {
      this.agentId = agentId;
    }
    
    async runTaskLoop(task: Task) {
      // Main loop
    }
    
    async executeToolCall(toolName: string, params: any) {
      // Execute tool
    }
  }
  ```
- [ ] Implement `runTaskLoop()`
  - [ ] Load agent from DB (get state, budget, balance)
  - [ ] Initialize conversation with Claude
  - [ ] Add system prompt
  - [ ] Add task description
  - [ ] Call Claude API
  - [ ] Process response (extract tool calls)
  - [ ] For each tool call:
    - [ ] Execute tool
    - [ ] Get result
    - [ ] Add to conversation
    - [ ] Call Claude again with result
  - [ ] Repeat until:
    - [ ] Agent says task complete
    - [ ] Reach 50 iterations (safety limit)
    - [ ] Error occurs
  - [ ] Update task status in DB
  - [ ] Log completion event
- [ ] Implement state persistence
  - [ ] Save agent state after each iteration
  - [ ] Track current tool, input, output
  - [ ] Save conversation history
- [ ] Implement error handling
  - [ ] Catch Claude API errors
  - [ ] Catch tool execution errors
  - [ ] Log errors to events
  - [ ] Update agent status = "ERROR"
- [ ] Create `pages/api/agent/run.ts` endpoint
  ```typescript
  POST /api/agent/run
  Body: { taskId }
  Response: { status, result, events }
  ```
- [ ] Test agent initialization
  ```bash
  curl -X POST http://localhost:3000/api/agent/run \
    -d '{"taskId":"test-task-id"}'
  ```
- [ ] Verify state persisted to DB
- [ ] Commit: "feat: implement agent task loop with iteration tracking"

**Acceptance Criteria:**
- [ ] Agent initializes with task
- [ ] State persisted to DB per iteration
- [ ] Tool calls processed
- [ ] Stops after completion or 50 iterations
- [ ] Handles Claude API errors gracefully
- [ ] Iteration limit prevents infinite loops

---

### Developer 1: #15 - Tool Handlers
**Estimated Time:** 2 hours  
**Blocking:** #16

**Prerequisites:** #5-7 (WDK), #10-12 (Policy), #14 (Agent loop)

- [ ] Create `lib/agent-tools.ts` with all 6 tools
- [ ] Implement `get_wallet_balance` tool
  ```typescript
  async function handleGetWalletBalance() {
    const balance = await wallet.getBalance("USD₮");
    return { balance, timestamp: Date.now() };
  }
  ```
  - [ ] Call wallet.getBalance()
  - [ ] Return as { balance: "10.50" }
  - [ ] Include timestamp
  - [ ] Handle errors
- [ ] Implement `send_payment` tool
  ```typescript
  async function handleSendPayment(recipient: string, amount: string) {
    const result = await payment.send(recipient, amount);
    return { txHash: result.hash, status: "PENDING" };
  }
  ```
  - [ ] Validate recipient address
  - [ ] Call wallet.sendPayment()
  - [ ] Return tx hash + status
  - [ ] Handle insufficient balance error
  - [ ] Handle network errors
- [ ] Implement `check_policy` tool
  ```typescript
  async function handleCheckPolicy(action: string, amount: string, recipient: string) {
    const result = await policyEngine.evaluate(agentId, action, amount, recipient);
    return { decision: result.decision, reason: result.reason };
  }
  ```
  - [ ] Call policy engine
  - [ ] Return decision + reason
  - [ ] Log policy evaluation
- [ ] Implement `make_http_request` tool
  ```typescript
  async function handleMakeHttpRequest(url: string, method: string, headers?: any, body?: any) {
    try {
      const response = await fetch(url, { method, headers, body });
      if (response.status === 402) {
        // Parse payment requirement
        return { status: 402, paymentRequired: parsedRequirement };
      }
      return { status: response.status, data: await response.json() };
    } catch (error) {
      return { status: 0, error: error.message };
    }
  }
  ```
  - [ ] Make HTTP request
  - [ ] Handle 402 response specially
  - [ ] Parse payment requirement from 402
  - [ ] Return response status + data
  - [ ] 30-second timeout
  - [ ] Handle network errors
- [ ] Implement `log_event` tool
  ```typescript
  async function handleLogEvent(eventType: string, details: any) {
    await logEvent(agentId, eventType, details);
    return { success: true, timestamp: Date.now() };
  }
  ```
  - [ ] Insert into events table
  - [ ] Return success
- [ ] Implement `get_task_context` tool
  ```typescript
  async function handleGetTaskContext() {
    return {
      taskId: currentTask.id,
      title: currentTask.title,
      description: currentTask.description,
      budget: agentState.budget,
      spent: agentState.spent,
      remaining: agentState.budget - agentState.spent,
      walletBalance: await wallet.getBalance()
    };
  }
  ```
  - [ ] Return current task info
  - [ ] Include budget info
  - [ ] Include wallet balance
  - [ ] Return all context agent needs

- [ ] Register all tools with Claude
  ```typescript
  const tools = [
    { name: "get_wallet_balance", ..., handler: handleGetWalletBalance },
    { name: "send_payment", ..., handler: handleSendPayment },
    // ... rest
  ];
  ```
- [ ] Update agent loop to call tool handlers
- [ ] Add validation to all tools
  - [ ] Validate input types
  - [ ] Validate address formats
  - [ ] Check for nulls/undefined
- [ ] Test each tool individually
  ```bash
  # Test balance
  curl http://localhost:3000/api/tools/test?tool=get_wallet_balance
  
  # Test policy check
  curl -X POST http://localhost:3000/api/tools/test \
    -d '{"tool":"check_policy","action":"x402_payment","amount":"0.03","recipient":"0x..."}'
  ```
- [ ] Test tool execution in agent loop
- [ ] Verify tool results added to conversation
- [ ] Commit: "feat: implement all 6 agent tools"

**Acceptance Criteria:**
- [ ] All 6 tools implemented
- [ ] Tools return correct TypeScript types
- [ ] Error messages clear and actionable
- [ ] No private keys exposed
- [ ] make_http_request handles 402 specially

---

### Developer 1: #16 - Detect & Handle x402 Payments in Agent
**Estimated Time:** 1.5 hours  
**Blocking:** #32, #33, #34

**Prerequisites:** #15 (Tool handlers), #10 (Policy engine), #7 (Send payment)

- [ ] Update agent loop to handle HTTP 402 specially
  ```typescript
  // In agent loop, after tool call
  if (toolResult.status === 402 && toolResult.paymentRequired) {
    // Handle x402 flow
  }
  ```
- [ ] Implement x402 detection
  - [ ] Check if response status === 402
  - [ ] Check for payment requirement in headers or body
  - [ ] Extract: amount, recipient, reason
  - [ ] Log event: "http_402_received"
  - [ ] Parse requirement into structured object
- [ ] Implement policy evaluation
  - [ ] Call policy engine with extracted amount + recipient
  - [ ] Log event: "policy_evaluation_started"
  - [ ] Await decision
  - [ ] Log event: "policy_approved" | "policy_rejected" | "policy_requires_approval"
- [ ] Implement APPROVED flow
  - [ ] Call send_payment tool
  - [ ] Log event: "payment_started"
  - [ ] Get tx hash
  - [ ] Log event: "payment_confirmed"
  - [ ] Construct retry request:
    - [ ] Same URL as original
    - [ ] Same method/headers/body
    - [ ] Add payment proof (tx hash)
  - [ ] Call make_http_request again
  - [ ] Log event: "api_request_retried"
  - [ ] Process response (should be 200)
  - [ ] Log event: "data_received"
  - [ ] Continue agent loop with new data
- [ ] Implement REJECTED flow
  - [ ] Log event: "policy_rejected"
  - [ ] Add to agent conversation: "Payment rejected: [reason]. Try alternative approach."
  - [ ] Continue agent loop (let agent decide next action)
  - [ ] Don't attempt payment
- [ ] Implement REQUIRES_APPROVAL flow
  - [ ] Log event: "approval_requested"
  - [ ] Create approval request in DB
  - [ ] Update agent state = "AWAITING_APPROVAL"
  - [ ] Pause agent loop
  - [ ] Wait for human approval (check DB periodically)
  - [ ] When approved:
    - [ ] Resume from this point
    - [ ] Execute send_payment
    - [ ] Retry API request
    - [ ] Continue agent loop
  - [ ] When rejected:
    - [ ] Add to conversation: "Payment denied by approver"
    - [ ] Continue agent loop (try alternative)
- [ ] Add escape hatch
  - [ ] Max 3 payment attempts per API
  - [ ] Prevent 402 retry loop
  - [ ] If keeps getting 402, give up and try something else
- [ ] Test full x402 flow (will test in M6 integration)
- [ ] Commit: "feat: implement x402 payment detection and handling in agent"

**Acceptance Criteria:**
- [ ] Agent recognizes HTTP 402 from make_http_request
- [ ] Parses payment requirement correctly
- [ ] Calls policy engine before paying
- [ ] Retries after payment without user intervention
- [ ] Continues task after successful payment
- [ ] Pauses for approval when needed
- [ ] Logs rejection if rejected

---

### Developer 3: #19 - HTTP 402 Handler Backend
**Estimated Time:** 1 hour  
**Blocking:** #20, #21, #32

**Prerequisites:** #2 (Supabase), #1 (Next.js)

- [ ] Create `pages/api/x402-request.ts`
  ```typescript
  export async function POST(req: Request) {
    const { url, method = "GET", headers, body } = req.body;
    
    // Make HTTP request
    const response = await fetch(url, { method, headers, body, timeout: 30000 });
    
    // If 402, parse and log
    if (response.status === 402) {
      const paymentReq = parsePaymentRequirement(response);
      logTo402Table(paymentReq);
      return { status: 402, paymentRequired: paymentReq };
    }
    
    // Otherwise return as-is
    return { status: response.status, data: await response.json() };
  }
  ```
- [ ] Implement `parsePaymentRequirement()`
  - [ ] Check headers for x402 fields
  - [ ] Check body for payment details
  - [ ] Extract: amount, recipient, reason
  - [ ] Return structured object
- [ ] Implement 402 logging
  - [ ] Store in database or in-memory
  - [ ] Track: url, amount, recipient, timestamp
  - [ ] Generate unique requirement ID
- [ ] Add timeout (30 seconds)
  - [ ] Prevent hanging requests
  - [ ] Return 408 if timeout
- [ ] Add error handling
  - [ ] Network unreachable → 0 status
  - [ ] Invalid URL → error message
  - [ ] Timeout → 408 status
- [ ] Create endpoint
  ```typescript
  POST /api/x402-request
  Body: { url, method, headers, body }
  Response: { status, data OR paymentRequired }
  ```
- [ ] Test with dummy endpoint
  ```bash
  curl -X POST http://localhost:3000/api/x402-request \
    -d '{"url":"http://example.com/api","method":"GET"}'
  ```
- [ ] Commit: "feat: implement x402 HTTP 402 handler"

**Acceptance Criteria:**
- [ ] Can make HTTP requests to external APIs
- [ ] Recognizes HTTP 402 responses
- [ ] Extracts payment amount and recipient
- [ ] Stores 402 requirements
- [ ] Returns structured response to agent
- [ ] 30-second timeout
- [ ] Error handling for network issues

---

### Developer 3: #20 - Paid API Endpoint for Demo
**Estimated Time:** 1 hour  
**Blocking:** #21, #32

**Prerequisites:** #2 (Supabase)

- [ ] Create `pages/api/paid-data.ts`
  ```typescript
  export async function GET(req: Request) {
    const { cost } = req.query; // e.g., ?cost=0.03
    const walletAddress = req.headers["x-wallet"] || "unknown";
    
    // Check if this wallet has already paid
    if (hasPaid(walletAddress, cost)) {
      return { status: 200, data: generateMockData() };
    }
    
    // Otherwise, return 402
    return {
      status: 402,
      headers: {
        "x-payment-required": cost,
        "x-payment-recipient": "0x...",
        "x-payment-reason": "Access market data"
      }
    };
  }
  ```
- [ ] Implement `hasPaid()`
  - [ ] Check in-memory map or database
  - [ ] Look up: walletAddress → paid amounts
  - [ ] If matching cost found, return true
- [ ] Implement `generateMockData()`
  - [ ] Return realistic market data (e.g., ETH price)
  - [ ] JSON format
  - [ ] Example:
    ```json
    {
      "symbol": "ETH",
      "price": 2500.50,
      "24h_change": 3.2,
      "market_cap": 300000000000
    }
    ```
- [ ] Implement in-memory payment tracking
  - [ ] Simple map: `{ "0x...": ["0.03", "0.05"] }`
  - [ ] Check if amount in array before returning 402
  - [ ] Add amount to array after payment
- [ ] Add x402 headers to 402 response
  - [ ] x-payment-required: amount
  - [ ] x-payment-recipient: wallet address
  - [ ] x-payment-reason: reason
- [ ] Add cost parameter
  - [ ] GET /api/paid-data?cost=0.03
  - [ ] Returns different payment amounts
  - [ ] Useful for testing different scenarios
- [ ] Test endpoint
  ```bash
  # First call (no payment)
  curl http://localhost:3000/api/paid-data?cost=0.03
  # Returns 402
  
  # Add to paid list manually (or via agent payment)
  # Second call (after "payment")
  curl http://localhost:3000/api/paid-data?cost=0.03 \
    -H "x-wallet: 0x..."
  # Returns 200 + data
  ```
- [ ] Create reset endpoint for demo (optional)
  ```typescript
  POST /api/paid-data/reset
  // Clear payment tracking
  ```
- [ ] Commit: "feat: implement paid API endpoint with x402 challenges"

**Acceptance Criteria:**
- [ ] Endpoint at GET /api/paid-data
- [ ] Returns HTTP 402 with payment requirement (first call)
- [ ] Configurable cost via query param
- [ ] Returns HTTP 200 + data after "payment"
- [ ] Mock data is realistic
- [ ] Idempotent after payment

---

### Developer 3: #21 - Payment Retry Logic
**Estimated Time:** 1 hour  
**Blocking:** #32

**Prerequisites:** #19 (HTTP 402 handler), #20 (Paid API)

- [ ] Create `pages/api/x402-retry.ts`
  ```typescript
  export async function POST(req: Request) {
    const { original_request_id, payment_tx_hash, original_url } = req.body;
    
    // Verify payment
    const paymentValid = await verifyPayment(payment_tx_hash);
    if (!paymentValid) {
      return { status: 400, error: "Payment verification failed" };
    }
    
    // Record payment in paid API
    recordPayment(payment_tx_hash);
    
    // Replay original request
    const response = await fetch(original_url, /* ...original params... */);
    
    return { status: response.status, data: await response.json() };
  }
  ```
- [ ] Implement `verifyPayment()`
  - [ ] Look up tx hash in transactions table
  - [ ] Check status = "SUCCESS"
  - [ ] Check amount matches payment requirement
  - [ ] Check recipient matches requirement
  - [ ] Return true if all match
- [ ] Implement `recordPayment()`
  - [ ] Store tx hash as "paid" in paid-data endpoint
  - [ ] So next request to /api/paid-data returns 200
- [ ] Implement retry logic
  - [ ] Use original URL + method + headers + body
  - [ ] Add authorization header or param with tx hash
  - [ ] Make request
  - [ ] Return response to agent
- [ ] Add logging
  - [ ] Log event: "x402_retry_started"
  - [ ] Log event: "x402_retry_succeeded" | "x402_retry_failed"
- [ ] Add error handling
  - [ ] Invalid tx hash → 400 error
  - [ ] Payment not found → 400 error
  - [ ] Retry request fails → propagate error
  - [ ] Timeout → 408 error
- [ ] One-time payment protection
  - [ ] Mark payment as "used"
  - [ ] Prevent duplicate retries with same tx hash
- [ ] Test retry flow
  ```bash
  curl -X POST http://localhost:3000/api/x402-retry \
    -d '{
      "original_request_id": "req-123",
      "payment_tx_hash": "0x...",
      "original_url": "http://localhost:3000/api/paid-data"
    }'
  # Should return 200 + data
  ```
- [ ] Commit: "feat: implement x402 payment retry logic"

**Acceptance Criteria:**
- [ ] Retry endpoint verifies payment was made
- [ ] Replays original request after payment
- [ ] Returns 200 + data if payment successful
- [ ] Returns clear error if payment verification fails
- [ ] Logs retry outcome to events
- [ ] One-time payment (no duplicate retries)

---

### Developer 4: #23 - Dashboard Basic Layout
**Estimated Time:** 1 hour  
**Blocking:** #24, #25, #26, #27, #28, #29, #30

**Prerequisites:** #1 (Next.js)

- [ ] Create main dashboard layout
  ```typescript
  // app/dashboard/layout.tsx
  export default function DashboardLayout({ children }) {
    return (
      <div className="flex h-screen">
        <Sidebar />
        <div className="flex-1 flex flex-col">
          <Navbar />
          <main className="flex-1 overflow-auto p-6">
            {children}
          </main>
        </div>
      </div>
    );
  }
  ```
- [ ] Create `components/Sidebar.tsx`
  - [ ] Links to: Home, Tasks, Wallet, Guardrails, Activity
  - [ ] Active state highlighting
  - [ ] Logo at top
  - [ ] Responsive (collapse on mobile)
  - [ ] Uses shadcn/ui components
- [ ] Create `components/Navbar.tsx`
  - [ ] Agent status indicator (IDLE, RUNNING, PAUSED, AWAITING_APPROVAL)
  - [ ] Color coding: green = IDLE, blue = RUNNING, yellow = PAUSED, red = AWAITING_APPROVAL
  - [ ] User menu (mock for now)
  - [ ] Responsive
- [ ] Create 5 main pages (empty for now):
  - [ ] `app/dashboard/page.tsx` (home/overview)
  - [ ] `app/dashboard/tasks/page.tsx`
  - [ ] `app/dashboard/wallet/page.tsx`
  - [ ] `app/dashboard/guardrails/page.tsx`
  - [ ] `app/dashboard/activity/page.tsx`
- [ ] Style with Tailwind + shadcn/ui
  - [ ] Consistent color scheme
  - [ ] Proper spacing and typography
  - [ ] Mobile responsive
- [ ] Test navigation
  ```bash
  npm run dev
  # Visit http://localhost:3000/dashboard
  # Click through all pages (they'll be empty)
  ```
- [ ] Commit: "feat: create dashboard layout and navigation"

**Acceptance Criteria:**
- [ ] 5 pages exist and navigate
- [ ] Sidebar has all links
- [ ] Agent status in navbar
- [ ] Responsive design
- [ ] No console errors
- [ ] shadcn/ui components used

---

### Developer 4: #24 - Dashboard Home Page
**Estimated Time:** 1.5 hours  
**Blocking:** None (but needed for MVP)

**Prerequisites:** #23 (Layout), #6 (Balance), #14 (Agent)

- [ ] Create `app/dashboard/page.tsx` (home overview)
- [ ] Add agent status widget
  ```typescript
  <Card>
    <CardTitle>Agent Status</CardTitle>
    <div className="text-2xl font-bold">
      {agentStatus} {statusIcon}
    </div>
  </Card>
  ```
  - [ ] Display: IDLE, RUNNING, PAUSED, or AWAITING_APPROVAL
  - [ ] Color coding
  - [ ] Icon for each status
- [ ] Add current task widget
  - [ ] Display task title
  - [ ] Display progress (if available)
  - [ ] Show "No active task" if none
- [ ] Add USD₮ balance widget
  - [ ] Large, prominent display
  - [ ] Fetch from /api/wallet/balance
  - [ ] Refresh button
  - [ ] Loading state
- [ ] Add daily budget widget
  - [ ] Show: daily_limit, spent today, remaining
  - [ ] Progress bar for spending
  - [ ] Color: green (safe), yellow (warning), red (limit exceeded)
- [ ] Add quick stats
  - [ ] Today's transaction count
  - [ ] Total transferred today
  - [ ] Next approved payment amount (if approval pending)
- [ ] Add recent activity section
  - [ ] Last 5 events from events table
  - [ ] Event type icon + description
  - [ ] Timestamp
  - [ ] Clickable to jump to Activity page
- [ ] Implement real-time updates
  - [ ] Fetch balance every 5 seconds
  - [ ] Subscribe to events (or poll)
  - [ ] Update widgets when data changes
  - [ ] Use React hooks (useState, useEffect)
- [ ] Add loading states
  - [ ] Skeleton loaders while fetching
  - [ ] Error messages if fetch fails
- [ ] Test page
  ```bash
  npm run dev
  # Visit http://localhost:3000/dashboard
  # Should show all widgets with real data
  ```
- [ ] Commit: "feat: create dashboard home page with widgets"

**Acceptance Criteria:**
- [ ] All widgets render
- [ ] Fetch real data from APIs
- [ ] Real-time updates work
- [ ] Loading states shown
- [ ] Error handling
- [ ] Mobile responsive

---

### Developer 2 + Dev 1: Support & Debug

While Dev 4 works on dashboard, Dev 2 and Dev 1:
- [ ] Support each other on blockers
- [ ] Debug any issues in #5-7, #10-12, #14-16
- [ ] Create tests for tools and policy engine
- [ ] Document setup in README
- [ ] Verify everything still working

---

### 🛑 SYNC POINT #3 (Hour ~12)

**CRITICAL GO/NO-GO CHECKPOINT:**

**Issue #32: Full x402 Flow End-to-End Test**

All 4 developers test together:

1. **Setup:**
   - [ ] Agent initialized with task
   - [ ] Paid API endpoint running
   - [ ] Policy engine active
   - [ ] WDK wallet funded
   - [ ] Dashboard accessible

2. **Test Scenario A: Small Payment (Should Succeed)**
   ```
   User task: "Check market data. Budget: $0.50"
   ↓
   Agent runs → discovers /api/paid-data ($0.03)
   ↓
   API returns: HTTP 402
   ↓
   Agent: Calls policy engine
   Policy: "$0.03 < $0.50 limit" → APPROVED
   ↓
   Agent: Sends real payment via WDK
   Blockchain: Transaction confirmed (tx hash: 0x...)
   ↓
   Agent: Retries API with payment
   API: Returns HTTP 200 + market data
   ↓
   Agent: Processes data, completes task
   ↓
   Dashboard: Shows all events in real-time
   ```
   - [ ] Payment executes successfully ✓
   - [ ] Retry succeeds ✓
   - [ ] Task completes ✓
   - [ ] All events logged ✓

3. **If #32 FAILS:**
   - [ ] **STOP EVERYTHING**
   - [ ] Debug the issue NOW
   - [ ] Do not proceed to other features
   - [ ] This is the core functionality
   - [ ] Likely blockers:
     - [ ] WDK payment not executing
     - [ ] Policy engine not called
     - [ ] Agent loop stuck
     - [ ] Retry logic not working
     - [ ] 402 parsing broken
   - [ ] Fix in order of priority
   - [ ] Re-test until passing

4. **If #32 PASSES:**
   - [ ] ✨ **Proceed to remaining features**
   - [ ] **You will likely win the hackathon**
   - [ ] Continue with #33, #34 (edge cases)
   - [ ] Then complete #25, #28, #30, #35-39 (polish)

---

## 💨 HOUR 12-20: DASHBOARD COMPLETION + EDGE CASES

### Developer 4: #25 - Tasks Page (P1 - Optional)
**Estimated Time:** 45 minutes

- [ ] Create list view of all tasks
- [ ] Filter by status
- [ ] Create new task form
- [ ] View task details
- [ ] Skip if time-pressed

### Developer 4: #26 - Wallet Page
**Estimated Time:** 45 minutes

- [ ] Large balance display
- [ ] Wallet address (copyable)
- [ ] Transaction history table
- [ ] Sortable columns
- [ ] Status indicators

### Developer 4: #27 - Guardrails Page
**Estimated Time:** 45 minutes

- [ ] Display all policy values
- [ ] Editable form
- [ ] Save to backend
- [ ] Form validation
- [ ] Confirmation on save

### Developer 4: #29 - Human Approval UI
**Estimated Time:** 1 hour

- [ ] Modal/page showing pending approval
- [ ] Amount, recipient, reason
- [ ] Approve/Reject buttons
- [ ] Memo field (optional)
- [ ] Persists decision
- [ ] Auto-updates when approval received

### Developer 1: #17 - Financial Action Detection (P1 - Optional)
**Estimated Time:** 1 hour

- [ ] Detect "Send X USD₮ to ADDRESS" in agent reasoning
- [ ] Extract amount and recipient
- [ ] Call policy engine
- [ ] Execute transfer if approved
- [ ] Pause if approval needed
- [ ] Error if rejected

### Developer 1: #18 - System Prompt (P1 - Optional)
**Estimated Time:** 45 minutes

- [ ] Polish system prompt
- [ ] Add examples
- [ ] Clarify tool descriptions
- [ ] Warn against bypassing policies
- [ ] Keep under 1000 tokens

### Developer 4: #28 - Activity Feed (P1 - Optional)
**Estimated Time:** 1 hour

- [ ] Real-time event feed
- [ ] Event type icons
- [ ] Human-readable descriptions
- [ ] Filter by type
- [ ] Auto-scroll to latest
- [ ] Skip if time-pressed

### Developer 4: #30 - Real-Time Updates (P1 - Optional)
**Estimated Time:** 1 hour

- [ ] SSE or Supabase Realtime
- [ ] Subscribe to agent state
- [ ] Subscribe to events
- [ ] Subscribe to transactions
- [ ] Update UI without refresh
- [ ] Skip if time-pressed

---

## 🔗 HOUR 18-23: INTEGRATION & TESTING

### Developer 1 + 3: #31 - Connect Agent ↔ Dashboard
**Estimated Time:** 1.5 hours

- [ ] API: POST /api/agent/task → start task
- [ ] API: GET /api/agent/status → get state
- [ ] API: GET /api/events → get event log
- [ ] API: POST /api/approvals/:id → approve/reject
- [ ] Frontend: Call these APIs
- [ ] All endpoints tested

### Developer 2 + 4: #33 - Test Approval Workflow
**Estimated Time:** 45 minutes

- [ ] Set approval_threshold = $1
- [ ] Task with $2 payment
- [ ] Agent pauses (AWAITING_APPROVAL)
- [ ] Dashboard shows approval
- [ ] User clicks "Approve"
- [ ] Agent resumes
- [ ] Payment executes
- [ ] Task completes

### Developer 1 + 2: #34 - Test Policy Rejection
**Estimated Time:** 45 minutes

- [ ] Set daily_limit = $0.10, spent $0.08
- [ ] x402 charges $0.05
- [ ] Policy: REJECTED (would exceed)
- [ ] Agent doesn't pay
- [ ] Event logged
- [ ] Agent continues

---

## 🎬 HOUR 23-25: DEMO + SUBMISSION

### Developer 4: #35 - Demo Scenario Script
**Estimated Time:** 30 minutes

- [ ] Document demo steps
- [ ] Test scenario A (small payment)
- [ ] Test scenario B (large payment)
- [ ] Reset wallet between tests
- [ ] Time each: max 3 minutes

### Developer 4: #36 - Record Demo Video
**Estimated Time:** 30 minutes

- [ ] Screen recording
- [ ] Narration: what's happening each step
- [ ] Show both scenarios
- [ ] Upload to GitHub

### Developer 4: #37 - Write README
**Estimated Time:** 45 minutes

- [ ] Project overview
- [ ] WDK Track 1 alignment
- [ ] Architecture diagram
- [ ] Setup instructions (clean clone)
- [ ] .env.example explained
- [ ] How to run demo

### Developer 4: #38 - WDK Integration Permalinks
**Estimated Time:** 30 minutes

- [ ] List all WDK files:line numbers
- [ ] Wallet init, balance, transfer
- [ ] MCP server setup
- [ ] Package versions

### Developer 4: #39 - Submission Checklist
**Estimated Time:** 15 minutes

- [ ] Verify all requirements met
- [ ] README complete
- [ ] Video recorded
- [ ] GitHub repo clean
- [ ] No secrets in repo
- [ ] Submit!

---

## ✅ FINAL CHECKLIST

### Code Quality
- [ ] No console errors
- [ ] No warnings in build
- [ ] TypeScript strict mode passing
- [ ] All imports resolve
- [ ] No unused variables
- [ ] No hardcoded secrets

### Functionality
- [ ] Wallet initializes ✓
- [ ] Balance retrieves ✓
- [ ] Payment sends ✓
- [ ] Policy engine works ✓
- [ ] Agent loop runs ✓
- [ ] x402 flow works ✓
- [ ] Dashboard shows data ✓
- [ ] Approvals work ✓
- [ ] Events logged ✓

### Git & Repo
- [ ] All code committed
- [ ] .env.example has all vars
- [ ] README complete
- [ ] No .env committed
- [ ] No node_modules committed
- [ ] Public repo

### Demo
- [ ] Video recorded (3-5 min)
- [ ] Both scenarios shown
- [ ] Audio clear
- [ ] Dashboard visible
- [ ] Narration explains flow

### Submission
- [ ] README with setup
- [ ] WDK integration links
- [ ] Package versions listed
- [ ] Network details documented
- [ ] Contract addresses included
- [ ] Demo video uploaded
- [ ] Submission issue created

---

## 🚨 CRITICAL MOMENTS

| Time | Checkpoint | Action if Fail |
|------|-----------|---|
| Hour 2 | M0 complete | Debug immediately, don't proceed |
| Hour 6 | #5-7 working | Block all dependent work |
| Hour 12 | #32 GO/NO-GO | Full debug session, don't continue |
| Hour 18 | API integration | Test endpoints one by one |
| Hour 24 | Demo ready | Record ASAP, don't wait |

---

## 📋 DEVELOPER DAILY STANDUPS

### Hour 2 Standup
- [ ] Dev 1: "Claude API client ready"
- [ ] Dev 2: "WDK working, balance retrieved"
- [ ] Dev 3: "Supabase schema created"
- [ ] Dev 4: "Next.js running at localhost:3000"

### Hour 6 Standup
- [ ] Dev 1: "Agent loop skeleton ready"
- [ ] Dev 2: "Wallet init, balance, send all working"
- [ ] Dev 3: "HTTP 402 handler ready"
- [ ] Dev 4: "Dashboard layout done"

### Hour 12 Standup (GO/NO-GO)
- [ ] ALL: "#32 Full x402 flow test PASSED ✓"
- [ ] If FAIL: "Debugging [specific issue]"

### Hour 18 Standup
- [ ] Dev 1+3: "API integration complete"
- [ ] Dev 2+4: "Approval workflow tested"
- [ ] All: "Remaining dashboard features"

### Hour 24 Standup
- [ ] Dev 4: "Demo video recorded, README written"
- [ ] ALL: "Submission checklist complete"
- [ ] ALL: "SUBMIT!"

---

## 🎯 SUCCESS DEFINITION

**By Sunday 12PM you have:**

✅ Working agent that autonomously pays for x402 APIs using WDK  
✅ Dashboard showing real-time activity  
✅ Policy engine enforcing spending limits  
✅ Human approval for high-value payments  
✅ Full audit trail in database  
✅ Demo video showing it working  
✅ README with setup instructions  
✅ WDK integration permalinks documented  

**If you have all 8 of these:** You're competitive for $1,000 USDt.

---

## 💪 You Got This!

The path is clear, the issues are numbered, the dependencies are mapped.

**Key to success:**
1. Parallel work (don't wait for others)
2. Respect the blockers (know who depends on you)
3. Test early (don't integrate broken code)
4. Checkpoint regularly (catch issues fast)
5. Focus on MVP (skip P1/P2 if time-pressed)

**Saturday 12PM → Sunday 12PM**

**Go build it. 🚀**

---

**Last Updated:** 2026-08-22  
**Total Task Count:** 200+ checkboxes across 39 issues  
**Estimated Hours:** 25 hours (includes buffer)
