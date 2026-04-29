const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const archiver = require('archiver');
const { spawn } = require('child_process');

const APP_VERSION = require('./package.json').version;
const SUPPORTED_EXTENSIONS = ['pdf', 'docx', 'doc', 'pptx', 'ppt', 'xlsx', 'xls'];
let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 980,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#f4efe6',
    title: 'Literoids',
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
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

function spawnProcessor(configPath) {
  const binaryPath = getProcessorBinaryPath();
  if (binaryPath) {
    if (process.platform === 'darwin') {
      try { fs.chmodSync(binaryPath, '755'); } catch (_) {}
    }
    return spawn(binaryPath, [configPath]);
  }

  const scriptPath = path.join(__dirname, 'python', 'document_redline.py');
  if (!fs.existsSync(scriptPath)) {
    throw new Error('Literoids processor not found.');
  }

  const pythonCommand = process.platform === 'win32' ? 'python' : 'python3';
  return spawn(pythonCommand, [scriptPath, configPath]);
}

async function runLiteroids(config = {}) {
  ensureInputFilesExist(config);

  const normalizedConfig = { ...config };
  if (!normalizedConfig.batch && !normalizedConfig.output && normalizedConfig.output_folder) {
    const originalBase = path.parse(normalizedConfig.original || '').name || 'Original';
    const modifiedBase = path.parse(normalizedConfig.modified || '').name || 'Modified';
    normalizedConfig.output = path.join(
      normalizedConfig.output_folder,
      `Literoids_${originalBase}_vs_${modifiedBase}.xlsx`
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
            mainWindow.webContents.send('redline-progress', msg);
          } else if (msg.type === 'result') {
            result = { ...msg, engine: 'literoid' };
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

ipcMain.handle('get-app-version', async () => APP_VERSION);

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

ipcMain.handle('redline-documents', async (_event, config) => {
  return runLiteroids(config);
});
