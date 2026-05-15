const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const { spawn, spawnSync } = require('child_process');

const APP_VERSION = app.getVersion();
const SUPPORTED_EXTENSIONS = ['pdf', 'docx', 'doc', 'pptx', 'ppt', 'xlsx', 'xls'];
const AUTO_UPDATE_REPO = { owner: 'raamtambe', repo: 'Literoids' };

let mainWindow = null;
let autoUpdater = null;

if (app.isPackaged) {
  try {
    autoUpdater = require('electron-updater').autoUpdater;
  } catch (error) {
    console.log('electron-updater not available:', error.message);
  }
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function sanitizeOutputSegment(value, fallback) {
  const cleaned = String(value || fallback || '')
    .replace(/[<>:"/\|?*\x00-\x1F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback || 'Document';
}

function buildDefaultOutputName(originalPath, modifiedPath) {
  const originalBase = sanitizeOutputSegment(path.parse(originalPath || '').name, 'Doc 1');
  const modifiedBase = sanitizeOutputSegment(path.parse(modifiedPath || '').name, 'Doc 2');
  return `RL - ${originalBase} v. ${modifiedBase}.xlsx`;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 980,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#f5efe4',
    title: 'Literoids',
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.webContents.once('did-finish-load', () => {
    setupAutoUpdater();
  });
}

function setupAutoUpdater() {
  if (!autoUpdater) return;

  autoUpdater.autoDownload = false;
  autoUpdater.setFeedURL({
    provider: 'github',
    owner: AUTO_UPDATE_REPO.owner,
    repo: AUTO_UPDATE_REPO.repo
  });

  autoUpdater.removeAllListeners();

  autoUpdater.on('update-available', (info) => {
    sendToRenderer('update-available', info);
  });

  autoUpdater.on('download-progress', (progress) => {
    sendToRenderer('update-progress', {
      percent: Math.round(progress.percent),
      bytesPerSecond: progress.bytesPerSecond,
      transferred: progress.transferred,
      total: progress.total
    });
  });

  autoUpdater.on('update-downloaded', () => {
    sendToRenderer('update-downloaded');
  });

  autoUpdater.on('update-not-available', (info) => {
    sendToRenderer('update-not-available', info || { version: APP_VERSION });
  });

  autoUpdater.on('error', (error) => {
    sendToRenderer('update-error', { message: error.message || String(error) });
  });

  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((error) => {
      console.error('Initial update check failed:', error);
      sendToRenderer('update-error', { message: error.message || String(error) });
    });
  }, 1400);
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

function ensureInputFilesExist(config = {}) {
  const missing = [];
  const checkFile = (filePath, label) => {
    if (!filePath || !fs.existsSync(filePath)) {
      missing.push(`${label}: ${filePath || '(empty path)'}`);
    }
  };

  if (config.batch && Array.isArray(config.pairs)) {
    config.pairs.forEach((pair, index) => {
      checkFile(pair && pair.original, `Pair ${index + 1} original`);
      checkFile(pair && pair.modified, `Pair ${index + 1} modified`);
    });
  } else {
    checkFile(config.original, 'Original document');
    checkFile(config.modified, 'Modified document');
  }

  if (missing.length) {
    throw new Error(`Some selected files do not exist on disk.\n${missing.join('\n')}`);
  }
}

function getProcessorBinaryPath() {
  const extension = process.platform === 'win32' ? '.exe' : '';
  const packagedPath = path.join(process.resourcesPath, 'processor', `literoids_processor${extension}`);
  if (app.isPackaged && fs.existsSync(packagedPath)) {
    return packagedPath;
  }

  const devBinary = path.join(__dirname, 'python', 'dist', `literoids_processor${extension}`);
  if (fs.existsSync(devBinary)) {
    return devBinary;
  }

  return null;
}

function getPythonCommand() {
  const candidates = process.platform === 'win32'
    ? [
        { command: 'python', prefixArgs: [] },
        { command: 'py', prefixArgs: ['-3'] },
        { command: 'py', prefixArgs: [] },
        { command: 'python3', prefixArgs: [] }
      ]
    : [
        { command: 'python3', prefixArgs: [] },
        { command: 'python', prefixArgs: [] }
      ];

  for (const candidate of candidates) {
    const probe = spawnSync(candidate.command, [...candidate.prefixArgs, '--version'], { stdio: 'ignore' });
    if (probe.status === 0) {
      return candidate;
    }
  }

  return null;
}

function spawnProcessor(configPath) {
  const binaryPath = getProcessorBinaryPath();
  if (binaryPath) {
    if (process.platform === 'darwin') {
      try { fs.chmodSync(binaryPath, '755'); } catch (_) {}
    }
    return spawn(binaryPath, [configPath]);
  }

  const scriptPath = path.join(__dirname, 'python', 'literoids_compare.py');
  if (!fs.existsSync(scriptPath)) {
    throw new Error('Literoids processor not found.');
  }

  const python = getPythonCommand();
  if (!python) {
    throw new Error(
      process.platform === 'win32'
        ? 'Python 3 is required to run Literoids from source on Windows. Install Python and ensure `python` or `py` is available in PATH.'
        : 'Python 3 is required to run Literoids from source. Install Python and ensure `python3` is available in PATH.'
    );
  }

  return spawn(python.command, [...python.prefixArgs, scriptPath, configPath]);
}

async function runLiteroidsCompare(config = {}) {
  ensureInputFilesExist(config);

  const normalizedConfig = { ...config };
  if (!normalizedConfig.batch && !normalizedConfig.output && normalizedConfig.output_folder) {
    normalizedConfig.output = path.join(
      normalizedConfig.output_folder,
      buildDefaultOutputName(normalizedConfig.original, normalizedConfig.modified)
    );
  }

  const configPath = path.join(app.getPath('temp'), `literoids-config-${Date.now()}.json`);
  fs.writeFileSync(configPath, JSON.stringify(normalizedConfig));

  return new Promise((resolve, reject) => {
    let proc;
    let result = null;

    try {
      proc = spawnProcessor(configPath);
    } catch (error) {
      try { fs.unlinkSync(configPath); } catch (_) {}
      reject(error);
      return;
    }

    proc.stdout.on('data', (data) => {
      const lines = data.toString().split('\n').filter(Boolean);
      for (const line of lines) {
        try {
          const msg = JSON.parse(line);
          if (msg.type === 'progress') {
            sendToRenderer('comparison-progress', msg);
          } else if (msg.type === 'result') {
            result = { ...msg, engine: 'literoids' };
          } else if (msg.type === 'error') {
            reject(new Error(msg.message));
          }
        } catch (_) {}
      }
    });

    proc.stderr.on('data', (data) => {
      console.error('literoids stderr:', data.toString());
    });

    proc.on('close', (code) => {
      try { fs.unlinkSync(configPath); } catch (_) {}
      if (code === 0 && result) {
        resolve(result);
      } else if (!result) {
        reject(new Error(`Literoids comparison failed with code ${code}`));
      }
    });

    proc.on('error', (error) => {
      try { fs.unlinkSync(configPath); } catch (_) {}
      reject(error);
    });
  });
}

ipcMain.handle('get-app-meta', async () => ({
  version: APP_VERSION,
  packaged: app.isPackaged
}));

ipcMain.handle('check-for-updates', async () => {
  if (!autoUpdater) {
    return { success: false, error: 'Automatic updates are only available in installed builds.' };
  }

  try {
    await autoUpdater.checkForUpdates();
    return { success: true, checking: true };
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  }
});

ipcMain.handle('download-update', async () => {
  if (!autoUpdater) {
    return { success: false, error: 'Automatic updates are only available in installed builds.' };
  }

  await autoUpdater.downloadUpdate();
  return { success: true };
});

ipcMain.handle('install-update', async () => {
  if (!autoUpdater) {
    return { success: false, error: 'Automatic updates are only available in installed builds.' };
  }

  autoUpdater.quitAndInstall();
  return { success: true };
});

ipcMain.handle('select-files', async () => {
  const { filePaths } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Supported Documents', extensions: SUPPORTED_EXTENSIONS }]
  });
  return filePaths || [];
});

