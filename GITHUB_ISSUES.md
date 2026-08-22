# AgentPay - GitHub Issues Breakdown

## Project Overview
AgentPay is a financial permission layer for autonomous AI agents built with WDK (Wallet Development Kit) for the Tether WDK Track 1.

**Team:** 4 developers  
**Duration:** Hackathon weekend (48 hours)  
**Primary Goal:** Working MVP demo showing agent autonomously paying for x402 API while respecting financial policies  

---

## Milestones

### M0 - Project Foundation
### M1 - WDK Wallet Integration  
### M2 - Policy Engine & Guardrails
### M3 - Agent Runtime
### M4 - x402 & Payments Integration
### M5 - Dashboard & Frontend
### M6 - End-to-End Integration
### M7 - Demo & Submission

---

## Labels to Create
- `agent` - Agent runtime and task logic
- `wdk` - WDK wallet integration
- `x402` - x402 payment protocol
- `policy` - Policy engine and guardrails
- `backend` - Backend infrastructure
- `frontend` - Dashboard and UI
- `database` - Database schema and queries
- `security` - Security and safety requirements
- `integration` - Cross-component integration
- `demo` - Demo preparation
- `P0` - Critical for MVP
- `P1` - Improves MVP
- `P2` - Polish/nice-to-have

---

## MILESTONE M0 - Project Foundation

### [FOUNDATION] Initialize Next.js + Node.js project structure
**Owner:** Developer 4 (Dashboard/Submission)  
**Milestone:** M0  
**Priority:** P0  
**Status:** Ready  

**Description:**
Set up the project monorepo structure with:
- Next.js app (frontend + API routes)
- TypeScript configuration
- Environment file templates (.env.example)
- Node.js 22.18.0+ requirement documentation
- Tailwind CSS + shadcn/ui setup

**Acceptance Criteria:**
- [ ] Next.js 14+ project initialized with TypeScript
- [ ] Tailwind CSS configured with shadcn/ui
- [ ] .env.example with all required variables (RPC, Supabase, x402, Claude API, etc.)
- [ ] Node.js version check in package.json (engines field)
- [ ] Basic folder structure: /app, /components, /lib, /api, /public
- [ ] README.md with setup instructions (will be expanded later)

**Dependencies:** None (start here)  
**Labels:** `backend`, `frontend`, `P0`  

---

### [FOUNDATION] Set up Supabase database schema
**Owner:** Developer 3 (x402/Backend)  
**Milestone:** M0  
**Priority:** P0  
**Status:** Ready  

**Description:**
Design and initialize Supabase PostgreSQL schema for:
- `agents` table (id, name, status, wallet_address, daily_budget, approval_threshold)
- `tasks` table (id, agent_id, title, status, created_at, completed_at)
- `transactions` table (id, agent_id, type, amount, recipient, status, timestamp, tx_hash)
- `events` table (id, agent_id, event_type, details, timestamp)
- `policies` table (id, agent_id, daily_limit, per_tx_limit, blocked_domains, allowed_domains)
- `approvals` table (id, transaction_id, status, approved_by, approved_at)

**Acceptance Criteria:**
- [ ] All tables created in Supabase with correct schema
- [ ] Foreign key relationships established
- [ ] RLS (Row Level Security) policies defined (allow service role access)
- [ ] Indexes on frequently queried columns (agent_id, status, timestamp)
- [ ] Migration script or schema dump documented
- [ ] Supabase connection URL in .env.example

**Dependencies:** None (parallel with M0-1)  
**Technical Notes:**
- Keep schema simple; no complex relations
- Do not store private keys or secrets
- Supabase.js client should be used in backend only
- Timestamp fields should use TIMESTAMPTZ

**Labels:** `database`, `backend`, `P0`  

---

### [FOUNDATION] Set up WDK CLI project and MCP server
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M0  
**Priority:** P0  
**Status:** Ready  

**Description:**
Initialize WDK CLI in the project and prepare MCP server integration:
- Install @tetherto/wdk and @tetherto/wdk-cli packages
- Create dedicated wallet config directory
- Document WDK CLI commands needed (create wallet, check balance, send transfer)
- Set up MCP server configuration for Agent integration
- Create test wallet for hackathon (use testnet, never real money)

**Acceptance Criteria:**
- [ ] @tetherto/wdk@latest and @tetherto/wdk-cli@latest installed
- [ ] WDK CLI can be invoked: `wdk wallet list`
- [ ] Test wallet created (seed stored securely in .env)
- [ ] WDK MCP server configuration file created
- [ ] Documentation of which chains are available for testing
- [ ] Node.js 22.18.0+ verified to work with WDK

**Dependencies:** M0-1 (basic project setup)  
**Technical Notes:**
- Use testnet only (e.g., Ethereum Sepolia, Solana devnet)
- Wallet seed phrase must be in .env, never committed
- Test that balance retrieval works with `wdk wallet balance`
- Document USD₮ contract address on chosen testnet

**Labels:** `wdk`, `security`, `P0`  

---

### [FOUNDATION] Set up Claude API client and tool definitions
**Owner:** Developer 1 (AI Agent)  
**Milestone:** M0  
**Priority:** P0  
**Status:** Ready  

**Description:**
Initialize Claude API integration and define tool schemas that the agent will use:
- Install @anthropic-ai/sdk
- Create Claude client wrapper
- Define tool schema JSON for:
  - `get_wallet_balance` (returns USD₮ balance)
  - `send_payment` (sends USD₮ to address)
  - `check_policy` (validates financial action against guardrails)
  - `make_http_request` (handles x402 responses)
  - `get_agent_task` (retrieves current task)
- Store system prompt template in code (to be refined later)

