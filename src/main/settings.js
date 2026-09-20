const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { defaultCombo } = require('./hotkey');

// No credentials of any kind: everything runs on this machine.
/** @returns {Settings} */
const DEFAULTS = () => ({
  hotkey: defaultCombo(),
  language: 'auto',
  stt: {
    model: 'turbo', // turbo | small | base (see models.js)
    binary: '', // optional explicit path to whisper-server
  },
  cleanup: {
    mode: 'rules', // rules | local-llm
    baseUrl: 'http://127.0.0.1:11434/v1', // Ollama / llama.cpp server (loopback only)
    model: 'qwen2.5:3b',
  },
  dictionary: [], // words/names to bias STT toward and preserve in cleanup
  snippets: [], // { trigger, text }
});

const file = () => path.join(app.getPath('userData'), 'settings.json');

/** @returns {Settings} */
function load() {
  const d = DEFAULTS();
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {}
  return {
    ...d,
    ...saved,
    stt: { ...d.stt, ...saved.stt },
    cleanup: { ...d.cleanup, ...saved.cleanup },
  };
}

/** @param {Settings} s */
function save(s) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(s, null, 2));
}

module.exports = { load, save };
