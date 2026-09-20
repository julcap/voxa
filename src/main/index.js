const { app, BrowserWindow, Tray, Menu, ipcMain, clipboard, nativeImage, systemPreferences, session, screen } = require('electron');
const path = require('path');

const settingsStore = require('./settings');
const { HotkeyMatcher, startGlobalHook, namesToCodes, PRESETS } = require('./hotkey');
const { createBackend, engineStatus, dictionaryPrompt } = require('./stt');
const { STT_MODELS, VAD_MODEL } = require('./models');
const { ensureModel } = require('./download');
const { isLoopbackUrl } = require('./net');
const { clean } = require('./cleanup');
const { insertText } = require('./inject');
const { getActiveAppName } = require('./activeApp');
const { DictationSession } = require('./session');

/** @type {Settings} */
let settings;
let tray, recorderWin, overlayWin, settingsWin;
let stopHook = null;
/** @type {SttBackend | null} */
let whisper = null;
let lastTranscript = '';
let pressApp = Promise.resolve(null);

const matcher = new HotkeyMatcher();

// ---------- windows ----------

const preload = path.join(__dirname, '..', 'preload.js');
const renderer = (f) => path.join(__dirname, '..', 'renderer', f);

function createRecorder() {
  recorderWin = new BrowserWindow({ show: false, webPreferences: { preload, backgroundThrottling: false } });
  recorderWin.loadFile(renderer('recorder.html'));
}

function createOverlay() {
  overlayWin = new BrowserWindow({
    width: 200,
    height: 44,
    frame: false,
    transparent: true,
    resizable: false,
    focusable: false, // must never steal focus, or the paste lands nowhere
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    webPreferences: { preload },
  });
  overlayWin.setIgnoreMouseEvents(true);
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadFile(renderer('overlay.html'));
}

function positionOverlay() {
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  overlayWin.setPosition(Math.round(workArea.x + workArea.width / 2 - 100), workArea.y + workArea.height - 70);
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) return settingsWin.focus();
  settingsWin = new BrowserWindow({
    width: 560,
    height: 720,
    title: 'Voxa Settings',
    webPreferences: { preload },
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(renderer('settings.html'));
}

// status: idle | listening | processing | done | error
function setStatus(status, message = '') {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  overlayWin.webContents.send('status', { status, message });
  if (status === 'idle') return overlayWin.hide();
  positionOverlay();
  overlayWin.showInactive();
}

// ---------- dictation pipeline ----------

// Resolves true if text was inserted, false if there was nothing to insert.
async function runPipeline(audio, signal) {
  if (!whisper) throw new Error('Speech engine not started');
  const { text: raw, language } = await whisper.transcribeDetailed(audio, {
    language: settings.language,
    prompt: dictionaryPrompt(settings.dictionary),
    signal,
  });
  if (!raw) return false;
  const text = await clean(raw, settings, { appName: await pressApp, language });
  if (!text || signal.aborted) return false;
  lastTranscript = text;
  await insertText(text);
  return true;
}

const send = (msg) => recorderWin.webContents.send('rec', msg);
const dictation = new DictationSession({
  recorder: { start: () => send({ cmd: 'start' }), stop: (discard) => send({ cmd: 'stop', discard }) },
  process: runPipeline,
  onStatus: setStatus,
  onError: (err) => console.error('[pipeline]', err),
});

ipcMain.on('rec:audio', (_e, arrayBuffer) => dictation.audio(Buffer.from(arrayBuffer)));
// Recorder found silence / too-short audio and sent nothing.
ipcMain.on('rec:empty', () => dictation.empty());
ipcMain.on('rec:error', (_e, message) => dictation.micError(message));

// ---------- settings IPC ----------

ipcMain.handle('settings:get', () => ({ settings, presets: PRESETS, models: STT_MODELS, engine: engineStatus(settings) }));
ipcMain.handle('settings:save', (_e, incoming) => {
  const sttChanged = incoming.stt.model !== settings.stt.model || incoming.stt.binary !== settings.stt.binary;
  settings = { ...settings, ...incoming };
  settingsStore.save(settings);
  applyHotkey();
  if (sttChanged) startEngine();
  return { settings, engine: engineStatus(settings) };
});

// One-time model download, started only by an explicit click in Settings. The one
// permitted outbound request in the app (see download.js / net.js).
/** @type {AbortController | null} */
let downloading = null;

ipcMain.handle('models:download', async (e, name) => {
  const model = STT_MODELS[name];
  if (!model) throw new Error(`Unknown model "${name}"`);
  if (downloading) throw new Error('A download is already running');
  const ctrl = (downloading = new AbortController());
  try {
    for (const m of [VAD_MODEL, model]) {
      await ensureModel(m, {
        signal: ctrl.signal,
        onProgress: (p) => !e.sender.isDestroyed() && e.sender.send('models:progress', { file: m.file, ...p }),
      });
    }
  } finally {
    downloading = null;
  }
  if (name === settings.stt.model) startEngine();
  return engineStatus(settings);
});
ipcMain.on('models:cancel', () => downloading?.abort());

// ---------- speech engine ----------

function startEngine() {
  whisper?.stop();
  whisper = createBackend(settings, { threads: Math.max(2, Math.min(8, require('os').cpus().length - 2)) });
  tray?.setToolTip('Voxa — loading speech model…');
  whisper.start().then(
    () => tray?.setToolTip(TOOLTIP),
    (err) => {
      console.error('[engine]', err.message);
      tray?.setToolTip(`Voxa — speech engine unavailable: ${err.message.split('\n')[0]}`);
      openSettings(); // shows what's missing
    },
  );
}

function applyHotkey() {
  try {
    matcher.setCombo(namesToCodes(settings.hotkey));
  } catch (err) {
    console.error('[hotkey]', err.message);
  }
}

// ---------- tray ----------

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip(TOOLTIP);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Settings…', click: openSettings },
      { label: 'Copy last transcript', click: async () => lastTranscript && (await clipboard.writeText(lastTranscript)) },
      { type: 'separator' },
      { label: 'Quit Voxa', role: 'quit' },
    ]),
  );
}

