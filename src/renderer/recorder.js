// Hidden window that owns the microphone. The mic is opened only while the
// hotkey is held, so the OS "mic in use" indicator matches actual recording.

let stream = null;
let recorder = null;
let chunks = [];
let starting = null;

async function start() {
  chunks = [];
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.start(100);
}

async function stop(discard) {
  try {
    await starting; // the key may be released before getUserMedia resolves
  } catch {
    return; // start() already reported its error
  }
  if (!recorder || recorder.state === 'inactive') return;
  await new Promise((resolve) => {
    recorder.onstop = resolve;
    recorder.stop();
  });
  stream.getTracks().forEach((t) => t.stop());
  recorder = stream = null;
  if (discard) return;
  try {
    const wav = await toWav(new Blob(chunks, { type: 'audio/webm' }));
    if (wav) window.voxa.sendAudio(wav);
    else window.voxa.sendRecEmpty();
  } catch (err) {
    window.voxa.sendRecError(`decode failed: ${err.message}`);
  }
}

// whisper.cpp wants 16 kHz mono PCM. An AudioContext created at 16 kHz makes
// decodeAudioData resample for us, so no ffmpeg is needed anywhere.
const MIN_SAMPLES = 16000 * 0.25; // shorter than 250 ms: nothing to transcribe
const MIN_RMS = 0.003; // below this it's room noise; skip so Whisper can't hallucinate

async function toWav(blob) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  await ctx.close();
  const f32 = audio.getChannelData(0);
  if (f32.length < MIN_SAMPLES) return null;

  let sumSq = 0;
  const pcm = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    sumSq += v * v;
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  if (Math.sqrt(sumSq / f32.length) < MIN_RMS) return null;

  const header = new DataView(new ArrayBuffer(44));
  const w = (o, str) => [...str].forEach((c, i) => header.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); header.setUint32(4, 36 + pcm.byteLength, true);
  w(8, 'WAVEfmt '); header.setUint32(16, 16, true);
  header.setUint16(20, 1, true); header.setUint16(22, 1, true);
  header.setUint32(24, 16000, true); header.setUint32(28, 32000, true);
  header.setUint16(32, 2, true); header.setUint16(34, 16, true);
  w(36, 'data'); header.setUint32(40, pcm.byteLength, true);
  return new Blob([header, pcm]).arrayBuffer();
}

window.voxa.onRecCommand(({ cmd, discard }) => {
  if (cmd === 'start') {
    starting = start();
    starting.catch((err) => window.voxa.sendRecError(err.message));
  } else if (cmd === 'stop') {
    stop(discard);
  }
});
