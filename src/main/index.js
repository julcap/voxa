const { app, BrowserWindow, Tray, Menu, ipcMain, clipboard, nativeImage, systemPreferences, session, screen } = require('electron');
const path = require('path');

const settingsStore = require('./settings');
const { HotkeyMatcher, startGlobalHook, namesToCodes, PRESETS } = require('./hotkey');
const { WhisperServer, findBinary, engineStatus, dictionaryPrompt } = require('./stt');
const { STT_MODELS, VAD_MODEL, modelPath } = require('./models');
const { isLoopbackUrl } = require('./net');
const { clean } = require('./cleanup');
const { insertText } = require('./inject');
const { getActiveAppName } = require('./activeApp');

const MIN_HOLD_MS = 300; // shorter than this = accidental tap, discard

let settings;
let tray, recorderWin, overlayWin, settingsWin;
let stopHook = null;
let whisper = null;
let lastTranscript = '';
let pressedAt = 0;
let pressApp = Promise.resolve(null);
let busy = false; // transcribing/inserting
let recording = false; // hotkey currently held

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

function flash(status, message, ms = 1800) {
  setStatus(status, message);
  setTimeout(() => !busy && setStatus('idle'), ms);
}

// ---------- dictation pipeline ----------

function onPress() {
  if (busy || recording) return;
  recording = true;
  pressedAt = Date.now();
  pressApp = getActiveAppName(); // resolve while the user speaks
  recorderWin.webContents.send('rec', { cmd: 'start' });
  setStatus('listening');
}

function onRelease() {
  if (!recording) return;
  recording = false;
  const held = Date.now() - pressedAt;
  const discard = held < MIN_HOLD_MS;
  recorderWin.webContents.send('rec', { cmd: 'stop', discard });
  if (discard) setStatus('idle');
  else {
    busy = true;
    setStatus('processing');
  }
}

function onCancel() {
  if (!recording) return;
  recording = false;
  recorderWin.webContents.send('rec', { cmd: 'stop', discard: true });
  setStatus('idle');
}

ipcMain.on('rec:audio', async (_e, arrayBuffer) => {
  const audio = Buffer.from(arrayBuffer);
  try {
    const raw = await whisper.transcribe(audio, {
      language: settings.language,
      prompt: dictionaryPrompt(settings.dictionary),
    });
    if (!raw) throw new Error('__silent__');
    const text = await clean(raw, settings, { appName: await pressApp });
    lastTranscript = text;
    await insertText(text);
    busy = false;
    flash('done', 'Inserted');
  } catch (err) {
    busy = false;
    if (err.message === '__silent__') return setStatus('idle');
    console.error('[pipeline]', err);
    flash('error', err.message.slice(0, 80), 4000);
  }
});

// Recorder found silence / too-short audio and sent nothing.
ipcMain.on('rec:empty', () => {
  busy = false;
  setStatus('idle');
});

ipcMain.on('rec:error', (_e, message) => {
  busy = false;
  flash('error', `Mic: ${message}`.slice(0, 80), 4000);
});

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

// ---------- speech engine ----------

function startEngine() {
  whisper?.stop();
  whisper = new WhisperServer({
    binary: findBinary(settings.stt.binary),
    model: modelPath(STT_MODELS[settings.stt.model].file),
    vad: modelPath(VAD_MODEL.file),
    threads: Math.max(2, Math.min(8, require('os').cpus().length - 2)),
  });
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
      { label: 'Copy last transcript', click: () => lastTranscript && clipboard.writeText(lastTranscript) },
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

  matcher.on('press', onPress);
  matcher.on('release', onRelease);
  matcher.on('cancel', onCancel);
  applyHotkey();
  startHookWhenReady();

  startEngine();
});

app.on('window-all-closed', (e) => e.preventDefault()); // tray app: stay alive
app.on('will-quit', () => {
  stopHook?.();
  whisper?.stop();
});
