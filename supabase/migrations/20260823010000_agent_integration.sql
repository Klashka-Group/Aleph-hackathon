-- M6: durable agent/dashboard integration.
-- The checkpoint contains only the LLM message/tool state required to resume
-- a task after a human approval. Wallet keys and other secrets never enter it.

alter table tasks
  add column if not exists checkpoint jsonb;

create index if not exists idx_events_agent_timestamp
  on events(agent_id, timestamp desc);

create index if not exists idx_events_task_timestamp
  on events(task_id, timestamp desc)
  where task_id is not null;
