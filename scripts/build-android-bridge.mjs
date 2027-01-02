import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const entryFile = path.join(rootDir, 'android', 'bridge', 'src', 'index.ts');
const outFile = path.join(
  rootDir,
  'android',
  'app',
  'src',
  'main',
  'assets',
  'subjump_ext',
  'subjump-bridge.js',
);

fs.mkdirSync(path.dirname(outFile), { recursive: true });

// Remove legacy asset paths if present
for (const legacy of [
  path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'subjump-bridge.js'),
  path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'dict', 'dict_v0.4.1.json.gz'),
]) {
  if (fs.existsSync(legacy)) {
    fs.rmSync(legacy, { force: true });
  }
}

await esbuild.build({
  entryPoints: [entryFile],
  outfile: outFile,
  bundle: true,
  treeShaking: true,
  minify: true,
  format: 'iife',
  target: ['firefox128'],
  platform: 'browser',
  sourcemap: false,
  alias: {
    '@subjump/core': path.join(rootDir, 'packages', 'core', 'src', 'index.ts'),
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

const stat = fs.statSync(outFile);
console.log(`[android:bridge] Built ${path.relative(rootDir, outFile)} (${(stat.size / 1024).toFixed(1)} KB)`);

// Sync default YouTube hot-update rules JSON into Android assets as offline fallback
const rulesSrc = path.join(rootDir, 'android', 'rules', 'yt-rules.json');
if (fs.existsSync(rulesSrc)) {
  const rulesDest = path.join(
    rootDir,
    'android',
    'app',
    'src',
    'main',
    'assets',
    'yt-rules-default.json',
  );
  fs.mkdirSync(path.dirname(rulesDest), { recursive: true });
  fs.copyFileSync(rulesSrc, rulesDest);
  console.log(`[android:bridge] Synced default rules -> ${path.relative(rootDir, rulesDest)}`);
}

// Sync SubDict offline dictionary asset into Android assets/dict/ as .subdict
// (Using .subdict avoids AAPT2 auto-decompressing & stripping .gz extensions during APK packaging.)
const dictCandidates = [
  path.join(rootDir, 'extension', 'public', 'dict', 'dict_v0.4.1.json.gz'),
  path.join(rootDir, '..', 'SubDict', 'dist', 'dict_v0.4.1.json.gz'),
];
const dictSrc = dictCandidates.find((p) => fs.existsSync(p));
if (dictSrc) {
  const dictDest = path.join(
    rootDir,
    'android',
    'app',
    'src',
    'main',
    'assets',
    'dict',
    'dict_v0.4.1.subdict',
  );
  fs.mkdirSync(path.dirname(dictDest), { recursive: true });
  fs.copyFileSync(dictSrc, dictDest);
  const dStat = fs.statSync(dictDest);
  console.log(
    `[android:bridge] Synced SubDict -> ${path.relative(rootDir, dictDest)} (${(dStat.size / 1024 / 1024).toFixed(2)} MB)`,
  );
} else {
  console.warn('[android:bridge] Warning: dict_v0.4.1.json.gz not found; Android offline dict asset not updated.');
}
