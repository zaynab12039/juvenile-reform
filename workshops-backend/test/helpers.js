// Starts the real API on a free port against the database in the environment (DB_NAME...)
// and gives small helpers to call it. Used by `npm test` locally and in CI.
// The database must be prepared first: `npm run db:setup` on an EMPTY database.
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { authenticator } = require('otplib');
const pool = require('../db');

const PASSWORD = process.env.SEED_PASSWORD || 'Demo2026!';

const freePort = () => new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.listen(0, () => {
    const { port } = srv.address();
    srv.close(() => resolve(port));
  });
  srv.on('error', reject);
});

async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });

  const base = `http://127.0.0.1:${port}/api`;
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) return { base, stop: () => child.kill(), output: () => output };
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`The API did not start:\n${output}`);
}

function client(base) {
  const call = async (method, p, { token, body, headers = {} } = {}) => {
    const res = await fetch(base + p, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  };

  // Signs in a demo account, including the authenticator step (setup on first sign-in).
  const login = async (who) => {
    const email = `${who}@renova.demo`;
    const first = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
    if (first.status !== 200) throw new Error(`Login ${email}: ${first.status} ${JSON.stringify(first.data)}`);
    if (first.data.accessToken) return first.data.accessToken;
    const secret = first.data.secret
      || (await pool.query('SELECT mfa_secret FROM users WHERE email = $1', [email])).rows[0].mfa_secret;
    const second = await call('POST', '/auth/mfa', { body: { mfaToken: first.data.mfaToken, code: authenticator.generate(secret) } });
    if (second.status !== 200) throw new Error(`MFA ${email}: ${second.status} ${JSON.stringify(second.data)}`);
    return second.data.accessToken;
  };

  return { call, login };
}

module.exports = { startServer, client, pool };