**Acceptance Criteria:**
- [ ] @anthropic-ai/sdk@latest installed
- [ ] Claude API key in .env.example
- [ ] Tool definitions in TypeScript with proper schemas
- [ ] Client initialization code tested (can call Claude)
- [ ] Basic system prompt skeleton created
- [ ] Error handling for API failures

**Dependencies:** M0-1 (basic project setup)  
**Technical Notes:**
- Use Claude API, not Claude web
- Tool schemas must match what Agent will actually call
- Keep tool definitions in separate file for clarity

**Labels:** `agent`, `backend`, `P0`  

---

## MILESTONE M1 - WDK Wallet Integration

### [WDK] Create wallet initialization and connection handler
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M1  
**Priority:** P0  
**Status:** Ready  

**Description:**
Build the core wallet handler that manages wallet initialization and unlocking:
- Function to initialize or recover existing wallet from seed
- Function to unlock wallet for operations
- Store wallet instance in memory or session
- Log wallet address and network info
- Security: Never expose private key; use WDK's key management

**Acceptance Criteria:**
- [ ] Wallet can be initialized from seed phrase
- [ ] Wallet can be unlocked without exposing seed
- [ ] Wallet address retrievable and logged in events
- [ ] Network name retrievable (testnet name)
- [ ] Works with test wallet from M0-3
- [ ] Error handling for invalid seeds

**Dependencies:** M0-3 (WDK setup)  
**Technical Notes:**
- Use WDK's Bare module for wallet management
- Do not implement custom key management
- Wallet should persist during agent session

**Labels:** `wdk`, `security`, `P0`  

---

### [WDK] Implement balance retrieval
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M1  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement function to fetch wallet balance in USD₮:
- Query balance for USD₮ (USDt) token on configured network
- Return balance as decimal number
- Handle network failures gracefully
- Cache balance for 5-10 seconds to avoid rate limiting
- Emit balance change event when called

**Acceptance Criteria:**
- [ ] Function returns current USD₮ balance (not just native gas)
- [ ] Balance formatted as decimal (e.g., "10.50")
- [ ] Network errors handled with retry
- [ ] Caching prevents excessive RPC calls
- [ ] Works with test wallet and testnet RPC
- [ ] Balance event stored in events table

**Dependencies:** M1-1 (wallet initialization)  
**Technical Notes:**
- USD₮ is an ERC-20 token on most chains
- Use WDK's token module for balance queries
- If testnet has mock USD₮, use its contract address
- Log all balance checks for audit trail

**Labels:** `wdk`, `backend`, `P0`  

---

### [WDK] Implement USD₮ transfer (send payment)
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M1  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement function to send USD₮ transfers:
- Accept recipient address and amount
- Validate recipient address format
- Construct and sign transaction using WDK
- Broadcast transaction to network
- Return transaction hash
- Poll for transaction confirmation (up to 30 seconds)

**Acceptance Criteria:**
- [ ] Can send USD₮ to valid address
- [ ] Returns transaction hash immediately
- [ ] Polls and confirms transaction status
- [ ] Validates address format before sending
- [ ] Handles insufficient balance error
- [ ] Handles network/gas errors gracefully
- [ ] Transaction recorded in transactions table

**Dependencies:** M1-1 (wallet initialization), M0-2 (database)  
**Technical Notes:**
- Use WDK's transfer module, not raw ethers/viem
- Set reasonable gas limits for testnet
- Log transaction to database immediately upon submission
- Do not rely on external explorer APIs; use WDK's status

**Labels:** `wdk`, `security`, `backend`, `P0`  

---

### [WDK] Implement transaction history retrieval
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M1  
**Priority:** P1  
**Status:** Ready  

**Description:**
Implement function to retrieve wallet transaction history:
- Fetch sent and received USD₮ transfers
- Include transaction hash, amount, recipient, timestamp, status
- Sort by timestamp (most recent first)
- Limit to last 50 transactions by default

**Acceptance Criteria:**
- [ ] Can retrieve sent transactions
- [ ] Can retrieve received transactions
- [ ] Returns tx hash, amount, address, timestamp, status
- [ ] Results sorted newest first
- [ ] Handles empty history gracefully
- [ ] Dashboard can display these transactions

**Dependencies:** M1-1 (wallet initialization)  
**Technical Notes:**
- Use WDK's indexer or chain RPC
- Cache results for 30 seconds
- Store retrieved transactions in local cache or database

**Labels:** `wdk`, `backend`, `P1`  

---

### [WDK] Document WDK integration in README
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M1  
**Priority:** P1  
**Status:** Ready  

**Description:**
Document the WDK integration points in the project README:
- List which @tetherto/wdk methods are used
- Show code snippets for wallet initialization, balance, transfer
- Link to WDK documentation
- Explain testnet setup and funded wallet requirement

**Acceptance Criteria:**
- [ ] README section "WDK Integration" created
- [ ] All WDK methods used listed with line numbers
- [ ] Code examples provided for key functions
- [ ] Setup instructions include wallet funding step
- [ ] Links to docs.wdk.tether.io provided

**Dependencies:** M1-1 through M1-4 (actual WDK implementation)  
**Labels:** `wdk`, `documentation`, `P1`  

---

## MILESTONE M2 - Policy Engine & Guardrails

### [POLICY] Build policy engine core evaluation logic
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M2  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement the policy engine that evaluates financial operations:
- Function `evaluatePolicy(agentId, action, amount, recipient)` → `{decision, reason}`
- Return decision: APPROVED, REJECTED, or REQUIRES_APPROVAL
- Check against all applicable guardrails
- Log policy evaluation to events table

