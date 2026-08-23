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
    check (status in ('PENDING', 'RUNNING', 'AWAITING_APPROVAL', 'COMPLETED', 'FAILED')),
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
-- agent_task_checkpoints (durable state while a human approval is pending)
-- ---------------------------------------------------------------------------
create table if not exists agent_task_checkpoints (
  task_id uuid primary key references tasks(id) on delete cascade,
  agent_id uuid not null references agents(id) on delete cascade,
  approval_id uuid references approvals(id) on delete set null,
  messages jsonb not null,
  execution_context jsonb not null default '{}'::jsonb,
  allowed_origin text,
  state text not null default 'PENDING'
    check (state in ('PENDING', 'RESUMING', 'COMPLETED', 'FAILED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- indexes
-- ---------------------------------------------------------------------------
create index if not exists idx_tasks_agent_id on tasks(agent_id);
create index if not exists idx_tasks_status on tasks(status);
create index if not exists idx_transactions_agent_id on transactions(agent_id);
create index if not exists idx_transactions_status on transactions(status);
create index if not exists idx_transactions_timestamp on transactions(timestamp desc);
create index if not exists idx_events_agent_id on events(agent_id);
create index if not exists idx_events_timestamp on events(timestamp desc);
create index if not exists idx_policies_agent_id on policies(agent_id);
create index if not exists idx_approvals_transaction_id on approvals(transaction_id);
create index if not exists idx_approvals_status on approvals(status);
create index if not exists idx_agent_task_checkpoints_approval_id on agent_task_checkpoints(approval_id);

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
alter table agent_task_checkpoints enable row level security;
