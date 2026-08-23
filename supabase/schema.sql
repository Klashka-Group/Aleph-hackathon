-- AgentPay database schema
-- Run this in the Supabase SQL editor (or via `supabase db push`).
-- Keep this schema simple: it stores application metadata only.
-- Private keys / seed phrases must NEVER be stored here — WDK owns key material.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- agents
-- ---------------------------------------------------------------------------
create table if not exists agents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status text not null default 'IDLE'
    check (status in ('IDLE', 'RUNNING', 'PAUSED', 'AWAITING_APPROVAL', 'ERROR')),
  wallet_address text,
  daily_budget numeric(18, 6) not null default 1.00,
  approval_threshold numeric(18, 6) not null default 0.50,
  default_stop_loss_pct numeric,
  default_take_profit_pct numeric,
  trading_notes text,
  preferred_trading_symbols text[] not null default '{}'
    constraint agents_preferred_trading_symbols_check
      check (preferred_trading_symbols <@ array['BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT']::text[]),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references agents(id) on delete cascade,
  title text not null,
  status text not null default 'PENDING'
    constraint tasks_status_check
      check (status in ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'STOPPED')),
  origin text not null default 'API'
    constraint tasks_origin_check
      check (origin in ('MANUAL_CHAT', 'AUTONOMOUS', 'API')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  result text
);

-- ---------------------------------------------------------------------------
-- transactions
-- ---------------------------------------------------------------------------
create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references agents(id) on delete cascade,
  task_id uuid references tasks(id) on delete set null,
  type text not null
    check (type in ('x402_payment', 'x402_rejected', 'direct_transfer')),
  amount numeric(18, 6) not null,
  recipient text,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'SUCCESS', 'FAILED')),
  tx_hash text,
  timestamp timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- events (audit trail / activity feed)
-- ---------------------------------------------------------------------------
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references agents(id) on delete cascade,
  task_id uuid references tasks(id) on delete set null,
  event_type text not null,
  details jsonb,
  timestamp timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- policies (guardrails, one row per agent)
-- ---------------------------------------------------------------------------
create table if not exists policies (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null unique references agents(id) on delete cascade,
  daily_limit numeric(18, 6) not null default 1.00,
  per_tx_limit numeric(18, 6) not null default 0.50,
  blocked_domains text[] not null default '{}',
  allowed_domains text[] not null default '{}',
  blocked_recipients text[] not null default '{}',
  allowed_recipients text[] not null default '{}',
  approval_threshold numeric(18, 6) not null default 0.50,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- approvals (human decisions on REQUIRES_APPROVAL transactions)
-- ---------------------------------------------------------------------------
create table if not exists approvals (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  approved_by text,
  approved_at timestamptz,
  memo text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- position_watches (Binance Testnet stop-loss / take-profit watches)
-- ---------------------------------------------------------------------------
create table if not exists position_watches (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references agents(id) on delete cascade,
  task_id uuid references tasks(id) on delete set null,
  symbol text not null,
  source_order_id text not null,
  entry_price numeric not null,
  quantity numeric not null,
  stop_loss_pct numeric,
  take_profit_pct numeric,
  status text not null default 'OPEN'
    check (status in (
      'OPEN', 'TRIGGERED_SELLING', 'CLOSED_STOP_LOSS', 'CLOSED_TAKE_PROFIT',
      'CLOSED_MANUAL', 'CLOSED_ERROR'
    )),
  consecutive_failures integer not null default 0,
  last_error text,
  triggered_at timestamptz,
  closed_at timestamptz,
  close_order_id text,
  close_price numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint position_watches_thresholds_required
    check (stop_loss_pct is not null or take_profit_pct is not null),
  constraint position_watches_source_order_unique unique (agent_id, source_order_id)
);

-- ---------------------------------------------------------------------------
-- indexes
-- ---------------------------------------------------------------------------
create index if not exists idx_tasks_agent_id on tasks(agent_id);
create index if not exists idx_tasks_status on tasks(status);
create index if not exists idx_tasks_manual_history
  on tasks(agent_id, created_at desc) where origin = 'MANUAL_CHAT';
create index if not exists idx_transactions_agent_id on transactions(agent_id);
create index if not exists idx_transactions_status on transactions(status);
create index if not exists idx_transactions_timestamp on transactions(timestamp desc);
create index if not exists idx_events_agent_id on events(agent_id);
create index if not exists idx_events_timestamp on events(timestamp desc);
create index if not exists idx_policies_agent_id on policies(agent_id);
create index if not exists idx_approvals_transaction_id on approvals(transaction_id);
create index if not exists idx_approvals_status on approvals(status);
create unique index if not exists idx_events_one_agent_trade_per_task
  on events(task_id)
  where event_type = 'trade_requested' and details->>'requestSource' = 'AGENT_TASK';
create index if not exists idx_position_watches_open
  on position_watches(agent_id)
  where status = 'OPEN';
create index if not exists idx_position_watches_agent
  on position_watches(agent_id);
create unique index if not exists position_watches_source_order_unique
  on position_watches(agent_id, source_order_id);

-- ---------------------------------------------------------------------------
-- row level security
-- ---------------------------------------------------------------------------
-- Hackathon scope: the app talks to Supabase exclusively through the
-- service-role key from trusted server-side code (Next.js API routes).
-- RLS is enabled on every table with NO policy granted to anon/authenticated,
-- so those roles get zero access by default. The service_role key bypasses
-- RLS entirely (Supabase's built-in behavior), which is what our backend uses.
-- Do not add anon/authenticated policies unless the browser needs direct
-- Supabase access (it currently doesn't — all reads/writes go through our
-- Next.js API routes).
alter table agents enable row level security;
alter table tasks enable row level security;
alter table transactions enable row level security;
alter table events enable row level security;
alter table policies enable row level security;
alter table approvals enable row level security;
alter table position_watches enable row level security;
