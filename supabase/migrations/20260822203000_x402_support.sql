-- M4-only persistence for x402 challenges and retries.
-- Kept in an additive migration so concurrent M2/M3 schema work is untouched.

create table if not exists x402_requirements (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references agents(id) on delete set null,
  task_id uuid references tasks(id) on delete set null,
  request_url text not null,
  request_method text not null check (request_method in ('GET', 'POST', 'PUT', 'PATCH', 'DELETE')),
  request_headers jsonb not null default '{}'::jsonb,
  request_body text,
  amount numeric(36, 18) not null check (amount > 0),
  amount_atomic text,
  recipient text not null,
  reason text not null,
  asset text,
  network text,
  scheme text,
  x402_version integer,
  raw_requirement jsonb,
  scenario_id text,
  status text not null default 'UNPAID' check (status in ('UNPAID', 'CONSUMED')),
  payment_tx_hash text unique,
  wallet_address text,
  created_at timestamptz not null default now(),
  consumed_at timestamptz
);

create table if not exists x402_attempts (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid references x402_requirements(id) on delete set null,
  agent_id uuid references agents(id) on delete set null,
  task_id uuid references tasks(id) on delete set null,
  event_type text not null,
  outcome text not null check (outcome in ('STARTED', 'SUCCEEDED', 'FAILED', 'RESET')),
  details jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_x402_requirements_agent_id on x402_requirements(agent_id);
create index if not exists idx_x402_requirements_scenario_id on x402_requirements(scenario_id);
create index if not exists idx_x402_requirements_status on x402_requirements(status);
create index if not exists idx_x402_attempts_requirement_id on x402_attempts(requirement_id);
create index if not exists idx_x402_attempts_created_at on x402_attempts(created_at desc);

alter table x402_requirements enable row level security;
alter table x402_attempts enable row level security;
