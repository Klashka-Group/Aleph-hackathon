-- Editable default stop-loss/take-profit percentages, per agent. When set,
-- these are included in the system prompt (see lib/system-prompt.ts) so the
-- agent applies them automatically after a Testnet BUY unless the user's
-- instruction specifies its own thresholds for that trade.

alter table agents
  add column if not exists default_stop_loss_pct numeric,
  add column if not exists default_take_profit_pct numeric;
