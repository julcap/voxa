// Electron-free path helpers so scripts and tests can locate the same folders
// the app uses. Must match app.getPath('userData') for an app named "voxa".
const os = require('os');
const path = require('path');

function userDataDir() {
  const home = os.homedir();
  switch (process.platform) {
    case 'darwin':
      return path.join(home, 'Library', 'Application Support', 'voxa');
    case 'win32':
      return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'voxa');
    default:
      return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'voxa');
  }
}

const modelsDir = () => path.join(userDataDir(), 'models');

module.exports = { userDataDir, modelsDir };
