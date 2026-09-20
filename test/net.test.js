const test = require('node:test');
const assert = require('node:assert');
const { isLoopbackUrl, localFetch } = require('../src/main/net');

test('allows only loopback hosts', () => {
  for (const u of ['http://127.0.0.1:8080/x', 'http://localhost:11434/v1', 'http://[::1]:1/', 'http://127.1.2.3/']) {
    assert.ok(isLoopbackUrl(u), u);
  }
  for (const u of ['https://api.openai.com/v1', 'http://192.168.1.5/', 'http://127.0.0.1.evil.com/', 'http://0.0.0.0/', 'not a url']) {
    assert.ok(!isLoopbackUrl(u), u);
  }
});

test('localFetch refuses external URLs before any request is made', async () => {
  await assert.rejects(() => localFetch('https://example.com/'), /Blocked non-local request/);
});
