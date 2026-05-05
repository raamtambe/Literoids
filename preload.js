const { contextBridge, ipcRenderer } = require('electron');

const invokeChannels = new Set([
  'check-for-updates',
  'compare-documents',
  'create-zip-files',
  'download-update',
  'get-app-meta',
  'install-update',
  'open-folder',
  'save-file',
  'save-zip',
  'select-files',
  'select-folder'
]);

const receiveChannels = new Set([
  'comparison-progress',
  'update-available',
  'update-downloaded',
  'update-error',
  'update-not-available',
  'update-progress'
]);

contextBridge.exposeInMainWorld('literoids', {
  invoke(channel, ...args) {
    if (!invokeChannels.has(channel)) {
      return Promise.reject(new Error(`Blocked IPC invoke for channel '${channel}'.`));
    }
    return ipcRenderer.invoke(channel, ...args);
  },
  on(channel, listener) {
    if (!receiveChannels.has(channel)) {
      throw new Error(`Blocked IPC listener for channel '${channel}'.`);
    }
    const wrapped = (_event, ...args) => listener(undefined, ...args);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  }
});
