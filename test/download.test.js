const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { downloadFile } = require('../src/main/download');
const { isModelHostUrl } = require('../src/main/net');

const PAYLOAD = Buffer.from('pretend these are model weights'.repeat(1000));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const loopbackOnly = (u) => new URL(u).hostname === '127.0.0.1';

// Local stand-in for Hugging Face: /model redirects to /blob like the real thing does.
/** @param {(req: http.IncomingMessage, res: http.ServerResponse) => boolean | void} [override] */
async function withServer(fn, override) {
  const server = http.createServer((req, res) => {
    if (override?.(req, res)) return;
    if (req.url === '/model') {
      res.writeHead(302, { location: '/blob', 'x-linked-etag': `"${sha(PAYLOAD)}"` });
      return res.end();
    }
    if (req.url === '/blob') {
      res.writeHead(200, { 'content-length': PAYLOAD.length });
      return res.end(PAYLOAD);
    }
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
  const address = /** @type {import('node:net').AddressInfo} */ (server.address());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-dl-'));
  try {
    await fn(`http://127.0.0.1:${address.port}`, dir);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('downloads through a redirect, reports progress, verifies the checksum', async () => {
  await withServer(async (base, dir) => {
    const dest = path.join(dir, 'models', 'm.bin');
    /** @type {DownloadProgress[]} */
    const seen = [];
    await downloadFile(`${base}/model`, dest, { allowUrl: loopbackOnly, onProgress: (p) => seen.push(p) });
    assert.deepStrictEqual(fs.readFileSync(dest), PAYLOAD);
    assert.ok(!fs.existsSync(`${dest}.part`));
    const last = seen[seen.length - 1];
    assert.strictEqual(last.received, PAYLOAD.length);
    assert.strictEqual(last.total, PAYLOAD.length);
  });
});

test('a checksum mismatch leaves no file behind', async () => {
  await withServer(
    async (base, dir) => {
      const dest = path.join(dir, 'm.bin');
      await assert.rejects(() => downloadFile(`${base}/model`, dest, { allowUrl: loopbackOnly }), /checksum/);
      assert.ok(!fs.existsSync(dest));
      assert.ok(!fs.existsSync(`${dest}.part`));
    },
    (req, res) => {
      if (req.url !== '/model') return false;
      res.writeHead(302, { location: '/blob', 'x-linked-etag': `"${'0'.repeat(64)}"` }).end();
      return true;
    },
  );
});

test('HTTP errors fail cleanly', async () => {
  await withServer(async (base, dir) => {
    const dest = path.join(dir, 'm.bin');
    await assert.rejects(() => downloadFile(`${base}/missing`, dest, { allowUrl: loopbackOnly }), /HTTP 404/);
    assert.ok(!fs.existsSync(dest));
  });
});

test('a redirect to a host outside the allowlist is refused', async () => {
  await withServer(
    async (base, dir) => {
      const dest = path.join(dir, 'm.bin');
      await assert.rejects(() => downloadFile(`${base}/model`, dest, { allowUrl: loopbackOnly }), /Blocked download from evil\.example/);
      assert.ok(!fs.existsSync(dest));
    },
    (req, res) => {
      res.writeHead(302, { location: 'https://evil.example/steal' }).end();
      return true;
    },
  );
});

test('aborting cancels the download and removes the partial file', async () => {
  await withServer(
    async (base, dir) => {
      const dest = path.join(dir, 'm.bin');
      const ctrl = new AbortController();
      const p = downloadFile(`${base}/blob`, dest, { allowUrl: loopbackOnly, signal: ctrl.signal, onProgress: () => ctrl.abort() });
      await assert.rejects(() => p);
      assert.ok(!fs.existsSync(dest));
      assert.ok(!fs.existsSync(`${dest}.part`));
    },
    (req, res) => {
      // Send half the body, then stall.
      res.writeHead(200, { 'content-length': PAYLOAD.length });
      res.write(PAYLOAD.subarray(0, 1000));
      return true;
    },
  );
});

test('the model-host allowlist is Hugging Face over HTTPS only', () => {
  for (const u of [
    'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/x.bin',
    'https://cas-bridge.xethub.hf.co/abc',
    'https://cdn-lfs.hf.co/x',
  ]) {
    assert.ok(isModelHostUrl(u), u);
  }
  for (const u of [
    'http://huggingface.co/x',
    'https://huggingface.co.evil.com/x',
    'https://evilhuggingface.co/x',
    'https://example.com/x',
    'https://api.openai.com/v1',
    'not a url',
  ]) {
    assert.ok(!isModelHostUrl(u), u);
  }
});
