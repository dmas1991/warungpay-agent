# WarungPay Agent

**An AI buyer agent that pays for shop data with Stellar micropayments — no account, no API key, no invoice.**

WarungPay is a payment-gated stock API for a small Indonesian neighborhood shop (*warung*), plus a buyer agent that pays for each query automatically in XLM on the **Stellar testnet**. It implements the HTTP **402 Payment Required** pattern (x402-style) directly on Stellar: the API quotes a price, the agent pays on-chain, the API verifies the payment on Horizon and only then serves the data.

Built for **Stellar Hacks: Full Orbit** (December 2026), on the year's "agents got wallets" track.

## How it works

```
Agent                          WarungPay API                     Stellar testnet
  |  GET /api/stock?item=beras       |                                  |
  | --------------------------------> |                                  |
  |  402 { amount: 0.1 XLM,           |                                  |
  |        pay_to: G..., memo: wp-… } |                                  |
  | <-------------------------------- |                                  |
  |  pay 0.1 XLM, memo = wp-…         |                                  |
  | --------------------------------------------------------------->     |
  |  GET /api/stock?item=beras        |                                  |
  |  x-payment-tx: <hash>             |  verify tx on Horizon:           |
  | --------------------------------> |  successful? memo matches?       |
  |                                   |  payment >= price to pay_to?     |
  |  200 { stock: 42, price_idr: … }  |                                  |
  | <-------------------------------- |                                  |
```

Key properties:

- **Pay-per-query, no accounts.** The shop never issues API keys or manages subscriptions; any agent with a Stellar wallet can buy one answer at a time.
- **Single-use challenges.** Each 402 quote carries a random memo nonce that expires in 5 minutes and can be redeemed exactly once — replaying a payment hash is rejected (HTTP 409).
- **Verified, not trusted.** The server checks the transaction on Horizon itself: success flag, memo, destination, asset, and amount. A forged or underpaid hash gets nothing.
- **Owner-set budget guardrails.** The buyer agent refuses any quote above a per-query cap (default 0.5 XLM) or beyond a session budget (default 2 XLM), and refuses non-testnet / non-XLM offers. An autonomous agent with a wallet needs hard limits, not good intentions.
- **Safe retries.** Payment submission retries reuse the same signed transaction, so a network hiccup can never double-pay.

## Who it is for

Small shops in Indonesia run on thin margins and WhatsApp messages. WarungPay is a sketch of how a shop could sell live stock/price data to the coming wave of shopping and procurement agents — priced per answer, settled in seconds on Stellar, with no platform in between. The same pattern fits any pay-per-answer API: data feeds, device telemetry, document lookups.

## How to run

Requires Node.js >= 18. One command runs the whole demo (creates and funds two testnet accounts via Friendbot if needed, starts the API, and has the agent buy three stock answers):

```bash
npm install
npm run demo
```

Expected output (hashes will differ):

```
[agent] 402 received. Paying 0.1000000 XLM to GBI3… (memo wp-34162bdf81d3a19b)
[agent] Paid. tx: 90ddb0e60568417424b57f5b3ab5a0cbd64fa150c260384c1ea91a86441373ea
[agent] Beras premium 5kg: stock=42, price=Rp74.000 (paid 0.1000000 XLM, tx 90dd…)
[agent] Session spend: 0.3000000 / 2 XLM
```

Other commands:

```bash
npm run setup    # create + Friendbot-fund testnet accounts (secrets -> .env.local, gitignored)
npm run server   # run the API on http://localhost:4021
npm run agent -- beras minyak   # buyer agent queries specific items
npm test         # end-to-end test against Stellar testnet (402 -> pay -> 200 -> replay 409)
```

Configuration via environment variables: `PORT` (4021), `PRICE_XLM` (0.1), `MAX_PER_QUERY_XLM` (0.5), `SESSION_BUDGET_XLM` (2), `HORIZON_URL` (testnet Horizon). No secrets are needed in the repo: `npm run setup` generates fresh testnet keypairs locally.

## Proof it runs on Stellar (testnet)

- Shop/server account: `GBI3FUC2DHJ6RXYFN5ON3VT5CGB7MZA3FCT6APS6Q3SMUKFUWEIRRXNQ`
- Buyer agent account: `GDLCXN3ZZ66ZAWPLJ4UFTYCY4M6A3EUCAYXYHHL6O72NE7YNS3VPM7O4`
- Example payment transactions (0.1 XLM each, memo = challenge nonce):
  - [`90ddb0e6…73ea`](https://stellar.expert/explorer/testnet/tx/90ddb0e60568417424b57f5b3ab5a0cbd64fa150c260384c1ea91a86441373ea) — beras (rice)
  - [`e34c608e…f59`](https://stellar.expert/explorer/testnet/tx/e34c608e7e45233fa89aee13f3a718e67ae60cae6ad4b4e331d2280aaf301f59) — minyak (cooking oil)
  - [`70ead032…a1dc`](https://stellar.expert/explorer/testnet/tx/70ead032a383bcb36acb162859cd7bbea710fbdc9f95ac77a9bac3ee0db2a1dc) — kopi (coffee)
  - [`46cc56bf…cd7`](https://stellar.expert/explorer/testnet/tx/46cc56bff859ec74c113c66247604d6f1bfbfc1222ab16dc4e9a6e2b6f8aacd7) — gula (sugar, from `npm test`)

Account IDs and hashes are also in [`public-config.json`](public-config.json). Verify any of them on [Stellar Expert (testnet)](https://stellar.expert/explorer/testnet) or via Horizon: `https://horizon-testnet.stellar.org/transactions/<hash>`.

## Honest scope

What is real: the full 402 quote → on-chain payment → Horizon verification → data flow, replay protection, budget guardrails, and the end-to-end test, all against live Stellar testnet with the official `@stellar/stellar-sdk`.

What is simplified, on purpose:

- This is an **x402-style** implementation built directly on Stellar payments, not the official x402 protocol/facilitator stack.
- Stock data is a small in-memory catalog (5 items), standing in for a shop's real inventory system.
- Challenge state is in-memory; a production deployment would persist nonces and use a database.
- Testnet only. Nothing here touches mainnet or real funds.

## Project layout

```
src/server.js   Payment-gated stock API (402 challenges + Horizon verification)
src/agent.js    Buyer agent with per-query and session budget guardrails
src/stellar.js  Stellar SDK helpers: Friendbot funding, payment, verification
src/setup.js    Creates/funds testnet accounts; secrets stay in .env.local
src/demo.js     One-command end-to-end demo
test/e2e.js     End-to-end test against Stellar testnet
```

## License

MIT — see [LICENSE](LICENSE).
