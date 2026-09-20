// The dictation state machine: press → record → process → insert, kept free of
// Electron so its failure modes can be unit tested.
//
//   idle ──press──► recording ──release──► processing ──► idle
//                        └── cancel / short tap / mic error ──► idle
//
// Every path returns to idle. `processing` is guarded by watchdogs, so a
// recorder or engine that never answers cannot leave the app stuck.

/**
 * @typedef {object} SessionOptions
 * @property {{ start(): void, stop(discard: boolean): void }} recorder
 * @property {(audio: Buffer, signal: AbortSignal) => Promise<boolean>} process
 *   resolves true if text was inserted, false if there was nothing to insert
 * @property {(status: Status, message?: string) => void} onStatus
 * @property {(err: Error) => void} [onError]
 * @property {() => number} [now]
 * @property {number} [minHoldMs] shorter than this = accidental tap, discard
 * @property {number} [recorderTimeoutMs] release → the recorder must answer (audio / empty / error)
 * @property {number} [pipelineTimeoutMs] audio → inserted; generous because the first call may load the model
 * @property {number} [flashMs] how long "Inserted" stays visible
 * @property {number} [errorFlashMs] how long an error stays visible
 */

class DictationSession {
  /** @type {'idle' | 'recording' | 'processing'} */
  #state = 'idle';
  #pressedAt = 0;
  /** @type {AbortController | null} aborts the in-flight pipeline on timeout */
  #controller = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #watchdog;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  #flashTimer;

  /** @param {SessionOptions} options */
  constructor({
    recorder,
    process,
    onStatus,
    onError = () => {},
    now = Date.now,
    minHoldMs = 300,
    recorderTimeoutMs = 15_000,
    pipelineTimeoutMs = 120_000,
    flashMs = 1800,
    errorFlashMs = 4000,
  }) {
    this.recorder = recorder;
    this.process = process;
    this.onStatus = onStatus;
    this.onError = onError;
    this.now = now;
    this.minHoldMs = minHoldMs;
    this.recorderTimeoutMs = recorderTimeoutMs;
    this.pipelineTimeoutMs = pipelineTimeoutMs;
    this.flashMs = flashMs;
    this.errorFlashMs = errorFlashMs;
  }

  get state() {
    return this.#state;
  }

  // Returns true if a recording started, false if the press was ignored.
  press() {
    if (this.#state !== 'idle') return false;
    clearTimeout(this.#flashTimer); // a pending "Inserted" flash must not hide this recording's pill
    this.#state = 'recording';
    this.#pressedAt = this.now();
    this.recorder.start();
    this.onStatus('listening');
    return true;
  }

  release() {
    if (this.#state !== 'recording') return; // e.g. the mic already failed while the key was held
    if (this.now() - this.#pressedAt < this.minHoldMs) {
      this.#state = 'idle';
      this.recorder.stop(true);
      this.onStatus('idle');
      return;
    }
    this.#state = 'processing';
    this.#controller = new AbortController();
    this.recorder.stop(false);
    this.onStatus('processing');
    this.#arm(this.recorderTimeoutMs, 'Recorder did not respond');
  }

  // Another key was hit while held: not dictation.
  cancel() {
    if (this.#state !== 'recording') return;
    this.#state = 'idle';
    this.recorder.stop(true);
    this.onStatus('idle');
  }

  // The recorder had nothing worth transcribing (silence / too short).
  empty() {
    if (this.#state !== 'processing') return;
    this.#settle();
    this.onStatus('idle');
  }

  /** @param {string} message */
  micError(message) {
    if (this.#state === 'idle') return; // stale error from a press that is already over
    this.#controller?.abort();
    this.#fail(new Error(`Mic: ${message}`));
  }

  /** @param {Buffer} buffer */
  audio(buffer) {
    const controller = this.#controller;
    if (this.#state !== 'processing' || !controller) return; // late audio after a timeout or cancel
    const { signal } = controller;
    this.#arm(this.pipelineTimeoutMs, 'Transcription timed out');
    Promise.resolve()
      .then(() => this.process(buffer, signal))
      .then(
        (inserted) => {
          if (signal.aborted) return;
          this.#settle();
          if (!inserted) return this.onStatus('idle');
          this.onStatus('done', 'Inserted');
          this.#scheduleHide(this.flashMs);
        },
        (err) => {
          if (signal.aborted) return; // already reported by the watchdog
          this.#fail(err);
        },
      );
  }

  dispose() {
    this.#settle();
    clearTimeout(this.#flashTimer);
  }

  // ---------- internals ----------

  /** @param {number} ms @param {string} message */
  #arm(ms, message) {
    clearTimeout(this.#watchdog);
    this.#watchdog = setTimeout(() => {
      if (this.#state !== 'processing') return;
      this.#controller?.abort();
      this.#fail(new Error(message));
    }, ms);
  }

  // Leave `processing` without reporting anything.
  #settle() {
    clearTimeout(this.#watchdog);
    this.#watchdog = undefined;
    this.#controller = null;
    this.#state = 'idle';
  }

  /** @param {Error} err */
  #fail(err) {
    this.#settle();
    this.onError(err);
    this.onStatus('error', err.message.slice(0, 80));
    this.#scheduleHide(this.errorFlashMs);
  }

  /** @param {number} ms */
  #scheduleHide(ms) {
    clearTimeout(this.#flashTimer);
    const timer = (this.#flashTimer = setTimeout(() => {
      if (this.#state === 'idle' && this.#flashTimer === timer) this.onStatus('idle');
    }, ms));
  }
}

module.exports = { DictationSession };