ipcMain.handle('select-folder', async () => {
  const { filePaths } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  return filePaths[0] || null;
});

ipcMain.handle('open-folder', async (_event, folderPath) => {
  if (!folderPath) return null;
  return shell.openPath(folderPath);
});

ipcMain.handle('save-file', async (_event, sourcePath, suggestedName) => {
  if (!sourcePath || !fs.existsSync(sourcePath)) return null;

  const ext = path.extname(sourcePath).replace('.', '').toLowerCase();
  const defaultName = path.extname(suggestedName || '')
    ? suggestedName
    : `${suggestedName || path.basename(sourcePath, path.extname(sourcePath))}${path.extname(sourcePath)}`;

  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName,
    filters: ext ? [{ name: `${ext.toUpperCase()} File`, extensions: [ext] }] : undefined
  });

  if (!filePath) return null;
  fs.copyFileSync(sourcePath, filePath);
  return filePath;
});

ipcMain.handle('create-zip-files', async (_event, filePaths) => {
  const zipPath = path.join(app.getPath('temp'), `Literoids-Output-${Date.now()}.zip`);

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve(zipPath));
    archive.on('error', reject);
    archive.pipe(output);

    for (const filePath of filePaths || []) {
      if (filePath && fs.existsSync(filePath)) {
        archive.file(filePath, { name: path.basename(filePath) });
      }
    }

    archive.finalize();
  });
});

ipcMain.handle('save-zip', async (_event, zipPath, suggestedName) => {
  if (!zipPath || !fs.existsSync(zipPath)) return null;

  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: suggestedName || 'Literoids-Output.zip',
    filters: [{ name: 'ZIP Archive', extensions: ['zip'] }]
  });

  if (!filePath) return null;
  fs.copyFileSync(zipPath, filePath);
  return filePath;
});

ipcMain.handle('compare-documents', async (_event, config) => {
  return runLiteroidsCompare(config);
});
