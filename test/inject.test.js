const test = require('node:test');
const assert = require('node:assert');
// Module._load is internal API, used here to stub `electron`.
const Module = /** @type {any} */ (require('node:module'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Loads inject.js with `electron` and `child_process` replaced by fakes that
// record what happened, in order. Electron's clipboard is promise-based (v44+),
// so the fake clipboard is slow and async to expose any un-awaited call.
/** @param {string[]} events @param {{ previous?: string, pasteError?: Error | null }} [opts] */
function loadInject(events, { previous = 'previous text', pasteError = null } = {}) {
  const realLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'electron') {
      return {
        clipboard: {
          async readText() {
            events.push('read');
            await sleep(5);
            return previous;
          },
          async writeText(text) {
            await sleep(5);
            events.push(`write:${text}`);
          },
        },
      };
    }
    if (request === 'child_process') {
      return {
        execFile: (_cmd, _args, _opts, cb) => {
          events.push('paste');
          setImmediate(() => cb(pasteError, '', ''));
        },
      };
    }
    return realLoad.call(this, request, ...rest);
  };
  try {
    delete require.cache[require.resolve('../src/main/inject')];
    return require('../src/main/inject');
  } finally {
    Module._load = realLoad;
  }
}

// Regression: readText()/writeText() are async in Electron 44. The old code used
// them synchronously: it "restored" a Promise, and could paste before the text was
// on the clipboard.
test('text is on the clipboard before the paste, and the old clipboard is restored after', async () => {
  const events = [];
  const { insertText } = loadInject(events);
  await insertText('hello');
  assert.deepStrictEqual(events, ['read', 'write:hello', 'paste', 'write:previous text']);
});

test('the old clipboard is restored even when the paste keystroke fails', async () => {
  const events = [];
  const { insertText } = loadInject(events, { pasteError: new Error('not allowed to send keystrokes') });
  await assert.rejects(() => insertText('hello'), /not allowed to send keystrokes/);
  assert.deepStrictEqual(events, ['read', 'write:hello', 'paste', 'write:previous text']);
});
