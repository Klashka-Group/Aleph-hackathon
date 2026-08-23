-- Per-wallet agent isolation: each human dashboard login (MetaMask/SIWE,
-- see lib/auth.ts) owns exactly one agent. All of that agent's tasks,
-- events, transactions, and policies are already scoped by agent_id via
-- existing foreign keys, so giving each wallet its own agent row is enough
-- to isolate chat/task/activity history per user. Kept in an additive
-- migration so the original M0 schema.sql baseline stays untouched (same
-- pattern as the M4 x402 migration).
--
-- Nullable: the pre-existing shared demo agent keeps working with no owner
-- until someone claims it; every newly created agent always sets this.

alter table agents add column if not exists owner_address text;

create unique index if not exists idx_agents_owner_address
  on agents(owner_address)
  where owner_address is not null;
