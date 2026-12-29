const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { test } = require('node:test');
const { Client } = require('pg');
const { WebSocket } = require('ws');

Object.assign(process.env, {
  NODE_ENV: 'production',
  FRONTEND_URL: 'https://frontend.example',
  DATABASE_URL: 'postgresql://localhost/unused?sslmode=no-verify&channel_binding=require',
  JWT_SECRET: 'deployment-test-only',
  RENDER: 'true',
  RENDER_SERVICE_TYPE: 'web',
  RENDER_FREE_PROXY: 'true',
  TRUSTED_PROXY_ADDRESSES: '',
});

const { createApp } = require('../../dist/app');
const { attachChatSocket } = require('../../dist/chat.socket');
const { pool } = require('../../dist/database/connection');
const { generateToken } = require('../../dist/utils/jwt.util');

test('production forces certificate verification even with an insecure connection string', () => {
  const options = new URL(pool.options.connectionString).searchParams;
  assert.equal(options.get('sslmode'), 'verify-full');
  assert.equal(options.get('channel_binding'), 'require');
  const client = new Client(pool.options);
  assert.ok(client.ssl);
  assert.notEqual(client.ssl.rejectUnauthorized, false);
});

test('rejects invalid browser origins and refuses Render mode outside Render', () => {
  const frontend = process.env.FRONTEND_URL;
  try {
    for (const origin of ['', '*', 'http://frontend.example', frontend + '/Zmest']) {
      process.env.FRONTEND_URL = origin;
      assert.throws(createApp, /FRONTEND_URL/);
    }
    process.env.FRONTEND_URL = frontend;
    process.env.RENDER = 'false';
    assert.throws(createApp, /RENDER_FREE_PROXY/);
  } finally {
    process.env.FRONTEND_URL = frontend;
    process.env.RENDER = 'true';
  }
});

test('Render Free accepts forwarded HTTPS and WSS for the configured Pages origin', async t => {
  const app = createApp();
  assert.equal(app.get('trust proxy fn')('127.0.0.1', 1), false);
  const server = createServer(app);
  attachChatSocket(server, app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const host = '127.0.0.1:' + server.address().port;
  const api = 'http://' + host + '/api';
  const origin = process.env.FRONTEND_URL;
  const headers = { 'X-Forwarded-Proto': 'https', Origin: origin };
  assert.equal((await fetch(api + '/auth/me')).status, 403);
  const anonymous = await fetch(api + '/auth/me', { headers });
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get('access-control-allow-origin'), origin);
  const connect = async (origin, headers) => {
    const client = new WebSocket('ws://' + host + '/api/chat', { origin, headers });
    await once(client, 'open');
    client.terminate();
  };
  await assert.rejects(connect(origin, {}), /401/);
  await assert.rejects(connect('https://other.example', { 'X-Forwarded-Proto': 'https' }), /401/);
  await connect(origin, headers);

  t.mock.method(pool, 'query', async () => { throw new Error('private database failure'); });
  const token = generateToken({ userId: 7, email: 'test@example.invalid' });
  const failed = await fetch(api + '/auth/me', {
    headers: { ...headers, Authorization: 'Bearer ' + token },
  });
  assert.equal(failed.status, 500);
  assert.deepEqual((await failed.json()).messages, ['Internal server error']);
});
