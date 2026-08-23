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
  stoppedAt?: number;
  current?: {
    taskId: string;
    controller: AbortController;
  };
}

const sessions = new Map<string, StoredSession>();

function getActiveSession(sessionId: string): StoredSession | null {
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (Date.now() - session.updatedAt > SESSION_TTL_MS) {
    sessions.delete(sessionId);
    return null;
  }
  return session;
}

export function getSessionMessages(sessionId: string): Anthropic.MessageParam[] | null {
  const session = getActiveSession(sessionId);
  if (!session || session.stoppedAt) return null;
  return session.messages;
}

export function saveSessionMessages(sessionId: string, messages: Anthropic.MessageParam[]): void {
  const session = getActiveSession(sessionId);
  if (session?.stoppedAt) return;
  sessions.set(sessionId, { ...session, messages, updatedAt: Date.now() });
}

export function registerSessionTask(sessionId: string, taskId: string, controller: AbortController): boolean {
  const session = getActiveSession(sessionId);
  if (session?.stoppedAt) return false;
  sessions.set(sessionId, {
    messages: session?.messages ?? [],
    updatedAt: Date.now(),
    current: { taskId, controller },
  });
  return true;
}

export function clearSessionTask(sessionId: string, taskId: string): void {
  const session = getActiveSession(sessionId);
  if (!session?.current || session.current.taskId !== taskId) return;
  sessions.set(sessionId, { ...session, current: undefined, updatedAt: Date.now() });
}

export function getCurrentSessionTaskId(sessionId: string): string | null {
  return getActiveSession(sessionId)?.current?.taskId ?? null;
}

export function stopSession(sessionId: string): { taskId: string | null } {
  const session = getActiveSession(sessionId);
  const taskId = session?.current?.taskId ?? null;
  session?.current?.controller.abort();
  sessions.set(sessionId, {
    messages: session?.messages ?? [],
    updatedAt: Date.now(),
    stoppedAt: Date.now(),
    current: session?.current,
  });
  return { taskId };
}
