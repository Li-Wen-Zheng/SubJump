import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const extIconDir = resolve(__dirname, '../extension/public/icon');
const androidNodpiDir = resolve(__dirname, '../android/app/src/main/res/drawable-nodpi');
const SIZES = [16, 32, 48, 96, 128];

function findBrowser() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error('No Chromium/Edge executable found to rasterize T2-A SVG icons.');
}

// Full-bleed transparent-corner T2-A Pure Amber icon (1:1 faithful to approved T2-A SVG)
const EXT_T2A_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="48 48 416 416" width="__SIZE__" height="__SIZE__">
  <defs>
    <clipPath id="clipT2A"><rect x="48" y="48" width="416" height="416" rx="96"/></clipPath>
    <clipPath id="cardClipT2A">
      <path d="M48 48 L464 48 L464 316 C464 338 446 356 424 360 L88 382 C66 384 48 366 48 344 Z"/>
    </clipPath>
    <linearGradient id="dockT2A" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FBBF24"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#D97706"/>
    </linearGradient>
    <linearGradient id="playT2A" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#F3F4F6"/>
    </linearGradient>
    <linearGradient id="cardT2A" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#282D3A"/><stop offset="55%" stop-color="#1A1E28"/><stop offset="100%" stop-color="#12151C"/>
    </linearGradient>
    <filter id="cardShT2A" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#78350F" flood-opacity="0.28"/>
    </filter>
    <filter id="playShT2A" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#090B10" flood-opacity="0.45"/>
    </filter>
  </defs>
  <g clip-path="url(#clipT2A)">
    <rect x="48" y="48" width="416" height="416" fill="url(#dockT2A)"/>
    <path d="M48 48 L464 48 L464 316 C464 338 446 356 424 360 L88 382 C66 384 48 366 48 344 Z" fill="url(#cardT2A)" filter="url(#cardShT2A)"/>
    <g clip-path="url(#cardClipT2A)" opacity="0.16" fill="#FFFFFF" font-family="'Segoe UI', Arial, sans-serif" font-weight="900" font-size="68" letter-spacing="2">
      <g transform="translate(256, 210) rotate(-12)">
        <text x="-280" y="-96">SubJump  SubJump</text>
        <text x="-180" y="-12">SubJump  SubJump</text>
        <text x="-290" y="72">SubJump  SubJump</text>
        <text x="-170" y="156">SubJump  SubJump</text>
      </g>
    </g>
    <path d="M48 344 C48 366 66 384 88 382 L338 366" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>
    <circle cx="338" cy="366" r="15" fill="#181C26" stroke="#FFFFFF" stroke-width="6"/>
    <g transform="translate(294, 246) rotate(-12)" opacity="0.94">
      <path d="M-50,-88 C-68,-98 -90,-86 -90,-65 L-90,69 C-90,90 -68,102 -50,92 L70,25 C88,15 88,-10 70,-20 Z" fill="url(#dockT2A)"/>
    </g>
    <g transform="translate(252, 256) rotate(-12)" filter="url(#playShT2A)">
      <path d="M-60,-106 C-82,-118 -108,-103 -108,-78 L-108,82 C-108,107 -82,122 -60,110 L86,30 C108,18 108,-14 86,-26 Z"
            fill="url(#playT2A)" stroke="#1B1F29" stroke-width="10" stroke-linejoin="round"/>
    </g>
  </g>
</svg>`;

// Android 108dp Adaptive Icon Background (rendered at 432x432px) aligned 1:1 with ic_launcher_foreground.xml:
// - Visible launcher safe zone is centered ~72dp (18..90), outer 0..18 / 90..108 is full bleed
// - Sloped card horizon sits directly under foreground's M18,76.5 L72,73.3 track & (72,73.3) orb
// - Crisp tilted "SubJump  SubJump" watermark fills the entire graphite upper card
const ANDROID_BG_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="432" height="432">
  <defs>
    <clipPath id="cardClipAnd">
      <path d="M0 0 L108 0 L108 66 L93 66 C91 70 87 72.4 82 72.7 L23 76.2 C19 76.5 16 74 15 70 L0 70 Z"/>
    </clipPath>
    <linearGradient id="dockAnd" x1="0" y1="0.55" x2="1" y2="1">
      <stop offset="0%" stop-color="#FBBF24"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#D97706"/>
    </linearGradient>
    <linearGradient id="cardAnd" x1="0" y1="0" x2="1" y2="0.85">
      <stop offset="0%" stop-color="#282D3A"/><stop offset="55%" stop-color="#1A1E28"/><stop offset="100%" stop-color="#12151C"/>
    </linearGradient>
    <filter id="cardShAnd" x="-5%" y="-5%" width="110%" height="125%">
      <feDropShadow dx="0" dy="1.8" stdDeviation="2.0" flood-color="#78350F" flood-opacity="0.30"/>
    </filter>
  </defs>
  <rect x="0" y="0" width="108" height="108" fill="url(#dockAnd)"/>
  <path d="M0 0 L108 0 L108 66 L93 66 C91 70 87 72.4 82 72.7 L23 76.2 C19 76.5 16 74 15 70 L0 70 Z" fill="url(#cardAnd)" filter="url(#cardShAnd)"/>
  <g clip-path="url(#cardClipAnd)" opacity="0.16" fill="#FFFFFF" font-family="'Segoe UI', Arial, sans-serif" font-weight="900" font-size="13.2" letter-spacing="0.35">
    <g transform="translate(54, 43) rotate(-12)">
      <text x="-58" y="-19">SubJump  SubJump</text>
      <text x="-38" y="-2">SubJump  SubJump</text>
      <text x="-60" y="15">SubJump  SubJump</text>
      <text x="-36" y="32">SubJump  SubJump</text>
    </g>
  </g>
</svg>`;

function renderSvgToPng(browserPath, svgMarkup, size, outPath) {
  const htmlPath = join(tmpdir(), `subjump-icon-${size}-${Date.now()}.html`);
  writeFileSync(
    htmlPath,
    `<!doctype html><html><head><style>html,body{margin:0;padding:0;width:${size}px;height:${size}px;background:transparent;overflow:hidden;}</style></head><body>${svgMarkup}</body></html>`,
  );
  try {
    execFileSync(
      browserPath,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--default-background-color=00000000',
        '--force-device-scale-factor=1',
        `--window-size=${size},${size}`,
        `--screenshot=${outPath}`,
        pathToFileURL(htmlPath).href,
      ],
      { stdio: 'pipe' },
    );
  } finally {
    rmSync(htmlPath, { force: true });
  }
}

const browser = findBrowser();
mkdirSync(extIconDir, { recursive: true });
mkdirSync(androidNodpiDir, { recursive: true });

for (const size of SIZES) {
  const outPath = resolve(extIconDir, `${size}.png`);
  renderSvgToPng(browser, EXT_T2A_SVG.replaceAll('__SIZE__', String(size)), size, outPath);
  console.log(`ext icon ${size} -> ${outPath}`);
}

const androidBgPath = resolve(androidNodpiDir, 'ic_launcher_background_t2a.png');
renderSvgToPng(browser, ANDROID_BG_SVG, 432, androidBgPath);
console.log(`android bg 432 -> ${androidBgPath}`);
