import type Anthropic from "@anthropic-ai/sdk";

/**
 * In-memory conversational memory for autonomous-mode rounds, keyed by a
 * client-generated session id. Each round is still its own `tasks` row (so
 * the existing audit trail / dashboard is unaffected), but the actual model
 * message history — including every tool call and result — carries over
 * between rounds, so the agent builds on what it already did instead of
 * starting from a blank slate each time. Single-process only (same known
 * limitation as lib/security.ts's rate limiter); sessions expire after a
 * period of inactivity so this can't grow unbounded.
 */

const SESSION_TTL_MS = 30 * 60 * 1000;

interface StoredSession {
  messages: Anthropic.MessageParam[];
  updatedAt: number;
}

const sessions = new Map<string, StoredSession>();

export function getSessionMessages(sessionId: string): Anthropic.MessageParam[] | null {
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (Date.now() - session.updatedAt > SESSION_TTL_MS) {
    sessions.delete(sessionId);
    return null;
  }
  return session.messages;
}

export function saveSessionMessages(sessionId: string, messages: Anthropic.MessageParam[]): void {
  sessions.set(sessionId, { messages, updatedAt: Date.now() });
}
