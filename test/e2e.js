'use strict';
/**
 * End-to-end test against Stellar testnet:
 * unpaid request -> 402, agent pays -> 200, replay of same nonce -> 409,
 * unknown item -> 404.
 */
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const assert = require('assert');
const { ROOT, PORT, loadEnv } = require('../src/config');
const { payXlm } = require('../src/stellar');

const BASE = `http://localhost:${PORT}`;

async function waitForHealth() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('API not healthy');
}

async function main() {
  execFileSync('node', [path.join(ROOT, 'src/setup.js')], { stdio: 'pipe' });
  const env = loadEnv();
  const api = spawn('node', [path.join(ROOT, 'src/server.js')], { stdio: 'pipe' });
  try {
    await waitForHealth();

    const unpaid = await fetch(`${BASE}/api/stock?item=gula`);
    assert.strictEqual(unpaid.status, 402, 'unpaid request must be 402');
    const challenge = await unpaid.json();
    const offer = challenge.accepts[0];
    assert.strictEqual(offer.network, 'stellar-testnet');
    console.log('PASS unpaid -> 402 with challenge', offer.memo);

    const unknown = await fetch(`${BASE}/api/stock?item=tidak-ada`);
    assert.strictEqual(unknown.status, 404);
    console.log('PASS unknown item -> 404');

    const txHash = await payXlm({
      secret: env.AGENT_SECRET_KEY,
      destination: offer.pay_to,
      amount: offer.amount,
      memo: offer.memo,
    });
    console.log('Paid tx:', txHash);

    const paid = await fetch(`${BASE}/api/stock?item=gula`, {
      headers: { 'x-payment-tx': txHash, 'x-payment-nonce': offer.memo },
    });
    assert.strictEqual(paid.status, 200, 'paid request must be 200');
    const body = await paid.json();
    assert.strictEqual(body.item, 'gula');
    assert.strictEqual(body.paid.tx_hash, txHash);
    console.log('PASS paid -> 200', JSON.stringify(body));

    const replay = await fetch(`${BASE}/api/stock?item=gula`, {
      headers: { 'x-payment-tx': txHash, 'x-payment-nonce': offer.memo },
    });
    assert.strictEqual(replay.status, 409, 'replay must be rejected');
    console.log('PASS replay -> 409');

    console.log('ALL TESTS PASSED');
  } finally {
    api.kill();
  }
}

main().catch((e) => {
  console.error('TEST FAILED:', e.message);
  process.exit(1);
});
