const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { test } = require('node:test');
const { WebSocket } = require('ws');

process.env.DATABASE_URL = 'postgresql://localhost/unused';
process.env.JWT_SECRET = 'chat-test-only';
process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'https://frontend.example';

const { createApp } = require('../../dist/app');
const { attachChatSocket } = require('../../dist/chat.socket');
const { pool } = require('../../dist/database/connection');
const { generateToken } = require('../../dist/utils/jwt.util');

const startChat = async t => {
  const app = createApp();
  const server = createServer(app);
  attachChatSocket(server, app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = '127.0.0.1:' + server.address().port;
  const clients = [];
  t.after(() => {
    for (const client of clients) {
      client.terminate();
    }
    return new Promise(resolve => server.close(resolve));
  });

  const post = (path, userId, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (userId) {
      const token = generateToken({ userId, email: 'test@example.invalid' });
      headers.Authorization = 'Bearer ' + token;
    }
    return fetch('http://' + origin + '/api/chat/' + path, {
      method: 'POST', headers, body: JSON.stringify(body),
    });
  };
  const connect = async (ticket, headers) => {
    const client = new WebSocket('ws://' + origin + '/api/chat', {
      origin: process.env.FRONTEND_URL,
      headers,
    });
    clients.push(client);
    await once(client, 'open');
    client.send(ticket);
    return client;
  };
  const ticketFor = async userId => {
    const response = await post('ticket', userId);
    assert.equal(response.status, 200);
    return (await response.json()).data.ticket;
  };
  return { post, connect, ticketFor };
};

const readFrame = async client => JSON.parse((await once(client, 'message'))[0].toString());

test('chat authenticates each subscription, broadcasts saved messages and restores history',
  { timeout: 5000 }, async t => {
    const rows = [];
    t.mock.method(pool, 'query', async (_sql, values) => {
      if (values.length === 1) {
        return { rows };
      }
      const [userId, message] = values;
      const saved = { id: 1, userId, userName: 'Ada', photo: null, message };
      rows.push(saved);
      return { rows: [saved] };
    });
    const { connect, post, ticketFor } = await startChat(t);
    assert.equal((await post('ticket')).status, 401);
    assert.equal((await post('messages', null, { message: 'hello' })).status, 401);

    const ticket = await ticketFor(7);
    const first = await connect(ticket);
    assert.deepEqual(await readFrame(first), { type: 'history', messages: [] });
    const replay = await connect(ticket);
    assert.equal((await once(replay, 'close'))[0], 1008);
    const second = await connect(await ticketFor(8));
    assert.deepEqual(await readFrame(second), { type: 'history', messages: [] });

    for (const message of ['   ', 'x'.repeat(2001)]) {
      assert.equal((await post('messages', 7, { message })).status, 400);
    }
    assert.equal(rows.length, 0);
    const received = Promise.all([readFrame(first), readFrame(second)]);
    const response = await post('messages', 7, { message: ' hello ', userId: 8 });
    assert.equal(response.status, 201);
    const message = { id: 1, userId: 7, userName: 'Ada', photo: null, message: 'hello' };
    const frame = { type: 'message', message };
    assert.deepEqual(await received, [frame, frame]);
    first.close();
    const reconnect = await connect(await ticketFor(7));
    assert.deepEqual(await readFrame(reconnect), { type: 'history', messages: [message] });
  });

test('chat closes the socket if loading history fails', { timeout: 5000 }, async t => {
  t.mock.method(pool, 'query', async () => { throw new Error('unavailable'); });
  const { connect, ticketFor } = await startChat(t);
  const client = await connect(await ticketFor(1));
  assert.equal((await once(client, 'close'))[0], 1011);
});

test('chat merges a concurrent send with the initial snapshot once', { timeout: 5000 }, async t => {
  let resolveHistory;
  const history = new Promise(resolve => { resolveHistory = resolve; });
  let started;
  const reading = new Promise(resolve => { started = resolve; });
  const saved = { id: 2, userId: 7, userName: 'Ada', photo: null, message: 'hello' };
  t.mock.method(pool, 'query', async (_sql, values) => {
    if (values.length === 1) {
      started();
      return history;
    }
    return { rows: [saved] };
  });
  const { connect, post, ticketFor } = await startChat(t);
  const client = await connect(await ticketFor(8));
  await reading;
  await post('messages', 7, { message: 'hello' });
  const frame = readFrame(client);
  resolveHistory({ rows: [saved] });
  assert.deepEqual(await frame, { type: 'history', messages: [saved] });
});

test('production rejects insecure chat requests and upgrades from untrusted proxies', async t => {
  process.env.NODE_ENV = 'production';
  delete process.env.TRUSTED_PROXY_ADDRESSES;
  t.after(() => { process.env.NODE_ENV = 'test'; });
  const { connect, post } = await startChat(t);
  assert.equal((await post('ticket', 7)).status, 403);
  await assert.rejects(
    connect('unused', { 'X-Forwarded-Proto': 'https' }),
    /Unexpected server response: 401/,
  );
});

test('tickets enforce the redemption deadline even before timer cleanup', t => {
  const { issueChatTicket, consumeChatTicket } = require('../../dist/services/chat.service');
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const ticket = issueChatTicket(27, now + 60_000);
  Date.now.mock.mockImplementation(() => now + 30_000);
  assert.equal(consumeChatTicket(ticket), undefined);
});

test('chat budgets are independent per account and route', async t => {
  const { post } = await startChat(t);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const body = { message: '  ' };
  for (let i = 0; i < 12; i++) {
    assert.equal((await post('messages', 41, body)).status, 400);
  }
  const limited = await post('messages', 41, body);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '10');
  assert.equal((await post('messages', 42, body)).status, 400);
  assert.equal((await post('ticket', 41)).status, 200);
  Date.now.mock.mockImplementation(() => now + 10_001);
  assert.equal((await post('messages', 41, body)).status, 400);
});

test('closing a subscribed client releases its account slot', { timeout: 5000 }, async t => {
  t.mock.method(pool, 'query', async () => ({ rows: [] }));
  const { connect, ticketFor } = await startChat(t);
  const clients = [];
  for (let i = 0; i < 5; i++) {
    const client = await connect(await ticketFor(91));
    assert.equal((await readFrame(client)).type, 'history');
    clients.push(client);
  }
  const extra = await connect(await ticketFor(91));
  assert.equal((await once(extra, 'close'))[0], 1008);
  clients[0].close();
  await once(clients[0], 'close');
  const reopened = await connect(await ticketFor(91));
  assert.equal((await readFrame(reopened)).type, 'history');
});
