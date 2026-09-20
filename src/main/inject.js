const { clipboard } = require('electron');
const { execFile } = require('child_process');

// Text insertion strategy: put text on the clipboard, synthesise the OS paste
// shortcut in whatever window has focus, then restore the previous clipboard.
// This is what makes it work in every app (unlike per-key typing, it's instant
// and handles unicode). Native keystroke injection replaces the shell-outs in v1.

const run = (cmd, args) =>
  new Promise((resolve, reject) =>
    execFile(cmd, args, { timeout: 5000 }, (err, _out, stderr) =>
      err ? reject(new Error(stderr?.trim() || err.message)) : resolve(),
    ),
  );

function sendPasteShortcut() {
  switch (process.platform) {
    case 'darwin':
      return run('osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down']);
    case 'win32':
      return run('powershell.exe', [
        '-NoProfile',
        '-Command',
        'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait("^v")',
      ]);
    default:
      // X11. Wayland needs `wtype` / ydotool — see docs/ROADMAP.md.
      return run('xdotool', ['key', '--clearmodifiers', 'ctrl+v']);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function insertText(text) {
  const previous = clipboard.readText();
  clipboard.writeText(text);
  try {
    await sendPasteShortcut();
    await sleep(200); // let the target app read the clipboard before we restore it
  } finally {
    clipboard.writeText(previous);
  }
}

module.exports = { insertText };
