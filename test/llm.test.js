const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { clean, llmCleanup, plausible } = require('../src/main/cleanup');

function mockLlm(reply) {
  let lastBody = null;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      lastBody = JSON.parse(body);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: reply } }] }));
    });
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ url: `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/v1`, close: () => server.close(), body: () => lastBody }),
    ),
  );
}

const settings = (baseUrl) => ({
  language: 'en',
  cleanup: { mode: 'local-llm', baseUrl, model: 'test' },
  dictionary: ['Kubernetes'],
  snippets: [],
});

test('local LLM cleanup sends transcript as data and uses the reply', async () => {
  const m = await mockLlm('Meet at 4pm.');
  try {
    const out = await clean('meet at 3 no 4pm', settings(m.url), { appName: 'Slack' });
    assert.strictEqual(out, 'Meet at 4pm.');
    assert.match(m.body().messages[0].content, /Kubernetes/);
    assert.match(m.body().messages[1].content, /<transcript>/);
  } finally {
    m.close();
  }
});

test('strips <think> blocks from reasoning models', async () => {
  const m = await mockLlm('<think>hmm</think>Ship it on Friday.');
  try {
    assert.strictEqual(await llmCleanup('ship it on friday', { baseUrl: m.url, model: 't', dictionary: [] }), 'Ship it on Friday.');
  } finally {
    m.close();
  }
});

test('implausible LLM output (model answered instead of cleaning) falls back to rules', async () => {
  const m = await mockLlm('Sure! Here is a long essay about that topic. '.repeat(20));
  try {
    assert.strictEqual(await clean('um what time is it', settings(m.url)), 'What time is it');
  } finally {
    m.close();
  }
});

test('unreachable LLM falls back to rules', async () => {
  assert.strictEqual(await clean('um hello there', settings('http://127.0.0.1:1/v1')), 'Hello there');
});

test('a non-local LLM URL is refused and falls back to rules', async () => {
  assert.strictEqual(await clean('um hello there', settings('https://api.example.com/v1')), 'Hello there');
});

test('plausible() bounds', () => {
  assert.ok(plausible('hello world this is text', 'Hello world, this is text.'));
  assert.ok(!plausible('hi', 'x'.repeat(500)));
});
