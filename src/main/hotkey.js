const { EventEmitter } = require('events');

// Pure push-to-talk state machine, fed raw key events. Kept free of native
// deps so it can be unit tested.
//
// Emits: 'press'   – every key of the combo is held
//        'release' – the combo was let go after a clean 'press'
//        'cancel'  – another key was hit while held (a shortcut / AltGr char,
//                    not dictation); stays suppressed until the combo is released
class HotkeyMatcher extends EventEmitter {
  /** @param {number[]} [combo] key codes that make up the hotkey */
  constructor(combo = []) {
    super();
    /** @type {Set<number>} */
    this.combo = new Set();
    /** @type {Set<number>} keys currently held */
    this.down = new Set();
    this.active = false;
    this.suppressed = false;
    this.setCombo(combo);
  }

  /** @param {number[]} codes */
  setCombo(codes) {
    this.combo = new Set(codes);
    this.down = new Set();
    this.active = false;
    this.suppressed = false;
  }

  /** @param {number} code */
  keydown(code) {
    this.down.add(code);
    if (this.combo.size === 0) return;

    if (this.active) {
      if (!this.combo.has(code)) {
        this.active = false;
        this.suppressed = true;
        this.emit('cancel');
      }
      return;
    }
    if (this.suppressed) return;

    if ([...this.combo].every((c) => this.down.has(c))) {
      // Only fire if no stray keys are down (e.g. Ctrl+C then adding the hotkey)
      const stray = [...this.down].some((c) => !this.combo.has(c));
      if (stray) return;
      this.active = true;
      this.emit('press');
    }
  }

  /** @param {number} code */
  keyup(code) {
    this.down.delete(code);
    if (this.active && this.combo.has(code)) {
      this.active = false;
      this.emit('release');
    }
    if (this.suppressed && ![...this.combo].some((c) => this.down.has(c))) {
      this.suppressed = false;
    }
  }
}

// Wires the matcher to the OS-level key hook (uiohook-napi). Loaded lazily so
// tests and headless environments don't need the native module.
let listening = false;
async function startGlobalHook(matcher) {
  const { uIOhook } = require('uiohook-napi');
  if (!listening) {
    listening = true; // register handlers once, even if start() is retried
    uIOhook.on('keydown', (e) => matcher.keydown(e.keycode));
    uIOhook.on('keyup', (e) => matcher.keyup(e.keycode));
  }
  await uIOhook.start(); // rejects on macOS until Accessibility is granted
  return () => uIOhook.stop();
}

// Human-friendly presets shown in the settings UI. Values are uiohook key names.
const PRESETS = {
  'Right Cmd (Mac)': ['MetaRight'],
  'Right Ctrl': ['CtrlRight'],
  'Right Alt / Option': ['AltRight'],
  'Ctrl + Space': ['Ctrl', 'Space'],
  'Ctrl + Alt': ['Ctrl', 'Alt'],
};

function defaultCombo() {
  return process.platform === 'darwin' ? ['MetaRight'] : ['CtrlRight'];
}

function namesToCodes(names) {
  const { UiohookKey } = require('uiohook-napi');
  return names.map((n) => {
    const code = UiohookKey[n];
    if (code === undefined) throw new Error(`Unknown key name: ${n}`);
    return code;
  });
}

module.exports = { HotkeyMatcher, startGlobalHook, namesToCodes, defaultCombo, PRESETS };
