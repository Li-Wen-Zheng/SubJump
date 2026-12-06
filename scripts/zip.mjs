import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const outputDir = resolve(root, 'extension/.output');
const releaseDir = resolve(root, 'release');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

if (!existsSync(outputDir)) {
  console.error('未找到 extension/.output，请先运行 npm run build / npm run zip');
  process.exit(1);
}

const zips = readdirSync(outputDir)
  .filter((name) => name.endsWith('-chrome.zip'))
  .map((name) => ({ name, path: join(outputDir, name), mtime: statSync(join(outputDir, name)).mtimeMs }))
  .sort((a, b) => b.mtime - a.mtime);

if (zips.length === 0) {
  console.error('未找到 wxt 生成的 chrome zip，请先运行 npm run zip -w @subjump/extension');
  process.exit(1);
}

mkdirSync(releaseDir, { recursive: true });
const latest = zips[0];
const base = `subjump-${pkg.version}`;
const chromeTarget = join(releaseDir, `${base}-chrome.zip`);
const edgeTarget = join(releaseDir, `${base}-edge.zip`);
const chromeUnpackedDir = join(releaseDir, `${base}-chrome`);

copyFileSync(latest.path, chromeTarget);
copyFileSync(latest.path, edgeTarget);

rmSync(chromeUnpackedDir, { recursive: true, force: true });
mkdirSync(chromeUnpackedDir, { recursive: true });
if (process.platform === 'win32') {
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${chromeTarget.replace(/'/g, "''")}' -DestinationPath '${chromeUnpackedDir.replace(/'/g, "''")}' -Force`,
    ],
    { stdio: 'inherit' },
  );
} else {
  execFileSync('unzip', ['-oq', chromeTarget, '-d', chromeUnpackedDir], { stdio: 'inherit' });
}

console.log(`chrome -> ${chromeTarget}`);
console.log(`unpacked -> ${chromeUnpackedDir}`);
console.log(`edge   -> ${edgeTarget}`);
console.log('Edge 可直接复用 Chromium 包。');
