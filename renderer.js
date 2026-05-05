const STORAGE_KEY = 'literoids_settings_v1';
const DEFAULT_FILENAME_TEMPLATE = 'RL - {original} v. {modified}';
const SUPPORTED_EXTENSIONS = new Set(['pdf', 'docx', 'doc', 'pptx', 'ppt', 'xlsx', 'xls']);

const api = window.literoids;
const state = {
  pairCounter: 0,
  pairs: [],
  settings: {
    defaultOutputFolder: '',
    filenameTemplate: DEFAULT_FILENAME_TEMPLATE
  },
  globalOutputFolder: '',
  lastRunPairs: [],
  outputFolder: '',
  downloadMode: 'none',
  downloadPath: null,
  downloadSuggestedName: null,
  update: {
    packaged: false,
    checking: false,
    available: false,
    downloading: false,
    downloaded: false,
    percent: 0,
    latestVersion: '',
    error: '',
    lastCheckedAt: 0
  }
};

const inputState = document.getElementById('inputState');
const processingState = document.getElementById('processingState');
const completeState = document.getElementById('completeState');
const errorState = document.getElementById('errorState');
const pairsTableBody = document.getElementById('pairsTableBody');
const readySummary = document.getElementById('readySummary');
const addRowBtn = document.getElementById('addRowBtn');
const runBtn = document.getElementById('runBtn');
const progressText = document.getElementById('progressText');
const progressFill = document.getElementById('progressFill');
const resultText = document.getElementById('resultText');
const rowsAdded = document.getElementById('rowsAdded');
const rowsDeleted = document.getElementById('rowsDeleted');
const rowsModified = document.getElementById('rowsModified');
const tablesCompared = document.getElementById('tablesCompared');
const errorText = document.getElementById('errorText');
const defaultOutputPath = document.getElementById('defaultOutputPath');
const chooseDefaultOutputBtn = document.getElementById('chooseDefaultOutputBtn');
const resetDefaultOutputBtn = document.getElementById('resetDefaultOutputBtn');
const globalOutputPath = document.getElementById('globalOutputPath');
const chooseGlobalOutputBtn = document.getElementById('chooseGlobalOutputBtn');
const resetGlobalOutputBtn = document.getElementById('resetGlobalOutputBtn');
const filenameTemplateInput = document.getElementById('filenameTemplateInput');
const filenameTemplatePreview = document.getElementById('filenameTemplatePreview');
const saveFilenameTemplateBtn = document.getElementById('saveFilenameTemplateBtn');
const resetFilenameTemplateBtn = document.getElementById('resetFilenameTemplateBtn');
const downloadBtn = document.getElementById('downloadBtn');
const openFolderBtn = document.getElementById('openFolderBtn');
const resetBtn = document.getElementById('resetBtn');
const retryBtn = document.getElementById('retryBtn');
const appVersion = document.getElementById('appVersion');
const updateBadge = document.getElementById('updateBadge');
const updateSummary = document.getElementById('updateSummary');
const checkUpdatesBtn = document.getElementById('checkUpdatesBtn');
const applyUpdateBtn = document.getElementById('applyUpdateBtn');

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function basename(filePath) {
  return String(filePath || '').split(/[\\/]/).pop() || '';
}

function dirname(filePath) {
  const raw = String(filePath || '');
  const index = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
  return index >= 0 ? raw.slice(0, index) : '';
}

function extension(filePath, fallback = 'xlsx') {
  const name = basename(filePath);
  const index = name.lastIndexOf('.');
  return index >= 0 ? name.slice(index + 1).toLowerCase() : fallback;
}

function joinPath(folderPath, fileName) {
  const folder = String(folderPath || '').replace(/[\\/]+$/, '');
  if (!folder) return fileName;
  const separator = folder.includes('\\') ? '\\' : '/';
  return `${folder}${separator}${fileName}`;
}

function stripFileExtension(filePath) {
  return basename(filePath).replace(/\.[^.]+$/, '');
}

