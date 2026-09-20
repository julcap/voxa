// Closed-loop test of the real recorder window code (no microphone needed):
// TTS audio → fake mic stream → src/renderer/recorder.js → WAV → whisper-server.
// Run: npx electron scripts/selftest-recorder.js
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WhisperServer, findBinary } = require('../src/main/stt');
const { STT_MODELS, VAD_MODEL, modelPath } = require('../src/main/models');

const SENTENCE = 'Please remind me to call the dentist tomorrow morning at nine.';

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

app.whenReady().then(async () => {
  const wavPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-rt-')), 'in.wav');
  execFileSync('say', ['-o', wavPath, '--data-format=LEI16@16000', SENTENCE]);
  const b64 = fs.readFileSync(wavPath).toString('base64');

  const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: false, autoplayPolicy: 'no-user-gesture-required' } });
  const blank = path.join(path.dirname(wavPath), 'blank.html');
  fs.writeFileSync(blank, '<meta charset=utf-8>');
  await win.loadFile(blank); // file:// is a secure context, like the real app

  // Stub the preload bridge + getUserMedia BEFORE recorder.js loads.
  const result = await win.webContents.executeJavaScript(`
    new Promise(async (resolve, reject) => {
      try {
        const ac = new AudioContext();
        const src = ac.createBufferSource();
        src.buffer = await ac.decodeAudioData(Uint8Array.from(atob('${b64}'), c => c.charCodeAt(0)).buffer);
        const dest = ac.createMediaStreamDestination();
        src.connect(dest);
        navigator.mediaDevices.getUserMedia = async () => dest.stream;
        let onCmd;
        window.voxa = {
          onRecCommand: (cb) => (onCmd = cb),
          sendAudio: (buf) => resolve({ audio: Array.from(new Uint8Array(buf)) }),
          sendRecEmpty: () => resolve({ empty: true }),
          sendRecError: (m) => reject(new Error(m)),
        };
        const s = document.createElement('script');
        s.src = 'file://${path.join(__dirname, '..', 'src', 'renderer', 'recorder.js')}';
        s.onload = () => {
          onCmd({ cmd: 'start' });
          setTimeout(() => src.start(), 300);
          setTimeout(() => onCmd({ cmd: 'stop', discard: false }), 300 + src.buffer.duration * 1000 + 400);
        };
        document.head.appendChild(s);
      } catch (e) { reject(e); }
    });
  `);

  if (result.empty) throw new Error('recorder discarded the audio as empty');
  const wav = Buffer.from(result.audio);
  console.log(`recorder produced WAV: ${wav.length} bytes | header=${wav.toString('ascii', 0, 4)} rate=${wav.readUInt32LE(24)} ch=${wav.readUInt16LE(22)} bits=${wav.readUInt16LE(34)} | ${(wav.length / 32000).toFixed(1)}s`);

  const server = new WhisperServer({ binary: findBinary(''), model: modelPath(STT_MODELS.turbo.file), vad: modelPath(VAD_MODEL.file) });
  const text = await server.transcribe(wav);
  server.stop();
  console.log('said:      ', SENTENCE);
  console.log('transcript:', text);
  app.exit(0);
}).catch((e) => { console.error('FAIL', e); app.exit(1); });
