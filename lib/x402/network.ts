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

  const sameOrigin = allowedOrigin !== undefined && url.origin === allowedOrigin;
  if (sameOrigin || process.env.X402_ALLOW_PRIVATE_HOSTS === "true") return url;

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
  const sensitive = new Set(["authorization", "cookie", "proxy-authorization"]);
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => !sensitive.has(name.toLowerCase()))
  );
}

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized === "::1" || normalized === "::" || normalized.startsWith("fe80:")) {
    return true;
  }
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;

  const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  const ipv4 = mapped ?? (isIP(normalized) === 4 ? normalized : undefined);
  if (!ipv4) return false;
  const [a, b] = ipv4.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}
