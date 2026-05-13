const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const platformMap = {
  win32: { resourceFolder: 'win', executableName: 'literoids_processor.exe' },
  darwin: { resourceFolder: 'mac', executableName: 'literoids_processor' },
  linux: { resourceFolder: 'linux', executableName: 'literoids_processor' }
};

function stageProcessor() {
  const target = platformMap[process.platform];
  if (!target) {
    throw new Error(`Unsupported platform: ${process.platform}`);
  }

  const sourcePath = path.join(rootDir, 'python', 'dist', target.executableName);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(
      `Built processor not found at ${sourcePath}. Run \`npm run build:processor\` after installing Python dependencies.`
    );
  }

  const destinationDir = path.join(rootDir, 'resources', target.resourceFolder);
  const destinationPath = path.join(destinationDir, target.executableName);

  fs.mkdirSync(destinationDir, { recursive: true });
  fs.copyFileSync(sourcePath, destinationPath);

  if (process.platform !== 'win32') {
    fs.chmodSync(destinationPath, 0o755);
  }

  console.log(`Staged processor to ${destinationPath}`);
}

try {
  stageProcessor();
} catch (error) {
  console.error(`Failed to stage Literoids processor: ${error.message}`);
  process.exit(1);
}
