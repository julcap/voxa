#!/usr/bin/env node
// Usage: npm run model -- [turbo|small|base]
// Downloads open Whisper weights (+ the small Silero VAD model) into the app's models folder.
const { STT_MODELS, VAD_MODEL, modelPath } = require('../src/main/models');
const { ensureModel } = require('../src/main/download');

async function get(model) {
  console.log(`↓ ${model.file}\n  ${model.url}`);
  const fetched = await ensureModel(model, {
    onProgress: ({ received, total }) =>
      process.stdout.write(`\r  ${(received / 1048576).toFixed(0)}${total ? ` / ${(total / 1048576).toFixed(0)}` : ''} MB`),
  });
  console.log(fetched ? `\n✓ saved ${modelPath(model.file)}` : `✓ ${model.file} already present`);
}

(async () => {
  const name = process.argv[2] || 'turbo';
  if (!STT_MODELS[name]) {
    console.error(`Unknown model "${name}". Choose: ${Object.keys(STT_MODELS).join(', ')}`);
    process.exit(1);
  }
  await get(VAD_MODEL);
  await get(STT_MODELS[name]);
})().catch((e) => { console.error('\n✗', e.message); process.exit(1); });
