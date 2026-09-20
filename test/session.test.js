const test = require('node:test');
const assert = require('node:assert');
const { DictationSession } = require('../src/main/session');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = () => new Promise((r) => setImmediate(r));

// A session wired to fakes. `clock.t` controls how long the key appears held.
function harness(overrides = {}) {
  const clock = { t: 0 };
  /** @type {{ clock: {t: number}, statuses: string[], recorder: string[], errors: string[], processed: Buffer[], session: DictationSession }} */
  // @ts-ignore session is assigned right below
  const h = { clock, statuses: [], recorder: [], errors: [], processed: [] };
  h.session = new DictationSession({
    recorder: {
      start: () => h.recorder.push('start'),
      stop: (discard) => h.recorder.push(discard ? 'stop:discard' : 'stop'),
    },
    process: async (audio, signal) => {
      h.processed.push(audio);
      return true;
    },
    onStatus: (status, message) => h.statuses.push(message ? `${status}:${message}` : status),
    onError: (err) => h.errors.push(err.message),
    now: () => clock.t,
    minHoldMs: 300,
    recorderTimeoutMs: 40,
    pipelineTimeoutMs: 40,
    flashMs: 30,
    errorFlashMs: 30,
    ...overrides,
  });
  return h;
}

// press, hold for `ms`, release
function hold(h, ms = 1000) {
  assert.strictEqual(h.session.press(), true);
  h.clock.t += ms;
  h.session.release();
}

test('happy path: listening → processing → done → idle', async () => {
  const h = harness();
  hold(h);
  assert.strictEqual(h.session.state, 'processing');
  h.session.audio(Buffer.from('wav'));
  await tick();
  assert.strictEqual(h.session.state, 'idle');
  assert.deepStrictEqual(h.recorder, ['start', 'stop']);
  assert.deepStrictEqual(h.statuses, ['listening', 'processing', 'done:Inserted']);
  await sleep(60);
  assert.strictEqual(h.statuses.at(-1), 'idle'); // flash hides itself
  h.session.dispose();
});

test('a tap shorter than the minimum hold is discarded', () => {
  const h = harness();
  hold(h, 100);
  assert.strictEqual(h.session.state, 'idle');
  assert.deepStrictEqual(h.recorder, ['start', 'stop:discard']);
  assert.deepStrictEqual(h.statuses, ['listening', 'idle']);
});

test('a second press is ignored while recording or processing', () => {
  const h = harness();
  assert.strictEqual(h.session.press(), true);
  assert.strictEqual(h.session.press(), false);
  h.clock.t += 1000;
  h.session.release();
  assert.strictEqual(h.session.press(), false);
  h.session.dispose();
});

// Regression: the mic failing while the key was still held used to leave the app
// permanently "busy" once the key was released.
test('mic error while the key is held does not lock the app', () => {
  const h = harness();
  assert.strictEqual(h.session.press(), true);
  h.session.micError('Permission denied');
  assert.strictEqual(h.session.state, 'idle');
  h.clock.t += 1000;
  h.session.release(); // user lets go later
  assert.strictEqual(h.session.state, 'idle');
  assert.ok(!h.recorder.includes('stop'), 'no transcription should be requested');
  assert.strictEqual(h.session.press(), true, 'next press works');
  assert.match(h.statuses.join('|'), /error:Mic: Permission denied/);
  assert.deepStrictEqual(h.errors, ['Mic: Permission denied']);
  h.session.dispose();
});

test('a stale mic error after the press is over is ignored', () => {
  const h = harness();
  h.session.micError('late');
  assert.deepStrictEqual(h.statuses, []);
});

test('recorder that never answers is timed out', async () => {
  const h = harness();
  hold(h);
  await sleep(80);
  assert.strictEqual(h.session.state, 'idle');
  assert.match(h.statuses.join('|'), /error:Recorder did not respond/);
  assert.strictEqual(h.session.press(), true, 'next press works');
  h.session.dispose();
});

test('a hung pipeline is aborted; its late result is ignored', async () => {
  /** @type {(v: boolean) => void} */
  let release = () => {};
  let seenSignal = new AbortController().signal; // replaced when the pipeline starts
  const h = harness({
    process: (audio, signal) => {
      seenSignal = signal;
      return new Promise((resolve) => (release = resolve));
    },
  });
  hold(h);
  h.session.audio(Buffer.from('wav'));
  await sleep(80);
  assert.strictEqual(seenSignal.aborted, true);
  assert.strictEqual(h.session.state, 'idle');
  assert.match(h.statuses.join('|'), /error:Transcription timed out/);
  release(true); // the hung work finally completes
  await tick();
  assert.ok(!h.statuses.includes('done:Inserted'), 'late completion must not report success');
  assert.strictEqual(h.session.press(), true);
  h.session.dispose();
});

test('a pipeline error is reported and returns to idle', async () => {
  const h = harness({
    process: async () => {
      throw new Error('engine exploded');
    },
  });
  hold(h);
  h.session.audio(Buffer.from('wav'));
  await tick();
  assert.strictEqual(h.session.state, 'idle');
  assert.deepStrictEqual(h.errors, ['engine exploded']);
  assert.match(h.statuses.join('|'), /error:engine exploded/);
  h.session.dispose();
});

test('nothing to insert (silence) goes straight back to idle without a "done" flash', async () => {
  const h = harness({ process: async () => false });
  hold(h);
  h.session.audio(Buffer.from('wav'));
  await tick();
  assert.deepStrictEqual(h.statuses, ['listening', 'processing', 'idle']);
});

test('recorder reporting "empty" returns to idle', () => {
  const h = harness();
  hold(h);
  h.session.empty();
  assert.strictEqual(h.session.state, 'idle');
  assert.strictEqual(h.statuses.at(-1), 'idle');
  h.session.dispose();
});

test('cancel while held discards the recording', () => {
  const h = harness();
  assert.strictEqual(h.session.press(), true);
  h.session.cancel();
  assert.strictEqual(h.session.state, 'idle');
  assert.deepStrictEqual(h.recorder, ['start', 'stop:discard']);
  h.clock.t += 1000;
  h.session.release(); // release after a cancel must not start processing
  assert.strictEqual(h.session.state, 'idle');
});

test('audio arriving when nothing is being processed is ignored', async () => {
  const h = harness();
  h.session.audio(Buffer.from('late'));
  await tick();
  assert.deepStrictEqual(h.processed, []);
});

// Regression: the "Inserted" flash timer from the previous dictation used to hide
// the pill while the next one was already recording.
test('a stale flash timer does not hide the pill of the next recording', async () => {
  const h = harness({ flashMs: 40 });
  hold(h);
  h.session.audio(Buffer.from('wav'));
  await tick();
  assert.strictEqual(h.statuses.at(-1), 'done:Inserted');
  assert.strictEqual(h.session.press(), true); // new dictation begins inside the flash window
  await sleep(80); // old flash timer would have fired by now
  assert.strictEqual(h.statuses.at(-1), 'listening');
  h.session.dispose();
});

test('a stale error flash does not hide the pill of the next recording', async () => {
  const h = harness({ errorFlashMs: 40 });
  h.session.press();
  h.session.micError('boom');
  assert.strictEqual(h.session.press(), true);
  await sleep(80);
  assert.strictEqual(h.statuses.at(-1), 'listening');
  h.session.dispose();
});
