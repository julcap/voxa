const test = require('node:test');
const assert = require('node:assert');
const { HotkeyMatcher } = require('../src/main/hotkey');

const events = (m) => {
  const log = [];
  for (const e of ['press', 'release', 'cancel']) m.on(e, () => log.push(e));
  return log;
};

test('single key: press then release', () => {
  const m = new HotkeyMatcher([10]);
  const log = events(m);
  m.keydown(10);
  m.keyup(10);
  assert.deepStrictEqual(log, ['press', 'release']);
});

test('combo needs all keys, releases when any is let go', () => {
  const m = new HotkeyMatcher([1, 2]);
  const log = events(m);
  m.keydown(1);
  assert.deepStrictEqual(log, []);
  m.keydown(2);
  m.keyup(1);
  assert.deepStrictEqual(log, ['press', 'release']);
});

test('another key while held cancels and suppresses until released', () => {
  const m = new HotkeyMatcher([10]);
  const log = events(m);
  m.keydown(10);
  m.keydown(99); // e.g. Cmd+C
  m.keyup(99);
  m.keyup(10);
  assert.deepStrictEqual(log, ['press', 'cancel']);
  m.keydown(10);
  m.keyup(10);
  assert.deepStrictEqual(log, ['press', 'cancel', 'press', 'release']);
});

test('does not fire if a stray key is already down', () => {
  const m = new HotkeyMatcher([10]);
  const log = events(m);
  m.keydown(99);
  m.keydown(10);
  assert.deepStrictEqual(log, []);
});
