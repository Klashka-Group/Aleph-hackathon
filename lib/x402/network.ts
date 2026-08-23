import { isIP } from "node:net";
import { lookup } from "node:dns/promises";

export class UnsafeTargetUrlError extends Error {}

export async function assertSafeTargetUrl(
  rawUrl: string,
  allowedOrigin?: string
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UnsafeTargetUrlError("URL must be an absolute HTTP(S) URL.");
  }

  if (!(["http:", "https:"] as string[]).includes(url.protocol)) {
    throw new UnsafeTargetUrlError("Only HTTP and HTTPS URLs are supported.");
  }
  if (url.username || url.password) {
    throw new UnsafeTargetUrlError("URLs containing credentials are not allowed.");
  }
  if (url.hash) throw new UnsafeTargetUrlError("URL fragments are not allowed.");
  for (const key of url.searchParams.keys()) {
    if (/(?:api[-_]?key|access[-_]?token|authorization|password|passphrase|secret|signature)/i.test(key)) {
      throw new UnsafeTargetUrlError("Secrets in upstream URL query parameters are not allowed.");
    }
  }

  const sameOriginDemo =
    allowedOrigin !== undefined &&
    url.origin === allowedOrigin &&
    url.pathname === "/api/paid-data";
  if (sameOriginDemo) return url;

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".localhost")) {
    throw new UnsafeTargetUrlError("Private network targets are not allowed.");
  }

  if (isIP(hostname)) {
    if (isPrivateAddress(hostname)) {
      throw new UnsafeTargetUrlError("Private network targets are not allowed.");
    }
    return url;
  }

  try {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    if (addresses.some(({ address }) => isPrivateAddress(address))) {
      throw new UnsafeTargetUrlError("Private network targets are not allowed.");
    }
  } catch (error) {
    if (error instanceof UnsafeTargetUrlError) throw error;
    throw new UnsafeTargetUrlError("Target host could not be resolved.");
  }

  return url;
}

export function sanitizeStoredHeaders(
  headers: Record<string, string> | undefined
): Record<string, string> {
  if (!headers) return {};
  const forbidden = new Set([
    "authorization",
    "connection",
    "content-length",
    "cookie",
    "host",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "x-agentpay-internal-key",
    "x-payment-proof",
    "x-payment-requirement-id",
  ]);
  const entries = Object.entries(headers);
  if (entries.length > 32) throw new UnsafeTargetUrlError("Too many upstream request headers.");
  const safe: Record<string, string> = {};
  let totalBytes = 0;
  for (const [rawName, value] of entries) {
    const name = rawName.trim().toLowerCase();
    if (!/^[a-z0-9!#$%&'*+.^_`|~-]+$/.test(name) || forbidden.has(name)) {
      throw new UnsafeTargetUrlError(`Upstream request header "${rawName}" is not allowed.`);
    }
    if (/[\r\n]/.test(value)) throw new UnsafeTargetUrlError("Upstream request header contains invalid characters.");
    totalBytes += Buffer.byteLength(name) + Buffer.byteLength(value);
    if (totalBytes > 8_192) throw new UnsafeTargetUrlError("Upstream request headers are too large.");
    safe[name] = value;
  }
  return safe;
}

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase();
  if (
    normalized === "::1" ||
    normalized === "::" ||
    /^fe[89ab][0-9a-f]:/.test(normalized) ||
    normalized.startsWith("ff")
  ) {
    return true;
  }
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;

  const dottedMapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  const hexMapped = normalized.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  const mapped = dottedMapped ?? (hexMapped
    ? `${parseInt(hexMapped[1], 16) >> 8}.${parseInt(hexMapped[1], 16) & 255}.${parseInt(hexMapped[2], 16) >> 8}.${parseInt(hexMapped[2], 16) & 255}`
    : undefined);
  const ipv4 = mapped ?? (isIP(normalized) === 4 ? normalized : undefined);
  if (!ipv4) return false;
  const [a, b] = ipv4.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}
