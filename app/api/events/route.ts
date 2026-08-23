import { NextRequest } from "next/server";
import { InvalidEventQueryError, listRecentEvents, newestEventCursor, parseEventQuery } from "@/lib/events";
import { enforceRateLimit, noStoreJson, requireInternalApiKey } from "@/lib/security";

export const runtime = "nodejs";

/** GET /api/events?agentId=<uuid>&taskId=<uuid>&after=<ISO timestamp>&limit=50 */
export async function GET(request: NextRequest) {
  const securityError = requireInternalApiKey(request) ?? enforceRateLimit(request, "events-list", 60);
  if (securityError) return securityError;

  try {
    const events = await listRecentEvents(parseEventQuery(request.nextUrl));
    return noStoreJson({ events, nextCursor: newestEventCursor(events) });
  } catch (error) {
    if (error instanceof InvalidEventQueryError) {
      return noStoreJson({ error: error.message }, { status: 400 });
    }
    return noStoreJson({ error: "Unable to read events." }, { status: 500 });
  }
}
