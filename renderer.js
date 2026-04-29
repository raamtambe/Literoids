const STORAGE_KEY = 'literoids_settings_v1';
const SUPPORTED_EXTENSIONS = new Set(['pdf', 'docx', 'doc', 'pptx', 'ppt', 'xlsx', 'xls']);

const api = window.literoids;
const state = {
  pairCounter: 0,
  pairs: [],
  settings: { defaultOutputFolder: '' },
  globalOutputFolder: '',
  lastRunPairs: [],
  outputFolder: '',
  downloadMode: 'none',
  downloadPath: null,
  downloadSuggestedName: null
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
const downloadBtn = document.getElementById('downloadBtn');
const openFolderBtn = document.getElementById('openFolderBtn');
const resetBtn = document.getElementById('resetBtn');
const retryBtn = document.getElementById('retryBtn');
const appVersion = document.getElementById('appVersion');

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
    if (!raw) return { defaultOutputFolder: '' };
    const parsed = JSON.parse(raw);
    return { defaultOutputFolder: String(parsed.defaultOutputFolder || '').trim() };
  } catch (_) {
    return { defaultOutputFolder: '' };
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
  return completePairs().map((pair) => ({
    original: pair.original,
    modified: pair.modified,
    output_folder: effectiveOutputFolder(pair) || ''
  }));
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
  const ext = extension(outputPath, 'xlsx');
  return `Literoids_${basename(pair.original).replace(/\.[^.]+$/, '')}_vs_${basename(pair.modified).replace(/\.[^.]+$/, '')}.${ext}`;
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
  const fallbackOutputFolder = effectiveOutputFolder(readyPairs[0]) || dirname(readyPairs[0].original);
  const config = preparedPairs.length === 1
    ? {
        original: preparedPairs[0].original,
        modified: preparedPairs[0].modified,
        output: null,
        output_folder: preparedPairs[0].output_folder || null
      }
    : {
        batch: true,
        pairs: preparedPairs,
        output_folder: fallbackOutputFolder
      };

  try {
    const result = await api.invoke('redline-documents', config);

    if (result.mode === 'batch') {
      const outputPaths = (result.results || []).filter((item) => item && item.success && item.output_path).map((item) => item.output_path);
      const stats = sumBatchStats(result.results || []);
      rowsAdded.textContent = String(stats.added);
      rowsDeleted.textContent = String(stats.deleted);
      rowsModified.textContent = String(stats.modified);
      tablesCompared.textContent = String(stats.tables);
      resultText.textContent = `Generated ${result.successful} of ${result.total} comparison workbook${result.total === 1 ? '' : 's'}.`;

      if (outputPaths.length) {
        state.outputFolder = dirname(outputPaths[0]);
      } else {
        state.outputFolder = fallbackOutputFolder;
      }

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
  state.settings.defaultOutputFolder = '';
  saveSettings();
  if (state.globalOutputFolder === defaultOutputPath.textContent) {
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

runBtn.addEventListener('click', runComparison);
retryBtn.addEventListener('click', () => showState('input'));
resetBtn.addEventListener('click', resetWorkspace);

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

api.on('redline-progress', (_event, payload = {}) => {
  progressText.textContent = payload.message || 'Processing...';
  progressFill.style.width = `${Math.max(0, Math.min(100, Number(payload.percent || 0)))}%`;
});

async function init() {
  state.settings = loadSettings();
  state.globalOutputFolder = state.settings.defaultOutputFolder || '';
  syncDefaultOutputSummary();
  syncGlobalOutputSummary();
  state.pairs = [makePair()];
  renderPairs();
  showState('input');

  try {
    const version = await api.invoke('get-app-version');
    appVersion.textContent = `v${version}`;
  } catch (_) {}
}

init();
