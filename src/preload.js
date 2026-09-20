const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('voxa', {
  // recorder window
  onRecCommand: (cb) => ipcRenderer.on('rec', (_e, msg) => cb(msg)),
  sendAudio: (buf) => ipcRenderer.send('rec:audio', buf),
  sendRecEmpty: () => ipcRenderer.send('rec:empty'),
  sendRecError: (msg) => ipcRenderer.send('rec:error', msg),
  // overlay
  onStatus: (cb) => ipcRenderer.on('status', (_e, msg) => cb(msg)),
  // settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  downloadModel: (name) => ipcRenderer.invoke('models:download', name),
  cancelDownload: () => ipcRenderer.send('models:cancel'),
  onDownloadProgress: (cb) => ipcRenderer.on('models:progress', (_e, msg) => cb(msg)),
});
