import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const arg = process.argv[2];

if (!arg) {
  console.error('用法：node scripts/bump.mjs patch|minor|major|x.y.z');
  process.exit(1);
}

const rootPkgPath = resolve(root, 'package.json');
const extPkgPath = resolve(root, 'extension/package.json');
const wxtConfigPath = resolve(root, 'extension/wxt.config.ts');

const rootPkg = JSON.parse(readFileSync(rootPkgPath, 'utf8'));
const extPkg = JSON.parse(readFileSync(extPkgPath, 'utf8'));
const current = rootPkg.version;

function nextVersion(currentVersion, action) {
  if (/^\d+\.\d+\.\d+$/.test(action)) return action;
  const [major, minor, patch] = currentVersion.split('.').map(Number);
  if (action === 'major') return `${major + 1}.0.0`;
  if (action === 'minor') return `${major}.${minor + 1}.0`;
  if (action === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`无法识别的版本参数：${action}`);
}

const next = nextVersion(current, arg);
rootPkg.version = next;
extPkg.version = next;

writeFileSync(rootPkgPath, `${JSON.stringify(rootPkg, null, 2)}\n`);
writeFileSync(extPkgPath, `${JSON.stringify(extPkg, null, 2)}\n`);

const wxtConfig = readFileSync(wxtConfigPath, 'utf8');
const updatedConfig = wxtConfig.replace(/version:\s*'[^']+'/, `version: '${next}'`);
writeFileSync(wxtConfigPath, updatedConfig);

const readmePath = resolve(root, 'README.md');
const readme = readFileSync(readmePath, 'utf8').replaceAll(`v${current}`, `v${next}`);
writeFileSync(readmePath, readme);

console.log(`版本：${current} -> ${next}`);
