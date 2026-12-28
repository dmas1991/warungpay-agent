'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ENV_FILE = path.join(ROOT, '.env.local');
const PUBLIC_FILE = path.join(ROOT, 'public-config.json');

function loadEnv() {
  const out = {};
  if (fs.existsSync(ENV_FILE)) {
    for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m) out[m[1]] = m[2].trim();
    }
  }
  return { ...out, ...process.env };
}

module.exports = {
  ROOT,
  ENV_FILE,
  PUBLIC_FILE,
  HORIZON_URL: process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org',
  FRIENDBOT_URL: process.env.FRIENDBOT_URL || 'https://friendbot.stellar.org',
  PRICE_XLM: process.env.PRICE_XLM || '0.1000000',
  PORT: Number(process.env.PORT || 4021),
  loadEnv,
};
