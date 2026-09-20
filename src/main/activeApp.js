const { execFile } = require('child_process');

// Name of the frontmost app, used to pick tone. Best-effort: resolves null on
// failure. macOS only for now (Windows/Linux in the roadmap).
function getActiveAppName() {
  if (process.platform !== 'darwin') return Promise.resolve(null);
  return new Promise((resolve) =>
    execFile(
      'osascript',
      ['-e', 'tell application "System Events" to get name of first application process whose frontmost is true'],
      { timeout: 1500 },
      (err, out) => resolve(err ? null : out.trim() || null),
    ),
  );
}

module.exports = { getActiveAppName };
