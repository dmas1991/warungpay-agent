'use strict';
/** One-command demo: setup (if needed) -> start API -> agent pays & queries. */
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const { ROOT, PORT } = require('./config');

async function waitForHealth(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://localhost:${PORT}/health`);
      if (res.ok) return res.json();
    } catch (_) {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('API did not become healthy in time');
}

async function main() {
  console.log('== WarungPay Agent demo (Stellar testnet) ==');
  execFileSync('node', [path.join(ROOT, 'src/setup.js')], { stdio: 'inherit' });

  const api = spawn('node', [path.join(ROOT, 'src/server.js')], { stdio: 'inherit' });
  try {
    const health = await waitForHealth();
    console.log('[demo] API healthy:', JSON.stringify(health));
    const items = process.argv.slice(2).length ? process.argv.slice(2) : ['beras', 'minyak', 'kopi'];
    execFileSync('node', [path.join(ROOT, 'src/agent.js'), ...items], { stdio: 'inherit' });
    console.log('[demo] Done. Every query above was paid on Stellar testnet; open the explorer links to verify.');
  } finally {
    api.kill();
  }
}

main().catch((e) => {
  console.error('[demo] Failed:', e.message);
  process.exit(1);
});
