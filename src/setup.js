'use strict';
/**
 * One-time setup: create two Stellar TESTNET keypairs (shop server + buyer
 * agent), fund them with Friendbot (free testnet XLM), and store the secrets
 * in .env.local (gitignored, never committed). Public keys go to
 * public-config.json so judges can verify the accounts on-chain.
 */
const fs = require('fs');
const { ENV_FILE, PUBLIC_FILE, loadEnv } = require('./config');
const { StellarSdk, fundWithFriendbot, accountExists } = require('./stellar');

async function ensureAccount(label, env, publicKeyName, secretKeyName) {
  let publicKey = env[publicKeyName];
  let secret = env[secretKeyName];
  let fundingTx = null;
  if (!publicKey || !secret) {
    const kp = StellarSdk.Keypair.random();
    publicKey = kp.publicKey();
    secret = kp.secret();
    console.log(`[setup] Generated ${label} keypair: ${publicKey}`);
  }
  if (!(await accountExists(publicKey))) {
    fundingTx = await fundWithFriendbot(publicKey);
    console.log(`[setup] Funded ${label} via Friendbot. tx: ${fundingTx}`);
  } else {
    console.log(`[setup] ${label} account already exists on testnet: ${publicKey}`);
  }
  return { publicKey, secret, fundingTx };
}

async function main() {
  const env = loadEnv();
  const serverAcct = await ensureAccount('server', env, 'SERVER_PUBLIC_KEY', 'SERVER_SECRET_KEY');
  const agentAcct = await ensureAccount('agent', env, 'AGENT_PUBLIC_KEY', 'AGENT_SECRET_KEY');

  fs.writeFileSync(
    ENV_FILE,
    [
      `SERVER_PUBLIC_KEY=${serverAcct.publicKey}`,
      `SERVER_SECRET_KEY=${serverAcct.secret}`,
      `AGENT_PUBLIC_KEY=${agentAcct.publicKey}`,
      `AGENT_SECRET_KEY=${agentAcct.secret}`,
      '',
    ].join('\n'),
    { mode: 0o600 }
  );

  let previous = {};
  try {
    previous = JSON.parse(fs.readFileSync(PUBLIC_FILE, 'utf8'));
  } catch (_) {}
  const pub = {
    network: 'stellar-testnet',
    horizon: 'https://horizon-testnet.stellar.org',
    server_account: serverAcct.publicKey,
    agent_account: agentAcct.publicKey,
    server_funding_tx: serverAcct.fundingTx || previous.server_funding_tx || null,
    agent_funding_tx: agentAcct.fundingTx || previous.agent_funding_tx || null,
  };
  fs.writeFileSync(PUBLIC_FILE, JSON.stringify(pub, null, 2) + '\n');
  console.log('[setup] Wrote .env.local (secrets, gitignored) and public-config.json');
  console.log(JSON.stringify(pub, null, 2));
}

main().catch((e) => {
  console.error('[setup] Failed:', e.message);
  process.exit(1);
});
