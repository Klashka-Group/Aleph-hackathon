-- Free-form trading preferences KAI gathers from the user via chat before
-- acting autonomously on Binance Testnet (preferred symbols, risk
-- tolerance, anything else important) — see lib/system-prompt.ts and the
-- save_trading_preferences tool in lib/agent-tools-handlers.ts.
alter table agents
  add column if not exists trading_notes text;
