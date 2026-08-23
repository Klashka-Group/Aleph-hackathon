# Stop-loss / take-profit position watch demo

This builds on the Binance Spot Testnet integration (see
`docs/binance-testnet-demo.md`) — set that up first. Everything here is
Testnet-only; no real funds are involved.

## What this adds

After a Testnet BUY fills, the agent can set a stop-loss and/or take-profit
watch on that position. The watch runs unattended in the background (a
lightweight in-process poller, `lib/binance/position-watcher.ts`) and
auto-sells the full position the moment a threshold is crossed — no further
human input or agent turn is needed. This is a deliberate difference from
every payment on the Tether WDK wallet, which always pauses for human
approval: Binance trading is Testnet-only with no real funds at risk, and the
whole point of a stop-loss is to react before a human can click anything.

## Configure

`BINANCE_WATCH_POLL_MS` (default `15000`) controls how often the watcher
checks prices. Lower it temporarily for a faster demo trigger, e.g.:

```env
BINANCE_WATCH_POLL_MS=3000
```

## Demo flow

1. Ask the agent: `Check the current BTC market and buy 25 USDT of BTC on Testnet.`
   Note the `orderId` in its reply.
2. Ask: `Set a stop-loss at 2% and take-profit at 5% on that BTC position.`
   The agent calls `set_stop_loss_take_profit` with the `orderId` — the entry
   price and quantity are re-derived from Binance's own order record, not
   from anything the model says.
3. Open `/dashboard/settings` (Trading tab) — the watch shows as `OPEN` with its computed
   stop-loss/take-profit trigger prices and the live current price.
4. To see it trigger without waiting for a real 2%/5% market move, ask for a
   tight threshold instead, e.g. `Set a stop-loss at 0.01% on that position` —
   Testnet prices drift enough to cross a threshold that tight within a poll
   cycle or two.
5. Once triggered, the watcher sells automatically — no further chat
   message needed. Refresh `/dashboard/settings` (Trading tab): the watch flips to
   `CLOSED_STOP_LOSS` or `CLOSED_TAKE_PROFIT` with its close price.
6. Check `/dashboard/activity` (or ask the agent `Show my position watches`):
   the full audit chain is visible — `position_watch_created` →
   `position_watch_triggered` → `trade_requested` → `trade_policy_approved` →
   `trade_submitted` → `trade_filled` → `position_watch_closed`.
7. To demonstrate cancellation instead of a trigger: set another watch, then
   either ask the agent `Cancel that position watch` (`cancel_position_watch`)
   or click "Cancel" on `/dashboard/settings` (Trading tab). It closes as `CLOSED_MANUAL`
   without selling.

## Restart resumes watching

Because the watch itself lives in Postgres (not just in memory), a server
restart doesn't lose it. `instrumentation.ts` re-arms the poller on boot:

1. Set a watch, confirm it shows `OPEN`.
2. Restart the dev server (`Ctrl+C`, `npm run dev`).
3. Leave it running past one more poll interval — the watch is still tracked
   and can still trigger, with no new tool call required.

## Failure handling

If a triggered sell keeps failing (e.g. the policy's max-trade-USDT cap was
lowered below the position's value), the watch retries up to
`WATCH_FAILURE_THRESHOLD` (3) times, then gives up as `CLOSED_ERROR` with
`last_error` set and a `position_watch_error` event — it never retries
silently forever.

## Separate subsystems

Same boundary as the base Binance integration: Testnet trading (including
watches) never touches x402 or the Tether WDK USD₮ wallet, and this watcher
never uses Binance Mainnet, withdrawals, margin, futures, or leverage.
