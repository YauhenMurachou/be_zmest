const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');

process.env.DATABASE_URL = 'postgresql://localhost/unused';
process.env.JWT_SECRET = 'transport-test-only';
process.env.NODE_ENV = 'production';
process.env.FRONTEND_URL = 'https://frontend.example';
process.env.RENDER_FREE_PROXY = 'false';
const { createApp } = require('../../dist/app');

test('production auth requires HTTPS before parsing credentials', async (t) => {
  for (const trustedProxy of [false, true]) {
    if (trustedProxy) {
      process.env.TRUSTED_PROXY_ADDRESSES = 'loopback';
    } else {
      delete process.env.TRUSTED_PROXY_ADDRESSES;
    }

    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    const origin = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await fetch(origin + '/health')).status, 200);

    for (const route of ['dialogs', 'users', 'profile/1', 'posts', 'chat/ticket']) {
      assert.equal((await fetch(origin + '/api/' + route)).status, 403);
    }

    for (const route of ['login', 'register']) {
      for (const scheme of ['http', 'https']) {
        const response = await fetch(origin + '/api/auth/' + route, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-Proto': scheme },
          body: '{}',
        });
        // A secure request reaches body validation; this fixture needs no database.
        const expectedStatus = trustedProxy && scheme === 'https' ? 400 : 403;
        assert.equal(response.status, expectedStatus);
        assert.equal((await response.json()).resultCode, 1);
      }
    }
  }
});
