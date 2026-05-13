const { spawnSync } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const pythonDir = path.join(rootDir, 'python');

function getPythonCommand() {
  const candidates = process.platform === 'win32'
    ? [
        ['python'],
        ['py', '-3'],
        ['py']
      ]
    : [
        ['python3'],
        ['python']
      ];

  for (const candidate of candidates) {
    const [command, ...prefixArgs] = candidate;
    const probe = spawnSync(command, [...prefixArgs, '--version'], { stdio: 'ignore' });
    if (probe.status === 0) {
      return { command, prefixArgs };
    }
  }

  throw new Error(
    process.platform === 'win32'
      ? 'Python was not found. Install Python 3 and make sure either `python` or `py` is available in PATH.'
      : 'Python 3 was not found. Install Python 3 and make sure `python3` or `python` is available in PATH.'
  );
}

function buildProcessor() {
  const { command, prefixArgs } = getPythonCommand();
  const args = [
    ...prefixArgs,
    '-m',
    'PyInstaller',
    '--noconfirm',
    '--clean',
    '--onefile',
    '--name',
    'literoids_processor'
  ];

  if (process.platform !== 'win32') {
    args.push('--strip');
  }

  args.push('literoids_compare.py');

  const result = spawnSync(command, args, {
    cwd: pythonDir,
    stdio: 'inherit'
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`PyInstaller exited with status ${result.status}.`);
  }
}

try {
  buildProcessor();
} catch (error) {
  console.error(`Failed to build Literoids processor: ${error.message}`);
  process.exit(1);
}
