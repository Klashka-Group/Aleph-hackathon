export type ApiKeyProvider = "anthropic" | "groq" | "openai" | "generic";

export interface ApiKeyDetection {
  isLikelyApiKey: boolean;
  provider: ApiKeyProvider | null;
}

export interface ApiKeyMatch {
  provider: ApiKeyProvider;
  start: number;
  end: number;
}

/** Deliberately generic: callers can report a detection without exposing the matched value. */
export const API_KEY_INPUT_ERROR =
  "No incluyas API keys en las tareas. Configurá tu clave en Settings para mantenerla protegida.";

const KNOWN_KEY_PATTERNS = [
  { provider: "anthropic", pattern: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { provider: "groq", pattern: /gsk_[A-Za-z0-9_-]{20,}/ },
  // The negative lookahead keeps Anthropic keys from being classified as OpenAI.
  { provider: "openai", pattern: /sk-(?!ant-)[A-Za-z0-9_-]{20,}/ },
  { provider: "generic", pattern: /AIza[A-Za-z0-9_-]{30,}/ },
  { provider: "generic", pattern: /(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_\-]{20,}/ },
  { provider: "generic", pattern: /xox[baprs]-[A-Za-z0-9-]{20,}/ },
] satisfies Array<{ provider: ApiKeyProvider; pattern: RegExp }>;

const GLOBAL_KEY_PATTERNS: Array<{ provider: ApiKeyProvider; pattern: RegExp }> = KNOWN_KEY_PATTERNS.map(
  (entry) => ({ ...entry, pattern: new RegExp(`(?:${entry.pattern.source})`, "g") })
);

const GENERIC_ASSIGNMENT_PATTERN =
  /\b(?:api[_ -]?key|access[_ -]?token|secret[_ -]?key)\s*[:=]\s*["'`]?\s*([A-Za-z0-9][A-Za-z0-9._~+/=-]{19,})/gi;

function knownKeyMatches(text: string): ApiKeyMatch[] {
  const matches: ApiKeyMatch[] = [];
  for (const { provider, pattern } of GLOBAL_KEY_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const value = match[0];
      const start = match.index ?? 0;
      matches.push({ provider, start, end: start + value.length });
    }
  }
  return matches;
}

function genericAssignmentMatches(text: string): ApiKeyMatch[] {
  const matches: ApiKeyMatch[] = [];
  GENERIC_ASSIGNMENT_PATTERN.lastIndex = 0;
  for (const match of text.matchAll(GENERIC_ASSIGNMENT_PATTERN)) {
    const value = match[1];
    if (!value) continue;
    const valueStart = (match.index ?? 0) + match[0].lastIndexOf(value);
    matches.push({ provider: "generic", start: valueStart, end: valueStart + value.length });
  }
  return matches;
}

/** Finds likely secrets in arbitrary user text. It returns positions and metadata only. */
export function findApiKeys(text: string): ApiKeyMatch[] {
  const all = [...knownKeyMatches(text), ...genericAssignmentMatches(text)].sort(
    (left, right) => left.start - right.start || right.end - left.end
  );
  const result: ApiKeyMatch[] = [];
  for (const candidate of all) {
    const overlaps = result.some((match) => candidate.start < match.end && candidate.end > match.start);
    if (!overlaps) result.push(candidate);
  }
  return result;
}

export function containsApiKey(text: string): boolean {
  return findApiKeys(text).length > 0;
}

/** Validates a raw key pasted into Settings and identifies its provider. */
export function detectApiKey(value: string): ApiKeyDetection {
  const key = value.trim();
  if (!key) return { isLikelyApiKey: false, provider: null };

  for (const { provider, pattern } of GLOBAL_KEY_PATTERNS) {
    if (provider === "generic") continue;
    pattern.lastIndex = 0;
    const match = pattern.exec(key);
    if (match?.[0] === key) return { isLikelyApiKey: true, provider };
  }

  return { isLikelyApiKey: false, provider: null };
}