**Decision Logic:**
```
1. Is recipient in allowed_recipients list? (if list exists)
   - NO → REJECTED (blocked recipient)
2. Is recipient in blocked_recipients list?
   - YES → REJECTED (explicitly blocked)
3. Is domain in blocked_domains? (if domain-based check applies)
   - YES → REJECTED (blocked domain)
4. Does amount exceed per_tx_limit?
   - YES → REJECTED (transaction too large)
5. Would payment exceed daily_limit (with remaining budget)?
   - YES → REJECTED (daily limit exceeded)
6. Is amount >= approval_threshold?
   - YES → REQUIRES_APPROVAL (needs human OK)
7. Otherwise → APPROVED
```

**Acceptance Criteria:**
- [ ] Policy evaluation function implemented
- [ ] All 6 checks above work correctly
- [ ] Returns decision + human-readable reason
- [ ] Handles missing guardrail gracefully (assume open)
- [ ] Policy evaluations logged to events table
- [ ] Unit tests for each decision type

**Dependencies:** M0-2 (policies table), M1-1 (wallet)  
**Technical Notes:**
- Policy logic must be deterministic, not LLM-based
- Decisions cannot be overridden by agent prompt
- Treat empty/null guardrails as "no restriction"
- Must reject invalid addresses before checking policies

**Labels:** `policy`, `security`, `backend`, `P0`  

---

