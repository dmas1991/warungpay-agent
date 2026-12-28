'use strict';
const StellarSdk = require('@stellar/stellar-sdk');
const { HORIZON_URL, FRIENDBOT_URL } = require('./config');

const server = new StellarSdk.Horizon.Server(HORIZON_URL);

async function fundWithFriendbot(publicKey) {
  const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Friendbot failed (${res.status}): ${JSON.stringify(body).slice(0, 300)}`);
  return body.hash;
}

async function accountExists(publicKey) {
  try {
    await server.loadAccount(publicKey);
    return true;
  } catch (e) {
    if (e.response && e.response.status === 404) return false;
    throw e;
  }
}

/** Send a native XLM payment with a text memo. Returns the transaction hash. */
async function payXlm({ secret, destination, amount, memo }) {
  const keypair = StellarSdk.Keypair.fromSecret(secret);
  const account = await server.loadAccount(keypair.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: StellarSdk.Networks.TESTNET,
  })
    .addOperation(
      StellarSdk.Operation.payment({
        destination,
        asset: StellarSdk.Asset.native(),
        amount: String(amount),
      })
    )
    .addMemo(StellarSdk.Memo.text(memo))
    .setTimeout(60)
    .build();
  tx.sign(keypair);
  const txHash = tx.hash().toString('hex');
  // Retry transient network failures by resubmitting the SAME signed
  // transaction (same hash/sequence), so a retry can never double-pay.
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await server.submitTransaction(tx);
      return result.hash;
    } catch (e) {
      lastError = e;
      try {
        const existing = await server.transactions().transaction(txHash).call();
        if (existing.successful) return txHash;
      } catch (_) {
        /* not on chain yet */
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw lastError;
}

/**
 * Verify on Horizon that `txHash` is a successful testnet transaction whose
 * memo equals `expectedMemo` and which contains a native payment of at least
 * `minAmount` XLM to `destination`. Returns { ok, reason, amount, from }.
 */
async function verifyPayment({ txHash, destination, minAmount, expectedMemo }) {
  let tx;
  try {
    tx = await server.transactions().transaction(txHash).call();
  } catch (e) {
    return { ok: false, reason: 'transaction not found on Horizon testnet' };
  }
  if (!tx.successful) return { ok: false, reason: 'transaction was not successful' };
  if (tx.memo_type !== 'text' || tx.memo !== expectedMemo) {
    return { ok: false, reason: 'memo does not match the payment challenge' };
  }
  const ops = await server.operations().forTransaction(txHash).call();
  for (const op of ops.records) {
    if (
      op.type === 'payment' &&
      op.to === destination &&
      op.asset_type === 'native' &&
      Number(op.amount) >= Number(minAmount)
    ) {
      return { ok: true, amount: op.amount, from: op.from };
    }
  }
  return { ok: false, reason: 'no qualifying XLM payment to the server account' };
}

module.exports = { server, fundWithFriendbot, accountExists, payXlm, verifyPayment, StellarSdk };
