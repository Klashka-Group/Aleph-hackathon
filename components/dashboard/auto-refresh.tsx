"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * #30 real-time mechanism: polls router.refresh() on an interval, which
 * re-runs Server Components (and their data fetching) for the current route
 * without a full page reload or losing client-side state elsewhere. Chosen
 * over Supabase Realtime/SSE for simplicity — the tables it would subscribe
 * to have zero anon-role RLS policies by design (service-role only), and
 * standing up a second real-time channel just for the dashboard would add
 * meaningful complexity for a hackathon MVP where a few seconds of latency
 * is invisible in practice.
 */
export function AutoRefresh({ intervalMs = 4000 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const id = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(id);
  }, [router, intervalMs]);

  return null;
}