function sanitizeFilenameValue(value, fallback) {
  const cleaned = String(value || fallback || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback || 'Document';
}

function normalizeFilenameTemplate(template) {
  return String(template || '').trim() || DEFAULT_FILENAME_TEMPLATE;
}

function formatVersion(version) {
  const raw = String(version || '').trim();
  if (!raw) return 'the latest release';
  return raw.startsWith('v') ? raw : `v${raw}`;
}

function buildOutputFilename(originalPath, modifiedPath, template = state.settings.filenameTemplate) {
  const originalName = sanitizeFilenameValue(stripFileExtension(originalPath) || 'Doc 1', 'Doc 1');
  const modifiedName = sanitizeFilenameValue(stripFileExtension(modifiedPath) || 'Doc 2', 'Doc 2');
  const dateToken = new Date().toISOString().slice(0, 10);

  const renderedTemplate = normalizeFilenameTemplate(template)
    .replace(/\{original\}/gi, originalName)
    .replace(/\{modified\}/gi, modifiedName)
    .replace(/\{date\}/gi, dateToken);

  const safeStem = sanitizeFilenameValue(renderedTemplate, `RL - ${originalName} v. ${modifiedName}`)
    .replace(/[. ]+$/, '');

  return `${safeStem}.xlsx`;
}

function makePair(overrides = {}) {
  state.pairCounter += 1;
  return {
    id: `pair_${state.pairCounter}`,
    original: '',
    modified: '',
    outputFolder: '',
    ...overrides
  };
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        defaultOutputFolder: '',
        filenameTemplate: DEFAULT_FILENAME_TEMPLATE
      };
    }
    const parsed = JSON.parse(raw);
    return {
      defaultOutputFolder: String(parsed.defaultOutputFolder || '').trim(),
      filenameTemplate: normalizeFilenameTemplate(parsed.filenameTemplate)
    };
  } catch (_) {
    return {
      defaultOutputFolder: '',
      filenameTemplate: DEFAULT_FILENAME_TEMPLATE
    };
  }
}

function saveSettings() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
}

function syncDefaultOutputSummary() {
  if (state.settings.defaultOutputFolder) {
    defaultOutputPath.textContent = state.settings.defaultOutputFolder;
    defaultOutputPath.classList.remove('default');
    resetDefaultOutputBtn.classList.remove('hidden');
  } else {
    defaultOutputPath.textContent = 'No saved default folder. Output will save next to the original file unless you set one below.';
    defaultOutputPath.classList.add('default');
    resetDefaultOutputBtn.classList.add('hidden');
  }
}

function syncGlobalOutputSummary() {
  if (state.globalOutputFolder) {
    globalOutputPath.textContent = state.globalOutputFolder;
    globalOutputPath.classList.remove('default');
    resetGlobalOutputBtn.classList.remove('hidden');
  } else {
    globalOutputPath.textContent = 'No run-level folder selected. Output will follow the row setting or the original file folder.';
    globalOutputPath.classList.add('default');
    resetGlobalOutputBtn.classList.add('hidden');
  }
}

function effectiveOutputFolder(pair) {
  return pair.outputFolder || state.globalOutputFolder || state.settings.defaultOutputFolder || '';
}

function resolveOutputFolder(pair) {
  return effectiveOutputFolder(pair) || dirname(pair.original);
}

function outputLabel(pair) {
  if (pair.outputFolder) return pair.outputFolder;
  if (state.globalOutputFolder) return `Using current-run folder: ${state.globalOutputFolder}`;
  if (state.settings.defaultOutputFolder) return `Using saved default folder: ${state.settings.defaultOutputFolder}`;
  if (pair.original) return `Same folder as ${basename(pair.original)}`;
  return 'Same folder as original document';
}

function completePairs() {
  return state.pairs.filter((pair) => pair.original && pair.modified);
}

function showState(mode) {
  inputState.style.display = mode === 'input' ? '' : 'none';
  processingState.classList.toggle('visible', mode === 'processing');
  completeState.classList.toggle('visible', mode === 'complete');
  errorState.classList.toggle('visible', mode === 'error');
}

