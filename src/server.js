'use strict';
/**
 * WarungPay Agent — payment-gated stock API for a small Indonesian shop.
 *
 * Flow (HTTP 402, x402-style):
 *   1. GET /api/stock?item=beras            -> 402 + payment challenge
 *   2. Client pays PRICE_XLM on Stellar testnet with memo = challenge nonce
 *   3. GET /api/stock?item=beras  with header  x-payment-tx: <tx hash>
 *      -> server verifies the payment on Horizon, then returns the stock data
 *
 * Each challenge nonce is single-use (replay protection) and expires.
 */
const http = require('http');
const crypto = require('crypto');
const { PRICE_XLM, PORT, loadEnv } = require('./config');
const { verifyPayment } = require('./stellar');

const env = loadEnv();
const SERVER_ACCOUNT = env.SERVER_PUBLIC_KEY;
if (!SERVER_ACCOUNT) {
  console.error('SERVER_PUBLIC_KEY missing. Run `npm run setup` first.');
  process.exit(1);
}

const STOCK = {
  beras: { name: 'Beras premium 5kg', stock: 42, price_idr: 74000 },
  gula: { name: 'Gula pasir 1kg', stock: 18, price_idr: 17500 },
  minyak: { name: 'Minyak goreng 2L', stock: 7, price_idr: 42000 },
  telur: { name: 'Telur ayam 1kg', stock: 25, price_idr: 28000 },
  kopi: { name: 'Kopi bubuk 200g', stock: 0, price_idr: 24000 },
};

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const challenges = new Map(); // nonce -> { item, expiresAt, usedByTx }

function sendJson(res, status, body) {
  const data = JSON.stringify(body, null, 2);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(data);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/health') {
    return sendJson(res, 200, {
      ok: true,
      service: 'warungpay-agent',
      network: 'stellar-testnet',
      server_account: SERVER_ACCOUNT,
      price_xlm_per_query: PRICE_XLM,
    });
  }

  if (url.pathname === '/api/stock') {
    const item = (url.searchParams.get('item') || '').toLowerCase();
    if (!STOCK[item]) {
      return sendJson(res, 404, { error: 'unknown item', available: Object.keys(STOCK) });
    }

    const txHash = req.headers['x-payment-tx'];
    const nonce = req.headers['x-payment-nonce'];

    if (!txHash || !nonce) {
      const challengeNonce = 'wp-' + crypto.randomBytes(8).toString('hex');
      challenges.set(challengeNonce, {
        item,
        expiresAt: Date.now() + CHALLENGE_TTL_MS,
        usedByTx: null,
      });
      return sendJson(res, 402, {
        error: 'payment required',
        accepts: [
          {
            scheme: 'stellar-testnet-payment',
            network: 'stellar-testnet',
            asset: 'XLM',
            amount: PRICE_XLM,
            pay_to: SERVER_ACCOUNT,
            memo: challengeNonce,
            description: `One stock query for "${item}" at WarungPay`,
          },
        ],
      });
    }

    const challenge = challenges.get(nonce);
    if (!challenge) return sendJson(res, 400, { error: 'unknown payment nonce' });
    if (challenge.usedByTx) return sendJson(res, 409, { error: 'payment nonce already used' });
    if (Date.now() > challenge.expiresAt) {
      challenges.delete(nonce);
      return sendJson(res, 410, { error: 'payment challenge expired; request a new one' });
    }
    if (challenge.item !== item) {
      return sendJson(res, 400, { error: 'payment challenge was issued for a different item' });
    }

    const verdict = await verifyPayment({
      txHash,
      destination: SERVER_ACCOUNT,
      minAmount: PRICE_XLM,
      expectedMemo: nonce,
    });
    if (!verdict.ok) return sendJson(res, 402, { error: 'payment not verified', reason: verdict.reason });

    challenge.usedByTx = txHash;
    return sendJson(res, 200, {
      item,
      ...STOCK[item],
      paid: { amount_xlm: verdict.amount, from: verdict.from, tx_hash: txHash },
      explorer: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
    });
  }

  return sendJson(res, 404, { error: 'not found', routes: ['/health', '/api/stock?item=beras'] });
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`WarungPay API listening on http://localhost:${PORT}`);
    console.log(`Server account (testnet): ${SERVER_ACCOUNT}`);
    console.log(`Price per query: ${PRICE_XLM} XLM`);
  });
}

module.exports = server;
