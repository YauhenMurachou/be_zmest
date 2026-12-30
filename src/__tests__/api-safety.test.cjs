const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');

process.env.DATABASE_URL = 'postgresql://localhost/unused';
process.env.JWT_SECRET = 'local-test-only';
process.env.NODE_ENV = 'test';

const { createApp } = require('../../dist/app');
const { pool } = require('../../dist/database/connection');
const { generateToken } = require('../../dist/utils/jwt.util');

const client = async t => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const token = generateToken({ userId: 7, email: 'alex@example.invalid' });
  return (path, method = 'GET', body) => fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
};

test('a status is served as plain text and public posts omit account addresses', async t => {
  const request = await client(t);
  t.mock.method(pool, 'query', async () => ({ rows: [{
    status: '<em>news</em>', author_email: 'private@example.invalid', author_username: 'Alex', author_id: 7,
  }] }));
  const status = await request('/profile/status/7');
  assert.match(status.headers.get('content-type'), /^text\/plain/);
  assert.equal(status.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await status.text(), '<em>news</em>');
  const posts = await request('/posts');
  assert.deepEqual((await posts.json()).data.posts[0].author, { id: 7, username: 'Alex' });
});

test('invalid input is rejected before database access, including overlong UTF-8 passwords', async t => {
  const request = await client(t);
  const query = t.mock.method(pool, 'query', async () => { throw new Error('Unexpected query'); });
  const result = await request('/auth/register', 'POST', {
    username: 'Alice', email: 'alice@example.invalid', password: 'я'.repeat(37),
  });
  assert.equal(result.status, 400);
  assert.equal((await request('/profile', 'PUT', { fullName: 'Alex', contacts: { github: [] } })).status, 400);
  assert.equal((await request('/posts', 'POST', { title: '  ', content: 'Test' })).status, 400);
  assert.equal((await request('/dialogs/1.5/messages')).status, 400);
  assert.equal(query.mock.callCount(), 0);
});

test('failed reads and writes return a generic error without leaking internal details', async t => {
  const request = await client(t);
  t.mock.method(pool, 'query', async () => { throw new Error('private database details'); });
  for (const [path, method, data] of [
    ['/profile/7'], ['/users'], ['/follow/8'], ['/posts/author/7'], ['/dialogs'],
    ['/dialogs/9/messages', 'POST', { body: 'test' }], ['/profile/status', 'PUT', { status: 'test' }],
  ]) {
    const response = await request(path, method, data);
    assert.equal(response.status, 500);
    assert.deepEqual((await response.json()).messages, ['Internal server error']);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

test('a username conflict on profile edit identifies the field without exposing SQL', async t => {
  const request = await client(t);
  t.mock.method(pool, 'query', async () => {
    throw Object.assign(new Error('database details'), { code: '23505', constraint: 'users_username_key' });
  });
  const result = await request('/profile', 'PUT', { fullName: 'Alex' });
  assert.equal(result.status, 409);
  assert.deepEqual((await result.json()).messages, ['Username already taken']);
});

test('the public directory distinguishes anonymous requests from rejected sessions', async t => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  t.mock.method(pool, 'query', async sql => ({ rows: sql.includes('COUNT(*)') ? [{ total: 0 }] : [] }));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/users';
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(url, { headers: { Authorization: 'Bearer expired' } })).status, 403);
  assert.equal((await fetch(url, { headers: { Authorization: 'Basic value' } })).status, 401);
});

test('only the newest conversation page marks messages as read and timestamps keep milliseconds', async t => {
  const request = await client(t);
  const addedAt = new Date('2026-01-08T10:20:30.456Z');
  const updates = [];
  t.mock.method(pool, 'query', async (sql, params) => {
    if (sql.includes('SELECT id FROM dialogs')) return { rows: [{ id: 1 }] };
    if (sql.includes('COUNT(*)')) return { rows: [{ total: 2 }] };
    if (sql.includes('UPDATE messages')) {
      updates.push(params);
      return { rowCount: 1 };
    }
    return { rows: [{ id: 42, added_at: addedAt, sender_id: 8, recipient_id: 7, body: 'Hello' }] };
  });
  assert.equal((await request('/dialogs/8/messages?page=2&count=1')).status, 200);
  assert.deepEqual(updates, []);
  const latest = await request('/dialogs/8/messages?page=1&count=1');
  assert.equal((await latest.json()).data.items[0].addedAt, addedAt.toISOString());
  assert.deepEqual(updates, [[1, 7, 42]]);
});