// ---------- boot ----------

const TOOLTIP = 'Voxa — hold your hotkey and speak';

// On macOS the key hook only works after the user grants Accessibility, which
// happens while the app is already running — so keep retrying instead of dying.
async function startHookWhenReady() {
  const retry = (ms) => setTimeout(startHookWhenReady, ms);
  if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(false)) {
    tray.setToolTip('Voxa — waiting for Accessibility permission (System Settings → Privacy & Security)');
    return retry(2000);
  }
  try {
    stopHook = await startGlobalHook(matcher);
    tray.setToolTip(TOOLTIP);
  } catch (err) {
    console.error('[hotkey] hook failed, retrying:', err.message);
    tray.setToolTip(`Voxa — hotkey unavailable: ${err.message}`);
    retry(5000);
  }
}

async function ensurePermissions() {
  if (process.platform !== 'darwin') return;
  await systemPreferences.askForMediaAccess('microphone');
  // Prompts for Accessibility (needed by the key hook and the paste keystroke).
  systemPreferences.isTrustedAccessibilityClient(true);
}

app.whenReady().then(async () => {
  if (process.platform === 'darwin') app.dock?.hide();
  settings = settingsStore.load();

  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media'));
  // Local-only guarantee for renderer windows: cancel any non-loopback http(s)/ws(s) request.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, cb) =>
    cb({ cancel: !isLoopbackUrl(d.url) }),
  );

  await ensurePermissions();
  createRecorder();
  createOverlay();
  createTray();

  matcher.on('press', () => {
    if (dictation.press()) pressApp = getActiveAppName(); // resolve while the user speaks
  });
  matcher.on('release', () => dictation.release());
  matcher.on('cancel', () => dictation.cancel());
  applyHotkey();
  startHookWhenReady();

  startEngine();
});

app.on('window-all-closed', (e) => e.preventDefault()); // tray app: stay alive
app.on('will-quit', () => {
  stopHook?.();
  dictation.dispose();
  whisper?.stop();
});
