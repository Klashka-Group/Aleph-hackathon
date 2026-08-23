-- Durable conversation/trading state: every task records how it was created,
-- stopped work remains distinguishable from failures, and agents persist their
-- explicit Binance Testnet symbol preferences.

alter table tasks add column if not exists origin text not null default 'API';
alter table tasks drop constraint if exists tasks_origin_check;
alter table tasks add constraint tasks_origin_check
  check (origin in ('MANUAL_CHAT', 'AUTONOMOUS', 'API'));

alter table tasks drop constraint if exists tasks_status_check;
alter table tasks add constraint tasks_status_check
  check (status in ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'STOPPED'));

alter table agents add column if not exists preferred_trading_symbols text[] not null default '{}';
alter table agents drop constraint if exists agents_preferred_trading_symbols_check;
alter table agents add constraint agents_preferred_trading_symbols_check
  check (preferred_trading_symbols <@ array['BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT']::text[]);

create index if not exists idx_tasks_manual_history
  on tasks(agent_id, created_at desc) where origin = 'MANUAL_CHAT';

create unique index if not exists idx_events_one_agent_trade_per_task
  on events(task_id)
  where event_type = 'trade_requested' and details->>'requestSource' = 'AGENT_TASK';

create unique index if not exists position_watches_source_order_unique
  on position_watches(agent_id, source_order_id);
