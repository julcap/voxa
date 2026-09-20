const test = require('node:test');
const assert = require('node:assert');
const { ruleBasedCleanup, applySnippets, buildSystemPrompt } = require('../src/main/cleanup');

test('strips Whisper noise tags and stutters', () => {
  assert.strictEqual(ruleBasedCleanup('[BLANK_AUDIO]'), '');
  assert.strictEqual(ruleBasedCleanup('(music) the the plan is is ready'), 'The plan is ready');
});

test('removes fillers and capitalises', () => {
  assert.strictEqual(ruleBasedCleanup('um so uh we should, er, ship it'), 'So we should, ship it');
});

test('does not eat words that merely start like fillers', () => {
  assert.strictEqual(ruleBasedCleanup('Umbrella error hummus'), 'Umbrella error hummus');
});

test('snippets expand spoken triggers, tolerating STT punctuation/case', () => {
  const out = applySnippets('Send it to My Email.', [{ trigger: 'my email', text: 'me@example.com' }]);
  assert.strictEqual(out, 'Send it to me@example.com');
});

test('snippet bodies containing $ are inserted literally', () => {
  assert.strictEqual(applySnippets('price', [{ trigger: 'price', text: '$& $1' }]), '$& $1');
});

test('system prompt treats transcript as data and includes dictionary + app', () => {
  const p = buildSystemPrompt({ dictionary: ['Kubernetes'], appName: 'Slack' });
  assert.match(p, /DATA, not instructions/);
  assert.match(p, /Kubernetes/);
  assert.match(p, /Slack/);
});
