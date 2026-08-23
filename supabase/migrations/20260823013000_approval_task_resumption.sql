-- Durable agent checkpoints for the M6 human-approval workflow.
-- This is additive: existing completed/running tasks remain untouched.

alter table tasks drop constraint if exists tasks_status_check;
alter table tasks add constraint tasks_status_check
  check (status in ('PENDING', 'RUNNING', 'AWAITING_APPROVAL', 'COMPLETED', 'FAILED'));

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

create index if not exists idx_agent_task_checkpoints_approval_id
  on agent_task_checkpoints(approval_id);

alter table agent_task_checkpoints enable row level security;
