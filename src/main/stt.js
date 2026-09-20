// On-device speech-to-text: runs whisper.cpp's `whisper-server` as a child
// process bound to 127.0.0.1 and keeps the model loaded between dictations
// (spawning a CLI per utterance would reload hundreds of MB every time).

const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { localFetch } = require('./net');
const { STT_MODELS, VAD_MODEL, modelPath } = require('./models');

const exe = process.platform === 'win32' ? 'whisper-server.exe' : 'whisper-server';

function isExecutable(p) {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

// Order: explicit setting → env → bundled with the app → built from source (build/bin) → PATH / Homebrew.
function findBinary(explicit) {
  const dirs = (process.env.PATH || '').split(path.delimiter).concat(['/opt/homebrew/bin', '/usr/local/bin']);
  const candidates = [
    explicit,
    process.env.WHISPER_SERVER,
    process.resourcesPath && path.join(process.resourcesPath, 'bin', exe),
    path.join(__dirname, '..', '..', 'build', 'bin', exe),
    ...dirs.map((d) => path.join(d, exe)),
  ].filter(Boolean);
  return candidates.find(isExecutable) || null;
}

function engineStatus(settings) {
  const models = {};
  for (const [name, m] of Object.entries(STT_MODELS)) models[name] = fs.existsSync(modelPath(m.file));
  return {
    binary: findBinary(settings.stt.binary),
    models,
    vad: fs.existsSync(modelPath(VAD_MODEL.file)),
  };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const address = s.address();
      if (!address || typeof address === 'string') return reject(new Error('Could not reserve a loopback port'));
      s.close(() => resolve(address.port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class WhisperServer extends EventEmitter {
  // opts: { binary, model (file path), vad (file path|null), threads }
  constructor(opts) {
    super();
    this.opts = opts;
    this.proc = null;
    this.port = 0;
    this.starting = null;
  }

  start() {
    if (!this.starting) {
      this.starting = this.#launch().catch((err) => {
        this.starting = null;
        throw err;
      });
    }
    return this.starting;
  }

  async #launch() {
    const { binary, model, vad, threads = 4 } = this.opts;
    if (!binary) throw new Error('whisper-server not found. Packaged releases bundle it; from source, run "npm run build:engine" or install whisper.cpp (brew install whisper-cpp).');
    if (!fs.existsSync(model)) throw new Error(`Speech model missing: ${model}. Download it in Settings (or run "npm run model").`);

    this.port = await freePort();
    const args = ['-m', model, '--host', '127.0.0.1', '--port', String(this.port), '-nt', '-t', String(threads)];
    if (vad && fs.existsSync(vad)) args.push('--vad', '--vad-model', vad);

    const tail = [];
    const proc = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    proc.stderr.on('data', (d) => {
      tail.push(...d.toString().split('\n').filter(Boolean));
      tail.splice(0, Math.max(0, tail.length - 15));
    });
    let exited = false;
    proc.on('exit', (code) => {
      exited = true;
      this.proc = null;
      this.starting = null; // next transcribe() relaunches
      this.emit('exit', code);
    });
    this.proc = proc;

    const deadline = Date.now() + 90_000; // big models take a while on first load
    while (Date.now() < deadline) {
      if (exited) throw new Error(`whisper-server exited during startup:\n${tail.join('\n')}`);
      try {
        await localFetch(`http://127.0.0.1:${this.port}/`, { signal: AbortSignal.timeout(1000) });
        this.emit('ready');
        return;
      } catch {
        await sleep(250);
      }
    }
    this.stop();
    throw new Error('whisper-server did not become ready in time');
  }

  /**
   * @param {Buffer} wav 16 kHz mono 16-bit PCM WAV
   * @param {{ language?: string, prompt?: string, signal?: AbortSignal }} [opts]
   * @returns {Promise<{ text: string, language: string | null }>} language is what Whisper detected,
   *   by English name ("spanish")
   */
  async transcribeDetailed(wav, { language = 'auto', prompt = '', signal } = {}) {
    await this.start();
    const form = new FormData();
    form.append('file', new Blob([/** @type {any} */ (wav)], { type: 'audio/wav' }), 'audio.wav');
    form.append('response_format', 'verbose_json'); // plain "json" omits the detected language
    form.append('temperature', '0');
    form.append('language', language);
    if (prompt) form.append('prompt', prompt);

    const res = await localFetch(`http://127.0.0.1:${this.port}/inference`, { method: 'POST', body: form, signal });
    if (!res.ok) throw new Error(`Transcription failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    if (json.error) throw new Error(`Transcription failed: ${json.error}`);
    return { text: (json.text || '').replace(/\s+/g, ' ').trim(), language: json.language || null };
  }

  /**
   * @param {Buffer} wav
   * @param {{ language?: string, prompt?: string, signal?: AbortSignal }} [opts]
   * @returns {Promise<string>}
   */
  async transcribe(wav, opts) {
    return (await this.transcribeDetailed(wav, opts)).text;
  }

  stop() {
    this.proc?.kill();
    this.proc = null;
    this.starting = null;
  }
}

/**
 * The one place that decides which speech engine runs.
 * @param {Settings} settings
 * @param {{ threads?: number }} [opts]
 * @returns {SttBackend}
 */
function createBackend(settings, { threads } = {}) {
  return new WhisperServer({
    binary: findBinary(settings.stt.binary),
    model: modelPath(STT_MODELS[settings.stt.model].file),
    vad: modelPath(VAD_MODEL.file),
    threads,
  });
}

// Whisper prompt = prior context; a glossary steers spelling of names/jargon.
const dictionaryPrompt = (words) => (words.length ? `Glossary: ${words.join(', ')}.` : '');

module.exports = { WhisperServer, createBackend, findBinary, engineStatus, dictionaryPrompt };
