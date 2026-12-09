/* global chrome */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const extensionPath = resolve(root, 'extension/.output/chrome-mv3');
const profileDir = resolve(root, '.tmp/smoke-profile');
const chromePath =
  process.env.BROWSER_PATH ||
  process.env.CHROME_PATH ||
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

if (!existsSync(extensionPath)) {
  console.error('请先运行 npm run build');
  process.exit(1);
}
rmSync(profileDir, { recursive: true, force: true });
mkdirSync(profileDir, { recursive: true });

const errors = [];
const logs = [];

const context = await chromium.launchPersistentContext(profileDir, {
  headless: true,
  executablePath: chromePath,
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`,
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
  ],
  ignoreDefaultArgs: ['--disable-extensions'],
});

context.on('page', (page) => {
  page.on('pageerror', (error) => errors.push(`[pageerror] ${page.url()} :: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') logs.push(`[console] ${page.url()} :: ${message.text()}`);
  });
});

async function getExtensionId() {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 20_000 });
  return new URL(worker.url()).host;
}

try {
  const extensionId = await getExtensionId();
  console.log(`extension id: ${extensionId}`);

  const optionsPage = await context.newPage();
  await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
  await optionsPage.waitForSelector('text=SubJump 设置', { timeout: 10_000 });
  console.log('options page: OK');

  const popupPage = await context.newPage();
  await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
  await popupPage.waitForSelector('text=字幕跳句', { timeout: 10_000 });
  console.log('popup page: OK');

  const translateResult = await optionsPage.evaluate(async () => {
    return await chrome.runtime.sendMessage({
      type: 'subjump:translate',
      engine: 'google',
      texts: ['Hello, this is SubJump.'],
      source: 'en',
      target: 'zh-CN',
    });
  });
  console.log('background translate:', JSON.stringify(translateResult));

  const youtube = await context.newPage();
  try {
    await youtube.goto('https://www.youtube.com/watch?v=jNQXAC9IVRw', {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });
    await youtube.waitForTimeout(12_000);
    const state = await youtube.evaluate(() => {
      const overlayHost = document.querySelector('#subjump-ui-overlay');
      const sidebarHost = document.querySelector('#subjump-ui-sidebar');
      const globalHost = document.querySelector('#subjump-ui-global');
      const globalShadow = globalHost?.shadowRoot;
      const sidebarShadow = sidebarHost?.shadowRoot;
      const sidebarText = sidebarShadow?.querySelector('.sj-sidebar')?.textContent ?? '';
      const sidebarRect = sidebarHost?.getBoundingClientRect();
      const playerRect = document.querySelector('#movie_player')?.getBoundingClientRect();
      const targetRect = document.querySelector('#secondary-inner')?.getBoundingClientRect();
      const nativeCaption = document.querySelector(
        '#movie_player .ytp-caption-window-container',
      );
      return {
        host: Boolean(globalHost),
        overlayParent: overlayHost?.parentElement?.id ?? '',
        sidebarParent:
          sidebarHost?.parentElement?.id ||
          sidebarHost?.parentElement?.className?.toString().slice(0, 60) ||
          '',
        sidebarMode: sidebarHost?.dataset.mode,
        sidebarTop: sidebarRect ? Math.round(sidebarRect.top) : 0,
        playerTop: playerRect ? Math.round(playerRect.top) : 0,
        targetTop: targetRect ? Math.round(targetRect.top) : 0,
        sidebarMarginTop: sidebarHost?.style.marginTop ?? '',
        sidebarHeight: sidebarRect ? Math.round(sidebarRect.height) : 0,
        sidebarWidth: sidebarRect ? Math.round(sidebarRect.width) : 0,
        nativeCaptionDisplay: nativeCaption ? getComputedStyle(nativeCaption).display : null,
        sidebarText: sidebarText.replace(/\s+/g, ' ').slice(0, 500),
        error: globalShadow?.querySelector('.sj-error')?.textContent?.replace(/\s+/g, ' '),
      };
    });
    console.log('youtube content script:', JSON.stringify(state, null, 2));
    await youtube.screenshot({ path: '.tmp/youtube-layout.png' });

    const diag = await youtube.evaluate(async () => {
      const player = document.querySelector('#movie_player');
      const audioTracks = player?.getAudioTrack?.()?.captionTracks ?? [];
      const responseTracks =
        player?.getPlayerResponse?.()?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      const list = audioTracks.length > 0 ? audioTracks : responseTracks;
      const out = [];
      for (const track of list.slice(0, 3)) {
        const url = track.url ?? track.baseUrl ?? '';
        const probe = url.includes('fmt=') ? url : `${url}&fmt=json3`;
        let status = 0;
        let length = -1;
        try {
          const response = await fetch(probe, { credentials: 'include' });
          status = response.status;
          length = (await response.text()).length;
        } catch (error) {
          status = -1;
          length = -String(error.message).length;
        }
        out.push({
          language: track.languageCode,
          kind: track.kind ?? 'cc',
          hasPot: url.includes('pot='),
          source: audioTracks.length > 0 ? 'audioTrack' : 'playerResponse',
          status,
          length,
          urlHead: url.slice(0, 140),
        });
      }
      return out;
    });
    console.log('youtube track diagnostic:', JSON.stringify(diag, null, 2));
  } catch (error) {
    console.log(`youtube: 无法访问（${error.message}）`);
  }
} finally {
  console.log('--- errors ---');
  for (const error of [...errors, ...logs].slice(0, 40)) console.log(error);
  await context.close();
}
