// Every id used here exists in settings.html, and the elements are inputs/selects/buttons.
/** @param {string} id @returns {any} */
const $ = (id) => document.getElementById(id);
/** @type {Record<string, SttModel>} */
let models = {};
/** @type {EngineStatus} */
let engine = { binary: null, models: {}, vad: false };

const lines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);

function parseSnippets(s) {
  return lines(s)
    .map((l) => {
      const i = l.indexOf('=>');
      return i < 0 ? null : { trigger: l.slice(0, i).trim(), text: l.slice(i + 2).trim() };
    })
    .filter((x) => x && x.trigger && x.text);
}

/** @param {HTMLElement} el @param {boolean} ok @param {string} text */
function badge(el, ok, text) {
  el.textContent = text;
  el.className = `badge ${ok ? 'ok' : 'bad'}`;
}

let downloadingNow = false;

function renderEngine() {
  badge($('binStatus'), !!engine.binary, engine.binary ? 'found' : 'not found');
  $('binHelp').innerHTML = engine.binary
    ? `<code>${engine.binary}</code>`
    : 'Packaged releases bundle the engine. From source: <code>npm run build:engine</code>, or <code>brew install whisper-cpp</code> on macOS.';
  const name = $('model').value;
  const have = engine.models[name] && engine.vad;
  $('modelHelp').innerHTML = have
    ? `${models[name].note} — <span class="badge ok">downloaded</span>`
    : `${models[name].note} — <span class="badge bad">not downloaded</span>`;
  $('dlRow').hidden = have && !downloadingNow;
  $('download').hidden = downloadingNow;
  $('cancelDownload').hidden = !downloadingNow;
  $('model').disabled = downloadingNow;
}

/** @param {number} bytes */
const mb = (bytes) => `${(bytes / 1048576).toFixed(0)} MB`;

window.voxa.onDownloadProgress(({ file, received, total }) => {
  $('dlBar').hidden = false;
  $('dlBar').max = total || 1;
  $('dlBar').value = total ? received : 0;
  $('dlText').textContent = `Downloading ${file}: ${mb(received)}${total ? ` of ${mb(total)}` : ''}`;
});

$('download').addEventListener('click', async () => {
  downloadingNow = true;
  $('dlText').textContent = 'Starting download…';
  renderEngine();
  try {
    engine = await window.voxa.downloadModel($('model').value);
    $('dlText').textContent = '';
  } catch (err) {
    $('dlText').textContent = /abort/i.test(err.message) ? 'Download cancelled.' : `Download failed: ${err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`;
  } finally {
    downloadingNow = false;
    $('dlBar').hidden = true;
    renderEngine();
  }
});
$('cancelDownload').addEventListener('click', () => window.voxa.cancelDownload());

function syncCleanupUi() {
  $('llmBox').hidden = $('cleanupMode').value !== 'local-llm';
}

async function load() {
  const res = await window.voxa.getSettings();
  const s = res.settings;
  models = res.models;
  engine = res.engine;

  $('model').innerHTML = Object.entries(models)
    .map(([k, m]) => `<option value="${k}">${k} — ${m.note}</option>`)
    .join('');
  $('model').value = s.stt.model;

  $('hotkey').innerHTML = Object.entries(res.presets)
    .map(([label, keys]) => `<option value='${JSON.stringify(keys)}'>${label}</option>`)
    .join('');
  const current = JSON.stringify(s.hotkey);
  if (![...$('hotkey').options].some((o) => o.value === current)) {
    $('hotkey').add(new Option(`Custom (${s.hotkey.join(' + ')})`, current));
  }
  $('hotkey').value = current;

  $('language').value = s.language;
  $('cleanupMode').value = s.cleanup.mode;
  $('llmUrl').value = s.cleanup.baseUrl;
  $('llmModel').value = s.cleanup.model;
  $('dictionary').value = s.dictionary.join('\n');
  $('snippets').value = s.snippets.map((x) => `${x.trigger} => ${x.text}`).join('\n');
  syncCleanupUi();
  renderEngine();
}

$('model').addEventListener('change', renderEngine);
$('cleanupMode').addEventListener('change', syncCleanupUi);

$('save').addEventListener('click', async () => {
  const res = await window.voxa.saveSettings({
    hotkey: JSON.parse($('hotkey').value),
    language: $('language').value,
    stt: { model: $('model').value, binary: '' },
    cleanup: { mode: $('cleanupMode').value, baseUrl: $('llmUrl').value.trim(), model: $('llmModel').value.trim() },
    dictionary: lines($('dictionary').value),
    snippets: parseSnippets($('snippets').value),
  });
  engine = res.engine;
  renderEngine();
  $('saved').style.opacity = '1';
  setTimeout(() => ($('saved').style.opacity = '0'), 1500);
});

load();
