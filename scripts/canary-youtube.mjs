import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rulesPath = path.join(rootDir, 'android', 'rules', 'yt-rules.json');

// 1. Validate local yt-rules.json schema
const raw = fs.readFileSync(rulesPath, 'utf8');
const rules = JSON.parse(raw);

if (rules.schemaVersion !== 1 || typeof rules.version !== 'number' || rules.version < 1) {
  throw new Error(`Invalid yt-rules.json header: schemaVersion=${rules.schemaVersion}, version=${rules.version}`);
}
for (const key of ['player', 'video', 'skipAdButtons', 'title']) {
  const arr = rules.selectors?.[key];
  if (!Array.isArray(arr) || arr.length === 0) {
    throw new Error(`yt-rules.json missing non-empty selectors.${key}`);
  }
}
console.log(`[canary] yt-rules.json schema OK (v${rules.version}, updatedAt=${rules.updatedAt})`);

// 2. Probe live YouTube watch page for caption tracks (3Blue1Brown public video with stable captions)
const testVideos = ['aircAruvnKk', 'dQw4w9WgXcQ'];
let passed = 0;

for (const videoId of testVideos) {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!resp.ok) {
      console.warn(`[canary] ${videoId} HTTP ${resp.status}`);
      continue;
    }
    const html = await resp.text();
    const hasPlayerResponse = html.includes('ytInitialPlayerResponse');
    const hasCaptionTracks = html.includes('"captionTracks"');
    const hasTimedText = html.includes('timedtext');
    console.log(
      `[canary] ${videoId}: playerResponse=${hasPlayerResponse}, captionTracks=${hasCaptionTracks}, timedtext=${hasTimedText}`,
    );
    if (hasPlayerResponse && (hasCaptionTracks || hasTimedText)) {
      passed += 1;
    }
  } catch (err) {
    console.warn(`[canary] ${videoId} fetch error:`, err?.message || err);
  }
}

if (passed === 0) {
  console.error('[canary] FAILED: Could not verify YouTube captionTracks on any test video.');
  process.exit(1);
}
console.log(`[canary] PASSED (${passed}/${testVideos.length} videos verified).`);
