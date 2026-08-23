-- Stop-loss / take-profit watches for Binance Spot Testnet positions.
-- A watch always covers a full BUY order's filled quantity (no partial
-- positions). entry_price/quantity are derived server-side from Binance's
-- own order record, never trusted from the model — see
-- lib/binance/position-watches.ts and lib/binance/position-watcher.ts.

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

create index if not exists idx_position_watches_open
  on position_watches(agent_id)
  where status = 'OPEN';

create index if not exists idx_position_watches_agent
  on position_watches(agent_id);

-- RLS is enabled with NO policy granted to anon/authenticated, matching
-- every other table in supabase/schema.sql — only the server-role Supabase
-- client (lib/supabase-client.ts) can read/write this table.
alter table position_watches enable row level security;
