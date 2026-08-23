# Binance Spot Testnet demo

This integration is demo-only. It sends authenticated requests exclusively to
Binance Spot Testnet and never to Binance Mainnet. Testnet balances and orders
are virtual; they are not real funds.

## Create Testnet credentials

1. Open [Binance Spot Testnet](https://testnet.binance.vision/) and use a
   dedicated test account.
2. Open API Management and create a new API key and secret for the Testnet
   account.
3. Enable only the permissions needed for this demo: account/user-data reads
   and Spot trading. Do not enable withdrawals. Never copy a Mainnet key into
   this configuration.
4. Keep the secret private. If it is exposed, revoke it in Testnet API
   Management and create a replacement.

The Binance API documentation describes authenticated endpoints as signed and
requires an API key header; KAi handles that request construction internally.

## Configure KAi

Copy the template and fill only the local, git-ignored file:

```bash
cp .env.example .env.local
```

Set these values in `.env.local`:

```env
BINANCE_TESTNET_API_KEY=your_testnet_api_key
BINANCE_TESTNET_API_SECRET=your_testnet_api_secret
BINANCE_TESTNET_BASE_URL=https://testnet.binance.vision
BINANCE_TRADING_MODE=testnet
BINANCE_MAX_TRADE_USDT=100
BINANCE_ALLOWED_SYMBOLS=BTCUSDT,ETHUSDT,BNBUSDT,SOLUSDT
RUN_BINANCE_TESTNET_INTEGRATION_TESTS=false
```

The application rejects any mode other than `testnet`, Binance Mainnet, and
arbitrary Binance hosts. The configured maximum is applied in code before an
order is submitted. Tools additionally restrict symbols to the allowlist.

## Demo flow

1. Start Supabase and KAi using the normal setup in the root README.
2. Configure the Spot Testnet credentials above.
3. Ask the agent: `Check the current BTC market and simulate investing 25 USDT in BTC.`
4. KAi reads Testnet market data with `get_crypto_price`.
5. The agent creates a BUY intent; the server-side Binance policy checks the
   environment, symbol, and maximum trade amount.
6. `buy_crypto_testnet` sends a `MARKET BUY` for `BTCUSDT` using
   `quoteOrderQty=25`.
7. The response identifies `Binance Spot Testnet`, the filled quantity,
   spent USDT, pair, and order ID.
8. Ask: `Show my Binance Testnet portfolio.` The agent reads the real virtual
   account balances with `get_testnet_portfolio`.
9. To demonstrate a sale, ask: `Sell 0.001 BTC.` The agent estimates the
   Testnet notional, applies policy, verifies available BTC and symbol filters,
   then sends a `MARKET SELL` with `quantity=0.001`.
10. Ask for Testnet orders to inspect open orders, recent trades, or a specific
    order status.

Every trade is audited with internal events such as `trade_requested`,
`trade_policy_approved`, `trade_policy_rejected`, `trade_submitted`,
`trade_filled`, and `trade_failed`. Secrets, signatures, WDK seed material,
and private keys are never included in those events or agent responses.

## Separate subsystems

Binance Testnet is used only for simulated market data, account balances,
portfolio reads, and Spot BUY/SELL operations. x402 remains the paid-API
discovery/payment flow, and Tether WDK remains the Sepolia USD₮ wallet flow.
No x402 headers are sent to Binance and no Binance order is paid through WDK.

## Integration tests

The default test suite uses mocked HTTP responses and does not need Binance
credentials. Real Testnet integration tests, if added later, must remain behind
`RUN_BINANCE_TESTNET_INTEGRATION_TESTS=false` and be enabled explicitly by the
developer.
