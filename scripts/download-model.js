#!/usr/bin/env node
// Usage: npm run model -- [turbo|small|base]
// Downloads open Whisper weights (+ the small Silero VAD model) into the app's models folder.
const fs = require('fs');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');
const { STT_MODELS, VAD_MODEL, modelPath } = require('../src/main/models');
const { modelsDir } = require('../src/main/paths');

async function download({ file, url }) {
  const dest = modelPath(file);
  if (fs.existsSync(dest)) return console.log(`✓ ${file} already present`);
  fs.mkdirSync(modelsDir(), { recursive: true });
  console.log(`↓ ${file}\n  ${url}`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  if (!res.body) throw new Error(`Empty response body for ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  let got = 0, last = 0;
  const body = Readable.fromWeb(/** @type {any} */ (res.body));
  body.on('data', (c) => {
    got += c.length;
    if (total && Date.now() - last > 1000) {
      last = Date.now();
      process.stdout.write(`\r  ${(got / 1048576).toFixed(0)} / ${(total / 1048576).toFixed(0)} MB`);
    }
  });
  const tmp = dest + '.part';
  await pipeline(body, fs.createWriteStream(tmp));
  fs.renameSync(tmp, dest); // never leave a truncated model that looks complete
  console.log(`\n✓ saved ${dest}`);
}

(async () => {
  const name = process.argv[2] || 'turbo';
  if (!STT_MODELS[name]) {
    console.error(`Unknown model "${name}". Choose: ${Object.keys(STT_MODELS).join(', ')}`);
    process.exit(1);
  }
  await download(VAD_MODEL);
  await download(STT_MODELS[name]);
})().catch((e) => { console.error('\n✗', e.message); process.exit(1); });
