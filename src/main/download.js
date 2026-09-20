// One-time download of open model weights. This is the only place the app is
// allowed to reach the internet, and it sends no user data: a plain GET of a
// public file. Electron-free so `npm run model` and the settings window share it.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { isModelHostUrl } = require('./net');
const { modelPath } = require('./models');

const MAX_REDIRECTS = 5;

/**
 * GET with redirects followed by hand so every hop is checked against the allowlist.
 * Also picks up the file's sha256 when Hugging Face advertises it (`x-linked-etag`).
 * @param {string} startUrl
 * @param {(url: string) => boolean} allowUrl
 * @param {AbortSignal | undefined} signal
 * @returns {Promise<{ res: Response, sha256: string | null }>}
 */
async function open(startUrl, allowUrl, signal) {
  let url = startUrl;
  let sha256 = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!allowUrl(url)) throw new Error(`Blocked download from ${new URL(url).host}: models may only come from Hugging Face.`);
    const res = await fetch(url, { redirect: 'manual', signal });
    const etag = (res.headers.get('x-linked-etag') || '').replace(/"/g, '');
    if (!sha256 && /^[0-9a-f]{64}$/.test(etag)) sha256 = etag;
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel();
      if (!location) throw new Error(`Redirect without a location from ${url}`);
      url = new URL(location, url).href;
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    if (!res.body) throw new Error(`Empty response body for ${url}`);
    return { res, sha256 };
  }
  throw new Error(`Too many redirects for ${startUrl}`);
}

/**
 * Downloads `url` to `dest` through a `.part` file, so an interrupted download can never
 * be mistaken for a complete model. Verifies length and (when known) sha256.
 * @param {string} url
 * @param {string} dest
 * @param {{ onProgress?: (p: DownloadProgress) => void, signal?: AbortSignal, allowUrl?: (url: string) => boolean }} [opts]
 */
async function downloadFile(url, dest, { onProgress, signal, allowUrl = isModelHostUrl } = {}) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  try {
    const { res, sha256 } = await open(url, allowUrl, signal);
    // Compressed responses have a different wire length; only trust the header when identity-encoded.
    const total = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length')) || 0;
    const hash = crypto.createHash('sha256');
    let received = 0;
    let lastReport = 0;
    const meter = new Transform({
      transform(chunk, _enc, cb) {
        received += chunk.length;
        hash.update(chunk);
        if (onProgress && Date.now() - lastReport >= 250) {
          lastReport = Date.now();
          onProgress({ received, total });
        }
        cb(null, chunk);
      },
    });
    const body = Readable.fromWeb(/** @type {any} */ (res.body));
    await pipeline(body, meter, fs.createWriteStream(tmp), { signal });
    onProgress?.({ received, total: total || received });

    if (total && received !== total) throw new Error(`Download incomplete: got ${received} of ${total} bytes`);
    if (sha256 && hash.digest('hex') !== sha256) throw new Error('Download corrupted: checksum does not match');
    fs.renameSync(tmp, dest);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * Makes sure a catalog model is on disk, downloading it if not. Resolves false when it already was.
 * @param {{ file: string, url: string }} model
 * @param {Parameters<typeof downloadFile>[2]} [opts]
 */
async function ensureModel(model, opts) {
  const dest = modelPath(model.file);
  if (fs.existsSync(dest)) return false;
  await downloadFile(model.url, dest, opts);
  return true;
}

module.exports = { downloadFile, ensureModel };
