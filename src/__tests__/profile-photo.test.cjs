const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const sharp = require('sharp');

process.env.DATABASE_URL = 'postgresql://localhost/unused';
process.env.JWT_SECRET = 'avatar-test-only';
process.env.NODE_ENV = 'test';

const { createApp } = require('../../dist/app');
const { pool } = require('../../dist/database/connection');
const { generateToken } = require('../../dist/utils/jwt.util');

test('profile photos are validated and saved for the authenticated user', async t => {
  const writes = [];
  t.mock.method(pool, 'query', async (_sql, values) => {
    writes.push(values);
    return { rowCount: 1 };
  });

  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/profile/photo';
  const token = generateToken({ userId: 7, email: 'avatar@example.invalid' });
  const headers = { Authorization: 'Bearer ' + token };
  const upload = (image, name = 'image') => {
    const body = new FormData();
    body.append(name, new Blob([image], { type: 'image/png' }), 'avatar.png');
    return fetch(url, { method: 'PUT', headers, body });
  };
  const png = await sharp({
    create: { width: 640, height: 480, channels: 3, background: 'blue' },
  }).png().toBuffer();

  assert.equal((await fetch(url, { method: 'PUT' })).status, 401);
  const response = await upload(png);
  assert.equal(response.status, 200);
  const { data, resultCode } = await response.json();
  assert.equal(resultCode, 0);
  assert.ok(data.photos, 'successful upload must return data.photos');
  const { small, large } = data.photos;
  assert.deepEqual(writes, [[7, small, large]]);
  for (const [image, size] of [[small, 96], [large, 384]]) {
    assert.match(image, /^data:image\/webp;base64,/);
    const metadata = await sharp(Buffer.from(image.split(',')[1], 'base64')).metadata();
    assert.equal(metadata.format, 'webp');
    assert.equal(metadata.width, size);
    assert.equal(metadata.height, size);
  }

  assert.equal((await fetch(url, { method: 'PUT', headers })).status, 400);
  assert.equal((await upload(png, 'other')).status, 400);
  assert.equal((await upload('invalid image')).status, 400);
  assert.equal((await upload(Buffer.alloc(5 * 1024 * 1024 + 1))).status, 413);
  assert.equal(writes.length, 1);

  assert.equal((await fetch(url, { method: 'DELETE' })).status, 401);
  const removed = await fetch(url, { method: 'DELETE', headers });
  assert.equal(removed.status, 200);
  assert.deepEqual((await removed.json()).data.photos, { small: null, large: null });
  assert.deepEqual(writes[1], [7, null, null]);
});
