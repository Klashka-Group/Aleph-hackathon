-- Optional seed data for local development / demos.
-- Creates a single demo agent with default guardrails.
-- Safe to re-run: it upserts on the agent name.

do $$
declare
  demo_agent_id uuid;
begin
  select id into demo_agent_id from agents where name = 'AgentPay Demo' limit 1;

  if demo_agent_id is null then
    insert into agents (name, status, daily_budget, approval_threshold)
    values ('AgentPay Demo', 'IDLE', 0.50, 1.00)
    returning id into demo_agent_id;

    insert into policies (
      agent_id, daily_limit, per_tx_limit, approval_threshold,
      blocked_domains, allowed_domains, blocked_recipients, allowed_recipients
    ) values (
      demo_agent_id, 0.50, 0.10, 1.00,
      '{}', '{}', '{}', '{}'
    );
  end if;
end $$;
