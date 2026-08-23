/**
 * Next.js server-boot hook (official API, not a custom convention). Resumes
 * polling for any stop-loss/take-profit position watch that survived a
 * server restart — the watch itself is never lost (it lives in Postgres),
 * only the in-process "is polling" timer resets on restart.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { ensureWatcherStartedIfAnyOpenWatches } = await import("@/lib/binance/position-watcher");
      await ensureWatcherStartedIfAnyOpenWatches();
    } catch (error) {
      // Never fail server boot over this — e.g. Supabase env vars not yet
      // configured in a fresh checkout. The watcher also gets a lazy
      // ensureWatcherStarted() call every time a new watch is created.
      console.error("[KAI] Could not resume position watches on boot:", error);
    }
  }
}
