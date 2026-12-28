'use strict';
/**
 * Buyer agent: asks the WarungPay API for stock data, and when the API
 * answers 402 it pays the quoted testnet XLM automatically — but only
 * within hard budget guardrails set by its owner.
 */
const { PORT, loadEnv } = require('./config');
const { payXlm } = require('./stellar');

const env = loadEnv();
const AGENT_SECRET = env.AGENT_SECRET_KEY;
const API_BASE = process.env.API_BASE || `http://localhost:${PORT}`;

// Owner-set guardrails: the agent refuses anything outside these bounds.
const MAX_PER_QUERY_XLM = Number(process.env.MAX_PER_QUERY_XLM || 0.5);
const SESSION_BUDGET_XLM = Number(process.env.SESSION_BUDGET_XLM || 2.0);
let spentThisSession = 0;

async function queryStock(item) {
  const first = await fetch(`${API_BASE}/api/stock?item=${encodeURIComponent(item)}`);
  if (first.status === 200) return first.json();
  if (first.status !== 402) {
    throw new Error(`API answered ${first.status}: ${await first.text()}`);
  }

  const challenge = await first.json();
  const offer = challenge.accepts && challenge.accepts[0];
  if (!offer) throw new Error('402 response carried no payment offer');

  const amount = Number(offer.amount);
  if (offer.network !== 'stellar-testnet' || offer.asset !== 'XLM') {
    throw new Error(`Refusing unexpected payment offer: ${offer.network}/${offer.asset}`);
  }
  if (amount > MAX_PER_QUERY_XLM) {
    throw new Error(`Refusing: price ${amount} XLM exceeds per-query cap ${MAX_PER_QUERY_XLM} XLM`);
  }
  if (spentThisSession + amount > SESSION_BUDGET_XLM) {
    throw new Error(`Refusing: session budget ${SESSION_BUDGET_XLM} XLM would be exceeded`);
  }

  console.log(`[agent] 402 received. Paying ${offer.amount} XLM to ${offer.pay_to} (memo ${offer.memo})`);
  const txHash = await payXlm({
    secret: AGENT_SECRET,
    destination: offer.pay_to,
    amount: offer.amount,
    memo: offer.memo,
  });
  spentThisSession += amount;
  console.log(`[agent] Paid. tx: ${txHash}`);
  console.log(`[agent] Explorer: https://stellar.expert/explorer/testnet/tx/${txHash}`);

  const second = await fetch(`${API_BASE}/api/stock?item=${encodeURIComponent(item)}`, {
    headers: { 'x-payment-tx': txHash, 'x-payment-nonce': offer.memo },
  });
  const body = await second.json();
  if (second.status !== 200) {
    throw new Error(`Paid but API answered ${second.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function main() {
  if (!AGENT_SECRET) {
    console.error('AGENT_SECRET_KEY missing. Run `npm run setup` first.');
    process.exit(1);
  }
  const items = process.argv.slice(2).length ? process.argv.slice(2) : ['beras', 'minyak'];
  for (const item of items) {
    const result = await queryStock(item);
    console.log(
      `[agent] ${result.name}: stock=${result.stock}, price=Rp${result.price_idr.toLocaleString('id-ID')}` +
        (result.paid ? ` (paid ${result.paid.amount_xlm} XLM, tx ${result.paid.tx_hash})` : '')
    );
  }
  console.log(`[agent] Session spend: ${spentThisSession.toFixed(7)} / ${SESSION_BUDGET_XLM} XLM`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error('[agent] Failed:', e.message);
    process.exit(1);
  });
}

module.exports = { queryStock };