function updateFilenameTemplatePreview(templateValue = filenameTemplateInput ? filenameTemplateInput.value : state.settings.filenameTemplate) {
  if (!filenameTemplatePreview) return;
  const samplePair = completePairs()[0] || state.pairs.find((pair) => pair.original || pair.modified) || {
    original: 'Doc 1.docx',
    modified: 'Doc 2.docx'
  };
  const sampleOriginal = samplePair.original || 'Doc 1.docx';
  const sampleModified = samplePair.modified || 'Doc 2.docx';
  filenameTemplatePreview.textContent = `Example: ${buildOutputFilename(sampleOriginal, sampleModified, templateValue)}`;
}

function syncFilenameTemplateControls() {
  if (!filenameTemplateInput) return;
  filenameTemplateInput.value = state.settings.filenameTemplate;
  if (resetFilenameTemplateBtn) {
    resetFilenameTemplateBtn.classList.toggle('hidden', state.settings.filenameTemplate === DEFAULT_FILENAME_TEMPLATE);
  }
  updateFilenameTemplatePreview(state.settings.filenameTemplate);
}

function saveFilenameTemplate() {
  state.settings.filenameTemplate = normalizeFilenameTemplate(filenameTemplateInput.value);
  saveSettings();
  syncFilenameTemplateControls();
  renderPairs();
}

