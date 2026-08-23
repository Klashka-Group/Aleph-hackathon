import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

/**
 * AES-256-GCM helpers for storing user-supplied secrets (per-agent LLM API
 * keys — see Settings) at rest. ENCRYPTION_KEY is a server-only secret,
 * never sent to the browser; without it these throw rather than silently
 * storing plaintext. Ciphertext format: "<ivHex>:<authTagHex>:<cipherHex>".
 */

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getKey(): Buffer {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) {
    if (process.env.NODE_ENV !== "production") {
      return scryptSync("agentpay-dev-encryption-key", "agentpay-encryption-salt", 32);
    }
    throw new Error("ENCRYPTION_KEY is not configured.");
  }
  // Derives a fixed 32-byte key regardless of the secret's own length/format
  // (openssl rand -hex 32 or any other reasonably-random string both work).
  return scryptSync(secret, "agentpay-encryption-salt", 32);
}

export function encryptSecret(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(payload: string): string {
  const key = getKey();
  const parts = payload.split(":");
  if (parts.length !== 3) throw new Error("Malformed encrypted payload.");
  const [ivHex, authTagHex, cipherHex] = parts;
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(cipherHex, "hex")), decipher.final()]);
  return decrypted.toString("utf8");
}

/** Last 4 characters only — safe to display so a user can recognize which key is stored without ever re-showing it. */
export function maskSecret(plaintext: string): string {
  if (plaintext.length <= 4) return "••••";
  return `••••${plaintext.slice(-4)}`;
}
