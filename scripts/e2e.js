// Real-audio smoke test of the local engine: macOS `say` → WAV → whisper-server → cleanup.
// Usage: node scripts/e2e.js [model]   (model: turbo|small|base)
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WhisperServer, findBinary, dictionaryPrompt } = require('../src/main/stt');
const { STT_MODELS, VAD_MODEL, modelPath } = require('../src/main/models');
const { clean } = require('../src/main/cleanup');
const { encodeWav } = require('../src/main/wav');

const SAMPLES = [
  { say: 'Um, so I think we should, uh, ship the Kubernetes update on Friday.', dict: ['Kubernetes'] },
  { say: 'Hola, quiero reservar una mesa para cuatro personas esta noche.', lang: 'es' },
];

(async () => {
  const model = process.argv[2] || 'turbo';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-e2e-'));
  const server = new WhisperServer({
    binary: findBinary(''),
    model: modelPath(STT_MODELS[model].file),
    vad: modelPath(VAD_MODEL.file),
  });
  let t = Date.now();
  await server.start();
  console.log(`server ready in ${Date.now() - t} ms (${model})`);

  for (const s of SAMPLES) {
    const wav = path.join(dir, 'in.wav');
    const voice = s.lang === 'es' ? ['-v', 'Paulina'] : [];
    execFileSync('say', [...voice, '-o', wav, '--data-format=LEI16@16000', s.say]);
    const buf = fs.readFileSync(wav);
    t = Date.now();
    const raw = await server.transcribe(buf, { language: s.lang || 'auto', prompt: dictionaryPrompt(s.dict || []) });
    const ms = Date.now() - t;
    const settings = { cleanup: { mode: 'rules' }, dictionary: s.dict || [], snippets: [] };
    console.log(`\nsaid:    ${s.say}\nraw:     ${raw}\ncleaned: ${await clean(raw, settings)}\n(${ms} ms for ${(buf.length / 32000).toFixed(1)}s audio)`);
  }

  // Silence must not hallucinate
  const silent = encodeWav(new Int16Array(32000)); // 2 s of digital silence
  console.log('\nsilence →', JSON.stringify(await server.transcribe(silent)));
  server.stop();
})().catch((e) => { console.error(e); process.exit(1); });