function renderPairs() {
  pairsTableBody.innerHTML = state.pairs.map((pair, index) => {
    const outputFolder = effectiveOutputFolder(pair);
    const outputClass = outputFolder ? '' : 'default';
    return `
      <tr>
        <td class="row-index">${index + 1}</td>
        <td>
          <div class="drop-cell ${pair.original ? 'filled' : ''}" data-pick-role="original" data-pair-id="${pair.id}">
            <div class="drop-label">Original</div>
            <div class="drop-title">${pair.original ? escapeHtml(basename(pair.original)) : 'Choose or drop the original document'}</div>
            <div class="drop-hint">${pair.original ? escapeHtml(pair.original) : 'PDF, Word, PowerPoint, or Excel'}</div>
            ${pair.original ? `<button class="clear-btn" type="button" data-clear-role="original" data-pair-id="${pair.id}">×</button>` : ''}
          </div>
        </td>
        <td>
          <div class="drop-cell ${pair.modified ? 'filled' : ''}" data-pick-role="modified" data-pair-id="${pair.id}">
            <div class="drop-label">Modified</div>
            <div class="drop-title">${pair.modified ? escapeHtml(basename(pair.modified)) : 'Choose or drop the revised document'}</div>
            <div class="drop-hint">${pair.modified ? escapeHtml(pair.modified) : 'If you drop multiple files, new rows are created automatically'}</div>
            ${pair.modified ? `<button class="clear-btn" type="button" data-clear-role="modified" data-pair-id="${pair.id}">×</button>` : ''}
          </div>
        </td>
        <td>
          <div class="output-card">
            <div class="drop-label">Output</div>
            <div class="path-value ${outputClass}">${escapeHtml(outputLabel(pair))}</div>
            <div class="output-actions">
              <button class="btn-secondary mini-btn" type="button" data-output-choose="${pair.id}">Choose</button>
              ${pair.outputFolder ? `<button class="btn-secondary mini-btn" type="button" data-output-reset="${pair.id}">Reset</button>` : ''}
            </div>
          </div>
        </td>
        <td>
          <div class="row-actions">
            <button class="btn-ghost mini-btn" type="button" data-remove-row="${pair.id}">Remove</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  const ready = completePairs().length;
  readySummary.textContent = `${ready} complete comparison row(s) ready to run.`;
  runBtn.disabled = ready === 0;
  updateFilenameTemplatePreview();
}

function renderUpdateState() {
  const update = state.update;

  checkUpdatesBtn.textContent = update.checking ? 'Checking...' : 'Check for Updates';
  checkUpdatesBtn.disabled = !update.packaged || update.checking || update.downloading;

  applyUpdateBtn.classList.add('hidden');
  applyUpdateBtn.disabled = false;

  if (!update.packaged) {
    updateBadge.textContent = 'Development build';
    updateSummary.textContent = 'Auto-update is available in installed macOS and Windows builds. It is disabled while running via npm start.';
    return;
  }

  if (update.error) {
    updateBadge.textContent = 'Update issue';
    updateSummary.textContent = update.error;
    return;
  }

  if (update.downloaded) {
    updateBadge.textContent = 'Ready to install';
    updateSummary.textContent = `${formatVersion(update.latestVersion)} has been downloaded. Installing will close and relaunch Literoids.`;
    applyUpdateBtn.textContent = 'Install Update';
    applyUpdateBtn.classList.remove('hidden');
    return;
  }

  if (update.downloading) {
    updateBadge.textContent = 'Downloading';
    updateSummary.textContent = `Downloading ${formatVersion(update.latestVersion)}${update.percent ? ` (${update.percent}%).` : '.'}`;
    applyUpdateBtn.textContent = update.percent ? `Downloading ${update.percent}%` : 'Downloading...';
    applyUpdateBtn.disabled = true;
    applyUpdateBtn.classList.remove('hidden');
    return;
  }

  if (update.available) {
    updateBadge.textContent = 'Update available';
    updateSummary.textContent = `${formatVersion(update.latestVersion)} is available. Download it here and install it when you are ready.`;
    applyUpdateBtn.textContent = 'Download Update';
    applyUpdateBtn.classList.remove('hidden');
    return;
  }

  if (update.checking) {
    updateBadge.textContent = 'Checking';
    updateSummary.textContent = 'Checking GitHub for a newer Literoids release...';
    return;
  }

  if (update.lastCheckedAt) {
    updateBadge.textContent = 'Up to date';
    updateSummary.textContent = 'This installed build is already on the latest published Literoids release.';
    return;
  }

  updateBadge.textContent = 'Installed build';
  updateSummary.textContent = 'Installed builds can check GitHub for a newer Literoids release and install it without leaving the app.';
}

function setUpdateState(patch) {
  state.update = { ...state.update, ...patch };
  renderUpdateState();
}

function resetWorkspace() {
  state.pairs = [makePair()];
  state.globalOutputFolder = state.settings.defaultOutputFolder || '';
  state.lastRunPairs = [];
  state.outputFolder = '';
  state.downloadMode = 'none';
  state.downloadPath = null;
  state.downloadSuggestedName = null;
  progressText.textContent = 'Preparing comparison...';
  progressFill.style.width = '0%';
  syncDefaultOutputSummary();
  syncGlobalOutputSummary();
  syncFilenameTemplateControls();
  renderPairs();
  showState('input');
}

function filterSupportedFiles(filePaths) {
  return (filePaths || []).filter((filePath) => SUPPORTED_EXTENSIONS.has(extension(filePath)));
}

function assignFilesToRole(pairId, role, filePaths) {
  const validFiles = filterSupportedFiles(filePaths);
  if (!validFiles.length) return;
  const rowIndex = state.pairs.findIndex((pair) => pair.id === pairId);
  if (rowIndex < 0) return;

  validFiles.forEach((filePath, offset) => {
    if (offset === 0) {
      state.pairs[rowIndex][role] = filePath;
      return;
    }
    const newPair = makePair({ [role]: filePath });
    state.pairs.splice(rowIndex + offset, 0, newPair);
  });

  renderPairs();
}

async function pickFiles(pairId, role) {
  const filePaths = await api.invoke('select-files');
  if (!filePaths || !filePaths.length) return;
  assignFilesToRole(pairId, role, filePaths);
}

function buildPreparedPairs() {
  return completePairs().map((pair) => {
    const outputFolder = resolveOutputFolder(pair);
    return {
      original: pair.original,
      modified: pair.modified,
      output_folder: outputFolder,
      output: joinPath(outputFolder, buildOutputFilename(pair.original, pair.modified))
    };
  });
}

function sumBatchStats(results) {
  return (results || []).reduce((acc, item) => {
    if (!item || !item.success) return acc;
    acc.added += Number(item.rows_added || 0);
    acc.deleted += Number(item.rows_deleted || 0);
    acc.modified += Number(item.rows_modified || 0);
    acc.tables += Number(item.table_changes || 0);
    return acc;
  }, { added: 0, deleted: 0, modified: 0, tables: 0 });
}

function suggestedWorkbookName(pair, outputPath) {
  return basename(outputPath) || buildOutputFilename(pair.original, pair.modified);
}

async function runComparison() {
  const readyPairs = completePairs();
  if (!readyPairs.length) return;

  state.lastRunPairs = readyPairs.map((pair) => ({ ...pair }));
  state.downloadMode = 'none';
  state.downloadPath = null;
  state.downloadSuggestedName = null;
  state.outputFolder = '';

  showState('processing');
  progressText.textContent = 'Preparing comparison...';
  progressFill.style.width = '0%';

  const preparedPairs = buildPreparedPairs();
  const fallbackOutputFolder = resolveOutputFolder(readyPairs[0]);
  const config = preparedPairs.length === 1
    ? {
        original: preparedPairs[0].original,
        modified: preparedPairs[0].modified,
        output: preparedPairs[0].output,
        output_folder: preparedPairs[0].output_folder
      }
    : {
        batch: true,
        pairs: preparedPairs,
        output_folder: fallbackOutputFolder
      };

  try {
    const result = await api.invoke('compare-documents', config);

    if (result.mode === 'batch') {
      const outputPaths = (result.results || [])
        .filter((item) => item && item.success && item.output_path)
        .map((item) => item.output_path);
      const stats = sumBatchStats(result.results || []);
      rowsAdded.textContent = String(stats.added);
      rowsDeleted.textContent = String(stats.deleted);
      rowsModified.textContent = String(stats.modified);
      tablesCompared.textContent = String(stats.tables);
      resultText.textContent = `Generated ${result.successful} of ${result.total} comparison workbook${result.total === 1 ? '' : 's'}.`;

      state.outputFolder = outputPaths.length ? dirname(outputPaths[0]) : fallbackOutputFolder;

      if (outputPaths.length > 1) {
        progressText.textContent = 'Creating ZIP file...';
        state.downloadMode = 'zip';
        state.downloadPath = await api.invoke('create-zip-files', outputPaths);
        state.downloadSuggestedName = `Literoids_Batch_${outputPaths.length}_files.zip`;
        downloadBtn.textContent = 'Download ZIP';
      } else if (outputPaths.length === 1) {
        state.downloadMode = 'file';
        state.downloadPath = outputPaths[0];
        state.downloadSuggestedName = suggestedWorkbookName(state.lastRunPairs[0], outputPaths[0]);
        downloadBtn.textContent = 'Download Workbook';
      } else {
        state.downloadMode = 'none';
        state.downloadPath = null;
        state.downloadSuggestedName = null;
        downloadBtn.textContent = 'Download Output';
      }
    } else {
      rowsAdded.textContent = String(result.rows_added || 0);
      rowsDeleted.textContent = String(result.rows_deleted || 0);
      rowsModified.textContent = String(result.rows_modified || 0);
      tablesCompared.textContent = String(result.table_changes || 0);
      resultText.textContent = 'Generated 1 comparison workbook.';
      state.outputFolder = dirname(result.output_path || readyPairs[0].original);
      state.downloadMode = 'file';
      state.downloadPath = result.output_path;
      state.downloadSuggestedName = suggestedWorkbookName(state.lastRunPairs[0], result.output_path || 'comparison.xlsx');
      downloadBtn.textContent = 'Download Workbook';
    }

    showState('complete');
  } catch (error) {
    errorText.textContent = error.message || String(error);
    showState('error');
  }
}

async function handleCheckForUpdates() {
  setUpdateState({ checking: true, error: '', available: false, downloaded: false, downloading: false, percent: 0 });
  const result = await api.invoke('check-for-updates');
  if (!result || !result.success) {
    setUpdateState({ checking: false, error: (result && result.error) || 'Could not check for updates.' });
  }
}

async function handlePrimaryUpdateAction() {
  if (state.update.downloaded) {
    await api.invoke('install-update');
    return;
  }

  if (!state.update.available) return;

  setUpdateState({ downloading: true, error: '', percent: 0 });
  const result = await api.invoke('download-update');
  if (!result || !result.success) {
    setUpdateState({ downloading: false, error: (result && result.error) || 'Could not download the update.' });
  }
}

pairsTableBody.addEventListener('click', async (event) => {
  const clearBtn = event.target.closest('[data-clear-role]');
  if (clearBtn) {
    const pair = state.pairs.find((item) => item.id === clearBtn.dataset.pairId);
    if (pair) {
      pair[clearBtn.dataset.clearRole] = '';
      renderPairs();
    }
    return;
  }

  const chooseOutputBtn = event.target.closest('[data-output-choose]');
  if (chooseOutputBtn) {
    const folder = await api.invoke('select-folder');
    if (!folder) return;
    const pair = state.pairs.find((item) => item.id === chooseOutputBtn.dataset.outputChoose);
    if (pair) {
      pair.outputFolder = folder;
      renderPairs();
    }
    return;
  }

  const resetOutputBtn = event.target.closest('[data-output-reset]');
  if (resetOutputBtn) {
    const pair = state.pairs.find((item) => item.id === resetOutputBtn.dataset.outputReset);
    if (pair) {
      pair.outputFolder = '';
      renderPairs();
    }
    return;
  }

  const removeBtn = event.target.closest('[data-remove-row]');
  if (removeBtn) {
    state.pairs = state.pairs.filter((item) => item.id !== removeBtn.dataset.removeRow);
    if (!state.pairs.length) state.pairs = [makePair()];
    renderPairs();
    return;
  }

  const picker = event.target.closest('[data-pick-role]');
  if (picker) {
    await pickFiles(picker.dataset.pairId, picker.dataset.pickRole);
  }
});

pairsTableBody.addEventListener('dragover', (event) => {
  const dropCell = event.target.closest('.drop-cell');
  if (!dropCell) return;
  event.preventDefault();
  dropCell.classList.add('active');
});

pairsTableBody.addEventListener('dragleave', (event) => {
  const dropCell = event.target.closest('.drop-cell');
  if (!dropCell) return;
  if (dropCell.contains(event.relatedTarget)) return;
  dropCell.classList.remove('active');
});

pairsTableBody.addEventListener('drop', (event) => {
  const dropCell = event.target.closest('.drop-cell');
  if (!dropCell) return;
  event.preventDefault();
  dropCell.classList.remove('active');
  const filePaths = Array.from(event.dataTransfer.files || []).map((file) => file.path);
  assignFilesToRole(dropCell.dataset.pairId, dropCell.dataset.pickRole, filePaths);
});

addRowBtn.addEventListener('click', () => {
  state.pairs.push(makePair());
  renderPairs();
});

chooseDefaultOutputBtn.addEventListener('click', async () => {
  const folder = await api.invoke('select-folder');
  if (!folder) return;
  state.settings.defaultOutputFolder = folder;
  if (!state.globalOutputFolder) {
    state.globalOutputFolder = folder;
  }
  saveSettings();
  syncDefaultOutputSummary();
  syncGlobalOutputSummary();
  renderPairs();
});

resetDefaultOutputBtn.addEventListener('click', () => {
  const previousDefault = state.settings.defaultOutputFolder;
  state.settings.defaultOutputFolder = '';
  saveSettings();
  if (state.globalOutputFolder === previousDefault) {
    state.globalOutputFolder = '';
  }
  syncDefaultOutputSummary();
  syncGlobalOutputSummary();
  renderPairs();
});

chooseGlobalOutputBtn.addEventListener('click', async () => {
  const folder = await api.invoke('select-folder');
  if (!folder) return;
  state.globalOutputFolder = folder;
  syncGlobalOutputSummary();
  renderPairs();
});

resetGlobalOutputBtn.addEventListener('click', () => {
  state.globalOutputFolder = state.settings.defaultOutputFolder || '';
  syncGlobalOutputSummary();
  renderPairs();
});

if (filenameTemplateInput) {
  filenameTemplateInput.addEventListener('input', () => {
    updateFilenameTemplatePreview(filenameTemplateInput.value);
  });

  filenameTemplateInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveFilenameTemplate();
    }
  });
}

if (saveFilenameTemplateBtn) {
  saveFilenameTemplateBtn.addEventListener('click', saveFilenameTemplate);
}

if (resetFilenameTemplateBtn) {
  resetFilenameTemplateBtn.addEventListener('click', () => {
    state.settings.filenameTemplate = DEFAULT_FILENAME_TEMPLATE;
    saveSettings();
    syncFilenameTemplateControls();
    renderPairs();
  });
}

runBtn.addEventListener('click', runComparison);
retryBtn.addEventListener('click', () => showState('input'));
resetBtn.addEventListener('click', resetWorkspace);
checkUpdatesBtn.addEventListener('click', handleCheckForUpdates);
applyUpdateBtn.addEventListener('click', handlePrimaryUpdateAction);

openFolderBtn.addEventListener('click', async () => {
  if (state.outputFolder) {
    await api.invoke('open-folder', state.outputFolder);
  }
});

downloadBtn.addEventListener('click', async () => {
  if (!state.downloadPath) return;
  if (state.downloadMode === 'zip') {
    await api.invoke('save-zip', state.downloadPath, state.downloadSuggestedName || 'Literoids-Output.zip');
    return;
  }
  if (state.downloadMode === 'file') {
    await api.invoke('save-file', state.downloadPath, state.downloadSuggestedName || basename(state.downloadPath));
  }
});

api.on('comparison-progress', (_event, payload = {}) => {
  progressText.textContent = payload.message || 'Processing...';
  progressFill.style.width = `${Math.max(0, Math.min(100, Number(payload.percent || 0)))}%`;
});

api.on('update-available', (_event, payload = {}) => {
  setUpdateState({
    checking: false,
    available: true,
    downloading: false,
    downloaded: false,
    percent: 0,
    latestVersion: String(payload.version || ''),
    error: '',
    lastCheckedAt: Date.now()
  });
});

api.on('update-progress', (_event, payload = {}) => {
  setUpdateState({
    available: true,
    downloading: true,
    downloaded: false,
    percent: Math.max(0, Math.min(100, Number(payload.percent || 0))),
    error: '',
    lastCheckedAt: Date.now()
  });
});

api.on('update-downloaded', () => {
  setUpdateState({
    downloading: false,
    downloaded: true,
    percent: 100,
    error: '',
    lastCheckedAt: Date.now()
  });
});

api.on('update-not-available', (_event, payload = {}) => {
  setUpdateState({
    checking: false,
    available: false,
    downloading: false,
    downloaded: false,
    percent: 0,
    latestVersion: String(payload.version || state.update.latestVersion || ''),
    error: '',
    lastCheckedAt: Date.now()
  });
});

api.on('update-error', (_event, payload = {}) => {
  setUpdateState({
    checking: false,
    downloading: false,
    error: String(payload.message || 'Update failed.'),
    lastCheckedAt: Date.now()
  });
});

async function init() {
  renderUpdateState();
  state.settings = loadSettings();
  state.globalOutputFolder = state.settings.defaultOutputFolder || '';
  syncDefaultOutputSummary();
  syncGlobalOutputSummary();
  syncFilenameTemplateControls();
  state.pairs = [makePair()];
  renderPairs();
  showState('input');

  try {
    const meta = await api.invoke('get-app-meta');
    appVersion.textContent = `v${meta.version}`;
    setUpdateState({ packaged: !!meta.packaged });
  } catch (_) {}
}

init();
