-- Per-agent LLM settings: each wallet can bring its own Anthropic/Groq/OpenAI
-- API key instead of sharing the server's .env key. The key is stored
-- encrypted (AES-256-GCM, see lib/crypto.ts) — never in plaintext. Both
-- columns are nullable: when unset, lib/llm-client.ts falls back to the
-- process-wide LLM_PROVIDER/API key env vars, so existing agents keep
-- working with no configuration required.

alter table agents add column if not exists llm_provider text
  check (llm_provider is null or llm_provider in ('anthropic', 'groq', 'openai'));
alter table agents add column if not exists llm_api_key_encrypted text;
