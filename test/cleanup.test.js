const test = require('node:test');
const assert = require('node:assert');
const { ruleBasedCleanup, normalizeLanguage, clean, applySnippets, buildSystemPrompt } = require('../src/main/cleanup');

test('strips Whisper noise tags and stutters', () => {
  assert.strictEqual(ruleBasedCleanup('[BLANK_AUDIO]', 'en'), '');
  assert.strictEqual(ruleBasedCleanup('(music) the the plan is is ready', 'en'), 'The plan is ready');
});

test('removes fillers and capitalises', () => {
  assert.strictEqual(ruleBasedCleanup('um so uh we should, er, ship it', 'en'), 'So we should, ship it');
});

test('does not eat words that merely start like fillers', () => {
  assert.strictEqual(ruleBasedCleanup('Umbrella error hummus', 'en'), 'Umbrella error hummus');
});

test('English filler words that are real words in other languages are kept there', () => {
  assert.strictEqual(ruleBasedCleanup('Er ist müde und will schlafen.', 'de'), 'Er ist müde und will schlafen.');
  assert.strictEqual(ruleBasedCleanup('Eu tenho um carro novo.', 'pt'), 'Eu tenho um carro novo.');
  assert.strictEqual(ruleBasedCleanup('Ik zie er drie.', 'nl'), 'Ik zie er drie.');
});

test('each language removes its own fillers, including non-ASCII ones', () => {
  assert.strictEqual(ruleBasedCleanup('Ähm, ich glaube, äh, es geht.', 'de'), 'Ich glaube, es geht.');
  assert.strictEqual(ruleBasedCleanup('Euh, je je veux partir.', 'fr'), 'Je veux partir.');
  assert.strictEqual(ruleBasedCleanup('Hum, eu tenho um carro.', 'pt'), 'Eu tenho um carro.');
  assert.strictEqual(ruleBasedCleanup('Ehm, questo è bello.', 'it'), 'Questo è bello.');
});

test('stutter collapsing spares words that legitimately double', () => {
  assert.strictEqual(ruleBasedCleanup('I said that that was fine', 'en'), 'I said that that was fine');
  assert.strictEqual(ruleBasedCleanup('no no no do not do that', 'en'), 'No no no do not do that');
  assert.strictEqual(ruleBasedCleanup('Il a dit non non non.', 'fr'), 'Il a dit non non non.');
  assert.strictEqual(ruleBasedCleanup('the the the plan', 'en'), 'The plan');
});

test('without a known language, only language-neutral cleanup runs', () => {
  assert.strictEqual(ruleBasedCleanup('um the the plan', null), 'Um the the plan');
  assert.strictEqual(ruleBasedCleanup('um the the plan', 'auto'), 'Um the the plan');
  assert.strictEqual(ruleBasedCleanup('um hola', 'ja'), 'Um hola');
  assert.strictEqual(ruleBasedCleanup('[BLANK_AUDIO]  hello ,world', null), 'Hello,world');
});

test('normalizeLanguage accepts codes, Whisper names, locales and auto', () => {
  assert.strictEqual(normalizeLanguage('spanish'), 'es');
  assert.strictEqual(normalizeLanguage('German'), 'de');
  assert.strictEqual(normalizeLanguage('pt-BR'), 'pt');
  assert.strictEqual(normalizeLanguage('en'), 'en');
  assert.strictEqual(normalizeLanguage('auto'), null);
  assert.strictEqual(normalizeLanguage(undefined), null);
});

test('clean() prefers the detected language over the "auto" setting', async () => {
  const settings = { language: 'auto', cleanup: { mode: 'rules' }, dictionary: [], snippets: [] };
  assert.strictEqual(await clean('Er ist müde', settings, { language: 'german' }), 'Er ist müde');
  assert.strictEqual(await clean('um it works', settings, { language: 'english' }), 'It works');
  assert.strictEqual(await clean('um it works', { ...settings, language: 'en' }), 'It works'); // no detection: use setting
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
