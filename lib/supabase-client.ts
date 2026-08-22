import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client, authenticated with the service-role key.
 *
 * This module must only be imported from server code (API routes, agent
 * runtime). The service-role key bypasses Row Level Security and must never
 * be sent to the browser — see .env.example for which vars are NEXT_PUBLIC_
 * (safe for the client) vs server-only.
 */

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) return cachedClient;

  // Supabase's current dashboard labels these server credentials as
  // SUPABASE_URL / SUPABASE_SECRET_KEY. Keep the original names supported so
  // existing team .env.local files continue to work.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing Supabase configuration. Set SUPABASE_URL and SUPABASE_SECRET_KEY " +
        "(or the legacy NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY) in .env.local."
    );
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false },
  });

  return cachedClient;
}