### [POLICY] Implement guardrails database operations
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M2  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create database functions to read and update agent guardrails:
- Function to load guardrails for an agent
- Function to initialize default guardrails for new agent
- Function to update guardrails (daily_limit, per_tx_limit, etc.)
- Function to get daily spending (sum of today's transactions)

**Acceptance Criteria:**
- [ ] Can load guardrails from policies table
- [ ] Default guardrails created for new agents
- [ ] Can update all guardrail fields
- [ ] Daily spending calculation works correctly (by date)
- [ ] All queries use indexes for performance
- [ ] Proper error handling for missing agents

**Dependencies:** M0-2 (database schema)  
**Labels:** `database`, `policy`, `backend`, `P0`  

---

### [POLICY] Build approval workflow (human approval interface backend)
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M2  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement backend for human approval of high-value transactions:
- Function to create approval request (creates entry in approvals table)
- Function to query pending approvals for an agent
- Function to approve/reject approval request
- Update agent state to AWAITING_APPROVAL when approval is required
- Resume agent task when approval is complete

**Acceptance Criteria:**
- [ ] Approval records created in DB when REQUIRES_APPROVAL decision
- [ ] Pending approvals queryable by agent
- [ ] Can approve or reject with timestamp and approver ID
- [ ] Agent task state reflects approval status
- [ ] Agent can resume after approval completes

**Dependencies:** M0-2 (database), M2-1 (policy engine)  
**Technical Notes:**
- Approval is human decision, not automatic
- Agent should pause task loop while awaiting approval
- Store who approved and when for audit trail

**Labels:** `policy`, `backend`, `security`, `P0`  

---

### [POLICY] Implement daily spending tracker
**Owner:** Developer 2 (WDK/Wallet)  
**Milestone:** M2  
**Priority:** P1  
**Status:** Ready  

**Description:**
Implement tracking of daily spending to enforce daily limits:
- Query all transactions for agent from 00:00 UTC today
- Calculate total spent today
- Return remaining budget
- Log spending changes to events table

**Acceptance Criteria:**
- [ ] Can retrieve today's total spending
- [ ] Calculates remaining budget (daily_limit - spent)
- [ ] Uses UTC date boundary (not local timezone)
- [ ] Handles date rollover correctly at UTC midnight
- [ ] Spending logged to dashboard activity feed

**Dependencies:** M0-2 (transactions table), M2-2 (guardrails)  
**Labels:** `policy`, `backend`, `database`, `P1`  

---

## MILESTONE M3 - Agent Runtime

### [AGENT] Build agent task loop and state management
**Owner:** Developer 1 (AI Agent)  
**Milestone:** M3  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement the core agent execution loop:
- Load task from database or accept from API
- Initialize agent state (current_task, status, balance, budget)
- Run agent loop that:
  1. Calls Claude with system prompt and task
  2. Processes tool calls (execute tools, get results)
  3. Repeats until agent completes or reaches max iterations
  4. Store agent state and task progress in database
- Handle task completion and failure states

**Acceptance Criteria:**
- [ ] Agent can be initialized with a task
- [ ] State persisted to database (updated per loop iteration)
- [ ] Tool calls processed correctly
- [ ] Agent stops after task completion or 50 iterations max
- [ ] Agent state queryable at any time
- [ ] Handles Claude API errors gracefully

**Dependencies:** M0-1 (project setup), M0-4 (Claude client), M0-2 (database)  
**Technical Notes:**
- Agent should pause if awaiting approval (state = AWAITING_APPROVAL)
- Don't run forever; set iteration limit
- Store full conversation in database for audit
- Agent runs server-side; do not expose to browser

**Labels:** `agent`, `backend`, `P0`  

---

### [AGENT] Implement tool handlers for agent
**Owner:** Developer 1 (AI Agent)  
**Milestone:** M3  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement handlers for all tools the agent will call:
- `get_wallet_balance()` → calls WDK, returns current USD₮ balance
- `check_policy(action, amount, recipient)` → calls policy engine, returns decision
- `send_payment(recipient, amount)` → calls WDK transfer, returns tx hash
- `make_http_request(url, method, headers, body)` → handles x402 responses
- `log_event(event_type, details)` → stores to events table
- `get_task_context()` → returns current task info

**Acceptance Criteria:**
- [ ] All 6 tools implemented as Claude tool handlers
- [ ] Tools return correct TypeScript types
- [ ] Error messages clear and actionable
- [ ] Tools do not expose private keys
- [ ] make_http_request handles HTTP 402 (see M4-1)

**Dependencies:** M1 (WDK), M2 (policy engine), M0-2 (database)  
**Technical Notes:**
- Tool handlers should validate inputs before calling WDK/DB
- make_http_request should not automatically retry on 402; agent decides
- Return structured data; agent will interpret and act

**Labels:** `agent`, `backend`, `P0`  

---

### [AGENT] Detect and handle x402 payments in agent logic
**Owner:** Developer 1 (AI Agent)  
**Milestone:** M3  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement x402-specific logic in the agent:
- When HTTP 402 response received, parse payment requirement (details in M4-1)
- Extract: amount, recipient, reason
- Call policy engine to evaluate the payment
- If APPROVED, call send_payment tool and retry request
- If REJECTED, log rejection and try alternative approach
- If REQUIRES_APPROVAL, pause task and wait for human decision

**Acceptance Criteria:**
- [ ] Agent recognizes HTTP 402 responses from make_http_request
- [ ] Parses x402 payment headers/body correctly
- [ ] Calls policy engine before paying
- [ ] Retries request after payment without user intervention
- [ ] Continues task after successful payment
- [ ] Task pauses correctly when approval needed

**Dependencies:** M3-1 (task loop), M3-2 (tool handlers), M2-1 (policy), M4-1 (x402 spec)  
**Technical Notes:**
- x402 response structure defined in M4-1; coordinate with Dev 3
- Agent should not get stuck in 402 retry loop; add escape hatch
- Log each payment decision for audit trail

**Labels:** `agent`, `x402`, `integration`, `P0`  

---

### [AGENT] Implement financial action detection (direct payments)
**Owner:** Developer 1 (AI Agent)  
**Milestone:** M3  
**Priority:** P1  
**Status:** Ready  

**Description:**
Enable agent to handle direct financial instructions (e.g., "Send 2 USD₮ to 0x123"):
- Add system prompt guidance to detect financial instructions
- Parse recipient address and amount from agent reasoning
- Call check_policy before send_payment
- Log as explicit financial action (not API payment)
- Provide clear feedback if rejected

**Acceptance Criteria:**
- [ ] Agent can interpret "Send X USD₮ to ADDRESS" from task
- [ ] Calls policy engine for approval
- [ ] Executes transfer only if APPROVED
- [ ] Handles REQUIRES_APPROVAL by pausing
- [ ] Clear error message if REJECTED
- [ ] Transaction recorded distinctly as "direct_transfer"

**Dependencies:** M3-1 (task loop), M3-2 (tool handlers)  
**Labels:** `agent`, `policy`, `P1`  

---

### [AGENT] Create system prompt for agent
**Owner:** Developer 1 (AI Agent)  
**Milestone:** M3  
**Priority:** P1  
**Status:** Ready  

**Description:**
Write the system prompt that guides agent behavior:
- Explain agent's purpose: autonomous financial agent with guardrails
- Describe available tools and when to use them
- Provide clear examples of x402 flow
- Explain task completion criteria
- Warn against bypassing policy engine
- Keep prompt concise (under 1000 tokens)

**Acceptance Criteria:**
- [ ] System prompt provided in code
- [ ] Explains all available tools
- [ ] Examples for x402 payment flow
- [ ] Examples for direct financial instructions
- [ ] Warns that policies are enforced in code, not prompt
- [ ] Prompt is concise and clear

**Dependencies:** M3-1, M3-2, M3-3  
**Technical Notes:**
- Do not promise capabilities agent doesn't have
- Do not encourage bypassing guardrails
- Coordinate with other devs for accurate tool descriptions

**Labels:** `agent`, `P1`  

---

## MILESTONE M4 - x402 & Payments Integration

### [X402] Build x402 HTTP 402 handler in backend
**Owner:** Developer 3 (x402/Backend)  
**Milestone:** M4  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement backend API endpoint that handles x402 protocol:
- Endpoint `POST /api/x402-request` accepts URL and headers
- Makes HTTP request to given URL
- If response is HTTP 402, parse payment requirement:
  - Extract amount and recipient from headers or body (x402 spec)
  - Store requirement in database (for audit trail)
  - Return 402 response with parsed payment details to agent
- If response is 200/success, return data
- If response is other error, return error

**Acceptance Criteria:**
- [ ] Can make HTTP requests to external APIs
- [ ] Recognizes and parses HTTP 402 responses
- [ ] Extracts payment amount and recipient correctly
- [ ] Stores 402 requirements in database
- [ ] Returns structured response to agent
- [ ] Error handling for network timeouts

**Dependencies:** M0-1 (backend), M0-2 (database)  
**Technical Notes:**
- Do not actually pay from backend; agent decides via policy
- Agent will retry after payment via same endpoint
- Store 402 requirement ID in agent context for retry correlation
- Implement timeout (30s) for external requests

**Labels:** `x402`, `backend`, `integration`, `P0`  

---

### [X402] Implement paid API endpoint for demo
**Owner:** Developer 3 (x402/Backend)  
**Milestone:** M4  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create a test paid API endpoint that issues x402 challenges:
- Endpoint `GET /api/paid-data` (or similar)
- Optional query param: `cost=0.03` (amount in USD₮)
- If no valid x402 payment proof, return HTTP 402 with payment requirement
- If valid payment received (checked in separate call), return mock data (e.g., ETH price, market data)
- Mock data should be useful for agent task demo

**Acceptance Criteria:**
- [ ] Endpoint accessible at defined URL
- [ ] Returns HTTP 402 with proper x402 headers on first call
- [ ] Payment requirement includes configurable cost
- [ ] After payment, returns HTTP 200 with data
- [ ] Mock data is realistic (e.g., crypto market info)
- [ ] Endpoint can be called multiple times (idempotent after payment)

**Dependencies:** M4-1 (HTTP 402 handler), M0-2 (database)  
**Technical Notes:**
- Use in-memory or database to track which wallets have paid
- Payment proof can be tx hash from previous payment
- Reset endpoint state for each demo run (or use test flag)

**Labels:** `x402`, `backend`, `P0`  

---

### [X402] Build payment retry logic in agent handler
**Owner:** Developer 3 (x402/Backend)  
**Milestone:** M4  
**Priority:** P0  
**Status:** Ready  

**Description:**
Implement the retry flow after agent pays for x402:
- After agent completes payment (gets tx hash), agent calls retry endpoint
- Endpoint `POST /api/x402-retry` takes:
  - original_request_id
  - payment_tx_hash
  - original_url
- Verify tx hash corresponds to payment requirement (check amount, recipient)
- Replay original request to paid API
- If 200, return data; if still 402, return error
- Log retry outcome

**Acceptance Criteria:**
- [ ] Retry endpoint verifies payment was made
- [ ] Replays original request after payment
- [ ] Returns 200 + data if payment successful
- [ ] Returns clear error if payment verification fails
- [ ] Logs retry outcome to events table
- [ ] Retry can only succeed once per payment

**Dependencies:** M4-1 (HTTP 402 handler), M4-2 (paid API)  
**Labels:** `x402`, `backend`, `integration`, `P0`  

---

### [X402] Create x402 demo scenario backend support
**Owner:** Developer 3 (x402/Backend)  
**Milestone:** M4  
**Priority:** P1  
**Status:** Ready  

**Description:**
Build backend support for demo scenarios where agent encounters multiple payments:
- Scenario 1: Small payment ($0.03) within budget → APPROVED → succeeds
- Scenario 2: Large payment ($0.80) exceeding limit → REJECTED → agent continues without paying
- Endpoints should accept a `scenario_id` query param to set up the right conditions

**Acceptance Criteria:**
- [ ] Can configure paid API to return different prices per request
- [ ] Can track which requests agent has tried
- [ ] Scenario 1 can be demonstrated: small payment works
- [ ] Scenario 2 can be demonstrated: large payment rejected
- [ ] All outcomes logged for demo video narration

**Dependencies:** M4-1, M4-2, M4-3  
**Labels:** `x402`, `demo`, `backend`, `P1`  

---

## MILESTONE M5 - Dashboard & Frontend

### [DASHBOARD] Build basic dashboard layout and navigation
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M5  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create Next.js pages and layout for dashboard:
- Main layout with sidebar navigation
- Pages: Home (overview), Tasks, Wallet, Guardrails, Activity
- Navbar with agent status indicator
- Responsive design using Tailwind + shadcn/ui

**Acceptance Criteria:**
- [ ] All 5 main pages exist and navigate correctly
- [ ] Sidebar has links to all pages
- [ ] Responsive on desktop and tablet
- [ ] Agent status visible in navbar (IDLE, RUNNING, AWAITING_APPROVAL, etc.)
- [ ] Layout matches design (simple, crypto-agnostic)

**Dependencies:** M0-1 (Next.js setup)  
**Labels:** `frontend`, `P0`  

---

### [DASHBOARD] Build home (overview) page
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M5  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create the main dashboard overview page with key metrics:
- Agent status (IDLE, RUNNING, PAUSED, AWAITING_APPROVAL)
- Current task (title and progress)
- USD₮ balance widget
- Daily budget and daily spending widget (shows remaining)
- Quick approval widget if approval is pending
- Recent activity summary (last 5 events)

**Acceptance Criteria:**
- [ ] All widgets render without errors
- [ ] Connects to backend API for live data
- [ ] Real-time updates (Server-Sent Events or polling)
- [ ] Widgets are readable and not cramped
- [ ] Mobile-friendly layout
- [ ] Loading states shown while data fetches

**Dependencies:** M5-1 (layout), M0-2 (database), M1 (wallet)  
**Technical Notes:**
- Use Next.js API routes to query database
- Implement SSE or polling every 2-5 seconds
- Do not display private keys or raw data

**Labels:** `frontend`, `integration`, `P0`  

---

### [DASHBOARD] Build tasks page
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M5  
**Priority:** P1  
**Status:** Ready  

**Description:**
Create page to view and manage agent tasks:
- List all tasks (with filtering: active, completed, failed)
- Task card showing: title, status, created_at, completed_at
- Ability to start a new task (form to input task description)
- Click to see task details and full conversation history
- Manual task start/cancel buttons

**Acceptance Criteria:**
- [ ] Task list renders from database
- [ ] Can filter tasks by status
- [ ] Form to create new task works
- [ ] Can view task details and conversation
- [ ] Start/cancel buttons control agent state
- [ ] Timestamps displayed in user's timezone

**Dependencies:** M5-1 (layout), M0-2 (database), M3-1 (agent loop)  
**Labels:** `frontend`, `integration`, `P1`  

---

### [DASHBOARD] Build wallet page
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M5  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create wallet information and transaction history page:
- Display USD₮ balance (large number)
- Network and chain info
- Wallet address (copyable, with etherscan link if available)
- Transaction history table:
  - Tx hash, amount, recipient, status, timestamp
  - Sortable by timestamp or amount
  - Status indicator (pending, success, failed)

**Acceptance Criteria:**
- [ ] Balance displayed prominently
- [ ] Wallet address shown and copyable
- [ ] Transaction history loaded from database
- [ ] Latest transactions appear first
- [ ] Transaction status indicator works
- [ ] No private keys displayed anywhere

**Dependencies:** M5-1 (layout), M1 (wallet ops), M0-2 (database)  
**Labels:** `frontend`, `integration`, `P0`  

---

### [DASHBOARD] Build guardrails (policy) page
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M5  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create page showing agent's financial guardrails:
- Display current guardrail values:
  - Daily spending limit
  - Max transaction size
  - Approval threshold
- Display policy lists:
  - Allowed domains (comma-separated)
  - Blocked domains
  - Allowed recipient addresses
  - Blocked recipient addresses
- Allow editing guardrails (update via API)

**Acceptance Criteria:**
- [ ] All guardrail values displayed clearly
- [ ] Can edit each guardrail value
- [ ] Save button submits to backend
- [ ] Confirmation message on save
- [ ] Values reflect after refresh
- [ ] Form validation (amounts must be positive)

**Dependencies:** M5-1 (layout), M2 (policy engine), M0-2 (database)  
**Labels:** `frontend`, `policy`, `P0`  

---

### [DASHBOARD] Build activity feed (events log)
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M5  
**Priority:** P1  
**Status:** Ready  

**Description:**
Create real-time activity feed showing operational events:
- Display events from events table in real-time (reverse chronological)
- Event types: 
  - Task started, Task completed
  - Searching for service
  - API discovered
  - HTTP 402 received
  - Policy evaluated (approved/rejected/approval required)
  - Payment started, Payment successful, Payment failed
  - Request retried
  - Data received
- Show timestamp and brief description for each event
- Filter by event type
- Tail feed (scroll to latest automatically)

**Acceptance Criteria:**
- [ ] Events load from database
- [ ] Real-time updates as events occur
- [ ] Timestamps accurate and formatted
- [ ] Event descriptions clear to non-technical user
- [ ] Filter by type works
- [ ] Feed scrolls to new events automatically

**Dependencies:** M5-1 (layout), M0-2 (database), real-time setup  
**Technical Notes:**
- Use Supabase Realtime or Server-Sent Events
- Do not show internal agent reasoning; only observable actions
- Keep event descriptions simple and human-readable

**Labels:** `frontend`, `integration`, `P1`  

---

### [DASHBOARD] Build human approval interface
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M5  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create UI for approving/rejecting high-value transactions:
- Modal or page showing pending approval request
- Display: amount, recipient, reason (why approval needed)
- Current wallet balance for context
- Approve and Reject buttons
- Optional memo field to record approval reason
- After decision, show confirmation and update agent state

**Acceptance Criteria:**
- [ ] Pending approvals shown when they exist
- [ ] User can approve or reject
- [ ] Backend updated with approval decision
- [ ] Agent resumes task after approval
- [ ] Approval decision persisted with timestamp
- [ ] Clear feedback after action

**Dependencies:** M5-1 (layout), M2-3 (approval workflow), M0-2 (database)  
**Labels:** `frontend`, `policy`, `P0`  

---

### [DASHBOARD] Implement real-time updates (SSE or Supabase Realtime)
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M5  
**Priority:** P1  
**Status:** Ready  

**Description:**
Set up real-time update mechanism so dashboard reflects changes without refresh:
- Option 1: Server-Sent Events from Next.js API route
- Option 2: Supabase Realtime subscriptions
- Subscribe to:
  - Agent state changes
  - New events from events table
  - Transaction updates
  - Approval requests
- Update dashboard components when data changes

**Acceptance Criteria:**
- [ ] Dashboard reflects balance changes without refresh
- [ ] Activity feed updates in real-time
- [ ] Approval requests appear immediately
- [ ] Transaction status updates automatically
- [ ] No errors or memory leaks with SSE
- [ ] Fallback to polling if SSE unavailable

**Dependencies:** M0-2 (database), M5-2, M5-3, M5-4  
**Technical Notes:**
- Use useEffect to set up subscriptions
- Unsubscribe on component unmount
- Implement reconnection logic for robustness

**Labels:** `frontend`, `integration`, `P1`  

---

## MILESTONE M6 - End-to-End Integration

### [INTEGRATION] Connect agent to dashboard via backend API
**Owner:** Developer 1 & 3 (coordination)  
**Milestone:** M6  
**Priority:** P0  
**Status:** Ready  

**Description:**
Wire up communication between agent (backend) and dashboard (frontend):
- API endpoints for dashboard to:
  - Start a new task (POST /api/agent/task)
  - Get agent status (GET /api/agent/status)
  - Get recent events (GET /api/events)
  - Approve/reject pending approval (POST /api/approvals/:id)
- Agent logs all state changes to database so dashboard can query
- Dashboard polls or subscribes to updates

**Acceptance Criteria:**
- [ ] Dashboard can start new task via API
- [ ] Agent state queryable and up-to-date
- [ ] Events stored as agent runs
- [ ] Approvals can be submitted and agent resumes
- [ ] API authentication secure (if needed)
- [ ] All endpoints tested and working

**Dependencies:** M3-1 (agent loop), M5 (dashboard pages)  
**Labels:** `integration`, `backend`, `P0`  

---

### [INTEGRATION] Test full x402 flow end-to-end
**Owner:** Developer 1 & 3 (coordination)  
**Milestone:** M6  
**Priority:** P0  
**Status:** Ready  

**Description:**
Run full integration test of the x402 payment flow:
1. Give agent a task: "Research crypto market, budget $0.50"
2. Agent discovers paid API endpoint (from M4-2)
3. API returns HTTP 402 with $0.03 payment requirement
4. Agent calls policy engine → APPROVED
5. Agent calls send_payment tool → payment succeeds
6. Agent retries request → gets data
7. Agent continues task and completes
8. Dashboard shows all activity in real-time

**Acceptance Criteria:**
- [ ] Full flow works without manual intervention
- [ ] HTTP 402 payment requirement parsed correctly
- [ ] Policy evaluation works
- [ ] Payment executes successfully
- [ ] Retry after payment succeeds
- [ ] Agent completes task
- [ ] All events visible in dashboard

**Dependencies:** M3 (agent), M4 (x402), M5 (dashboard)  
**Technical Notes:**
- Run multiple times to verify stability
- Use test wallet with sufficient balance
- Time the full flow (should be <1 minute)

**Labels:** `integration`, `demo`, `P0`  

---

### [INTEGRATION] Test approval workflow end-to-end
**Owner:** Developer 2 & 4 (coordination)  
**Milestone:** M6  
**Priority:** P0  
**Status:** Ready  

**Description:**
Test the human approval flow:
1. Set approval threshold to $1
2. Give agent task with large payment (e.g., $2)
3. Agent evaluates and decides REQUIRES_APPROVAL
4. Agent task pauses
5. Dashboard shows pending approval
6. User approves in dashboard
7. Agent resumes and executes payment
8. Task completes

**Acceptance Criteria:**
- [ ] Agent pauses correctly when approval needed
- [ ] Dashboard shows pending approval immediately
- [ ] User can approve/reject
- [ ] Agent resumes after approval
- [ ] Payment executes after approval
- [ ] Task completes successfully

**Dependencies:** M2-3 (approval workflow), M3 (agent), M5-6 (approval UI)  
**Labels:** `integration`, `policy`, `P0`  

---

### [INTEGRATION] Test policy rejection flow
**Owner:** Developer 1 & 2 (coordination)  
**Milestone:** M6  
**Priority:** P0  
**Status:** Ready  

**Description:**
Verify that agent handles policy rejections gracefully:
1. Set daily limit to $0.10
2. Agent has already spent $0.08
3. x402 API charges $0.05 (would exceed limit)
4. Policy engine returns REJECTED
5. Agent logs rejection and continues without paying
6. Agent attempts alternative path or completes task

**Acceptance Criteria:**
- [ ] Policy rejection blocks payment
- [ ] Agent logs rejection in events
- [ ] Agent continues task instead of failing
- [ ] Dashboard shows rejection in activity feed
- [ ] No attempts to bypass policy

**Dependencies:** M2-1 (policy engine), M3-3 (x402 handling), M4 (x402)  
**Labels:** `integration`, `policy`, `security`, `P0`  

---

## MILESTONE M7 - Demo & Submission

### [DEMO] Prepare demo scenario and script
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M7  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create a clear, reproducible demo script for presentation:
1. Fresh wallet state with $1 balance
2. Two scenario flows:
   - Scenario A: Agent pays small x402 (succeeds)
   - Scenario B: Agent encounters large x402 (rejected)
3. Dashboard visible showing all activity
4. Talking points for each step
5. Estimated runtime: ~2-3 minutes per scenario

**Acceptance Criteria:**
- [ ] Script is documented and tested
- [ ] Wallet state can be reset between demos
- [ ] Both scenarios complete successfully
- [ ] Dashboard shows expected activity
- [ ] Timing rehearsed (max 3 min per flow)

**Dependencies:** M6 (integration testing)  
**Labels:** `demo`, `P0`  

---

### [DEMO] Record demo video
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M7  
**Priority:** P0  
**Status:** Ready  

**Description:**
Record a video demonstration of AgentPay:
- Screen recording of dashboard and agent execution
- Narration explaining what's happening at each step
- Show both success and rejection scenarios
- Highlight: policy enforcement, real payments, real-time activity
- Video format: MP4, duration 3-5 minutes
- Upload to GitHub repo or shared location

**Acceptance Criteria:**
- [ ] Video clearly shows agent paying via WDK
- [ ] Dashboard updates visible in real-time
- [ ] Both demo scenarios shown
- [ ] Narration explains key points
- [ ] Audio is clear
- [ ] Video file submitted with PR

**Dependencies:** M7-1 (scenario script)  
**Labels:** `demo`, `P0`  

---

### [SUBMISSION] Write comprehensive README
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M7  
**Priority:** P0  
**Status:** Ready  

**Description:**
Document the entire project for judges and other developers:
- Project overview and WDK Track 1 alignment
- Architecture diagram showing all components
- WDK integration details with code links
- Setup instructions (step-by-step, from clean clone)
- Environment variables (.env.example explained)
- How to fund test wallet
- How to run the agent and dashboard
- How to run demo scenarios
- Known limitations
- Team members and roles
- References to WDK docs

**Acceptance Criteria:**
- [ ] README is comprehensive and clear
- [ ] Setup instructions are exact and tested
- [ ] WDK integration sections show code line numbers
- [ ] Architecture diagram explains flow
- [ ] All dependencies listed with versions
- [ ] Network/chain details specified
- [ ] Demo instructions included

**Dependencies:** All milestones  
**Labels:** `documentation`, `submission`, `P0`  

---

### [SUBMISSION] Create GitHub issue with WDK integration permalinks
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M7  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create a summary document showing exactly where WDK is integrated:
- File: line number for each WDK usage
- Wallet initialization: link
- Balance retrieval: link
- Transfer execution: link
- MCP server setup: link
- List of @tetherto/wdk packages and versions used

**Acceptance Criteria:**
- [ ] All major WDK functions linked with line numbers
- [ ] Each link verifiable on GitHub
- [ ] Package versions documented
- [ ] Summary easy for judges to scan

**Dependencies:** All development milestones  
**Labels:** `submission`, `wdk`, `P0`  

---

### [SUBMISSION] Create submission issue with all requirements
**Owner:** Developer 4 (Dashboard/UX)  
**Milestone:** M7  
**Priority:** P0  
**Status:** Ready  

**Description:**
Create a checklist issue verifying all submission requirements are met:
- [ ] Public GitHub repo exists
- [ ] README with project overview
- [ ] WDK integration permalinks
- [ ] Demo video recorded and accessible
- [ ] List of WDK packages and versions
- [ ] Setup instructions from clean clone
- [ ] .env.example with all variables
- [ ] Network and token details documented
- [ ] All 7 milestones completed
- [ ] No hardcoded secrets in repo

**Acceptance Criteria:**
- [ ] All checkboxes marked
- [ ] Submission ready to send to judges

**Dependencies:** M7-2, M7-3, M7-4  
**Labels:** `submission`, `demo`, `P0`  

---

## Summary Statistics

### Total Issues: 51

**Breakdown by Milestone:**
- M0 (Foundation): 4 issues
- M1 (WDK Wallet): 6 issues
- M2 (Policy Engine): 5 issues
- M3 (Agent Runtime): 6 issues
- M4 (x402 Payments): 4 issues
- M5 (Dashboard): 8 issues
- M6 (Integration): 5 issues
- M7 (Demo/Submission): 7 issues

**Breakdown by Developer:**
- Developer 1 (Agent): 8 issues
- Developer 2 (WDK/Policy): 13 issues
- Developer 3 (x402/Backend): 10 issues
- Developer 4 (Dashboard): 20 issues

**Priority Distribution:**
- P0 (Critical): 36 issues
- P1 (Important): 13 issues
- P2 (Polish): 2 issues

---

## Critical Dependency Chain

The following must be completed in order for any progress:

1. **M0-1 → M0-2, M0-3, M0-4** - Project foundation (all parallel after M0-1)
2. **M0-3 → M1-1** - WDK setup required before wallet operations
3. **M1-1 → M1-2, M1-3** - Wallet initialization required for balance and transfers
4. **M0-4 → M3-1** - Claude client required for agent loop
5. **M0-2 → M2 (all), M3 (all), M4 (all)** - Database schema needed throughout
6. **M2-1 → M3-3** - Policy engine needed for x402 handling
7. **M3-1, M4-1 → M6-2** - Full x402 flow requires agent and HTTP 402 handler
8. **M5-1 → M5-2, M5-3, M5-4, M5-5, M5-6** - Layout foundation for all pages

---

## Immediate Priorities (First 2 Hours)

**Each developer should start with these issues:**

**Developer 1 (Agent):**
1. M0-4: Set up Claude API client
2. M3-1: Build agent task loop
3. M3-2: Implement tool handlers
4. M0-1: (coordinate with Dev 4 on project setup)

**Developer 2 (WDK/Wallet):**
1. M0-3: Set up WDK CLI and test wallet
2. M1-1: Create wallet initialization handler
3. M1-2: Implement balance retrieval
4. M2-1: Build policy engine core logic

**Developer 3 (x402/Backend):**
1. M0-1: (coordinate with Dev 4 on project setup)
2. M0-2: Set up Supabase schema
3. M4-1: Build HTTP 402 handler
4. M4-2: Implement paid API endpoint

**Developer 4 (Dashboard/UX):**
1. M0-1: Initialize Next.js project
2. M5-1: Build dashboard layout
3. M5-2: Build home (overview) page
4. M5-3: Build wallet page

---

## Minimum Issues for Working Demo

The following 20 issues (P0 only) must be completed for a minimal working demo:

**Foundation (4):**
- M0-1: Project setup
- M0-2: Database schema
- M0-3: WDK setup
- M0-4: Claude client

**Agent (4):**
- M3-1: Task loop
- M3-2: Tool handlers
- M3-3: x402 handling in agent
- M3-4: Financial action detection (or skip if time)

**WDK/Policy (5):**
- M1-1: Wallet initialization
- M1-2: Balance retrieval
- M1-3: Send payment
- M2-1: Policy engine
- M2-3: Approval workflow

**x402/Backend (3):**
- M4-1: HTTP 402 handler
- M4-2: Paid API endpoint
- M4-3: Payment retry logic

**Dashboard (3):**
- M5-1: Layout
- M5-2: Home page
- M5-6: Approval UI

**Integration (2):**
- M6-1: Agent ↔ Dashboard API
- M6-2: Full x402 flow test

---

## Notes for Team

1. **Coordinate Constantly**: x402, policy, and agent are tightly coupled. Have short sync meetings.
2. **Test Early**: Get a payment working end-to-end by hour 12.
3. **Use Test Wallet**: Never use real money. Fund test wallet only.
4. **Focus on MVP**: No multi-chain, no complex features. One flow, one demo.
5. **Database as Audit Trail**: Store everything for demo replay and judge review.
6. **Dashboard for Non-Technical Users**: Judges don't understand crypto. Explain in plain English.
7. **Avoid WDK Hallucinations**: Models invent methods. Use WDK docs. Test every call.

---

## Hackathon Clock

**Saturday 12:00 PM** - Hackathon kicks off  
**Saturday 10:00 AM** (before kickoff) - Workshop on WDK essentials  
**Sunday 12:00 PM** - Submission deadline  
**Sunday 1:00 PM** - Judging begins  

**Total time: ~25 hours** (accounting for sleep, meals, setup)

Focus on completing M0-M6 fully, then polish M7. If cutting time, drop P2 issues entirely.
