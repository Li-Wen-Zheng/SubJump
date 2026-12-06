import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const source = resolve(root, '..', 'SubDict', 'dist', 'dict_v0.4.1.json.gz');
const targetDir = resolve(root, 'extension', 'public', 'dict');
const target = resolve(targetDir, 'dict_v0.4.1.json.gz');

if (!existsSync(source)) {
  console.error(`[dict:sync] 未找到 SubDict 词库资产：${source}`);
  console.error('[dict:sync] 请先在 E:\\SubDict 运行 npm run dict:build');
  process.exit(1);
}

await mkdir(targetDir, { recursive: true });
await copyFile(source, target);
console.log(`[dict:sync] ${source} -> ${target}`);
