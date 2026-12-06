/* global chrome */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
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

  const bili = await context.newPage();
  const biliUrl =
    process.env.BILIBILI_URL || 'https://www.bilibili.com/video/BV1uT1QzbEmM';
  {
    console.log(`bilibili video: ${biliUrl}`);
    await bili.goto(biliUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await bili.waitForTimeout(14_000);
    const state = await bili.evaluate(() => {
      const overlayHost = document.querySelector('#subjump-ui-overlay');
      const sidebarHost = document.querySelector('#subjump-ui-sidebar');
      const globalHost = document.querySelector('#subjump-ui-global');
      const overlayShadow = overlayHost?.shadowRoot;
      const sidebarShadow = sidebarHost?.shadowRoot;
      const globalShadow = globalHost?.shadowRoot;
      const sidebarText = sidebarShadow?.querySelector('.sj-sidebar')?.textContent ?? '';
      const sidebarRect = sidebarHost?.getBoundingClientRect();
      const playerRect = document.querySelector('.bpx-player-container')?.getBoundingClientRect();
      const targetRect = document.querySelector('.right-container-inner')?.getBoundingClientRect();
      const nativeSubtitle = document.querySelector('.bpx-player-subtitle-wrap');
      return {
        host: Boolean(globalHost),
        video: Boolean(document.querySelector('video')),
        sidebarText: sidebarText.replace(/\s+/g, ' ').slice(0, 500),
        rows: sidebarShadow?.querySelectorAll('.sj-row').length ?? 0,
        error: globalShadow?.querySelector('.sj-error')?.textContent?.replace(/\s+/g, ' '),
        loading: globalShadow?.querySelector('.sj-loading')?.textContent?.replace(/\s+/g, ' '),
        notice: sidebarShadow?.querySelector('.sj-notice')?.textContent?.replace(/\s+/g, ' '),
        overlayText: overlayShadow?.querySelector('.sj-overlay')?.textContent?.trim() ?? '',
        overlayParent:
          overlayHost?.parentElement?.id ||
          overlayHost?.parentElement?.className?.toString().slice(0, 60) ||
          '',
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
        nativeSubtitleDisplay: nativeSubtitle
          ? getComputedStyle(nativeSubtitle).display
          : null,
      };
    });
    console.log('bilibili content script:', JSON.stringify(state, null, 2));
    await bili.screenshot({ path: '.tmp/bilibili-layout.png' });

    await optionsPage.evaluate(async () => {
      const key = 'subjump.settings.v1';
      const data = await chrome.storage.local.get(key);
      const settings = data[key] ?? {};
      settings.overlayShowTranslation = true;
      settings.overlayFontSize = 24;
      settings.overlayTranslationFirst = false;
      await chrome.storage.local.set({ [key]: settings });
    });
    await bili.waitForTimeout(1500);
    const overlayStyle = await bili.evaluate(() => {
      const root = document.querySelector('#subjump-ui-overlay')?.shadowRoot;
      const overlay = root?.querySelector('.sj-overlay');
      const original = root?.querySelector('.sj-overlay-original');
      const translation = root?.querySelector('.sj-overlay-translation');
      return {
        fontSize: original ? getComputedStyle(original).fontSize : null,
        translationFontSize: translation ? getComputedStyle(translation).fontSize : null,
        children: [...(overlay?.children ?? [])].map((el) => el.className),
        rect: overlay
          ? {
              width: Math.round(overlay.getBoundingClientRect().width),
              height: Math.round(overlay.getBoundingClientRect().height),
            }
          : null,
        text: (overlay?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      };
    });
    console.log('overlay style:', JSON.stringify(overlayStyle, null, 2));
    await bili.screenshot({ path: '.tmp/bilibili-overlay-translated.png' });

    if (state.rows > 0) {
      const overlayVisible = () =>
        bili.evaluate(() => {
          const root = document.querySelector('#subjump-ui-overlay')?.shadowRoot;
          return Boolean(root?.querySelector('.sj-overlay'));
        });
      const beforeOverlay = await overlayVisible();
      await bili.keyboard.press('Alt+Shift+S');
      await bili.waitForTimeout(500);
      const hiddenOverlay = await overlayVisible();
      await bili.keyboard.press('Alt+Shift+S');
      await bili.waitForTimeout(500);
      const shownOverlay = await overlayVisible();
      console.log('overlay toggle:', { beforeOverlay, hiddenOverlay, shownOverlay });

      const rows = bili.locator('.sj-row');
      if ((await rows.count()) > 2) {
        await rows.nth(2).click();
        await bili.waitForTimeout(600);
        const time = await bili.evaluate(() => document.querySelector('video')?.currentTime ?? -1);
        console.log('row click video time:', time.toFixed(2));
      }

      await bili.keyboard.press('KeyQ');
      await bili.waitForTimeout(400);
      console.log('toast after Q:', await bili.locator('.sj-toast').textContent().catch(() => null));

      let dialogMessage = '';
      bili.on('dialog', (dialog) => {
        dialogMessage = dialog.message();
        void dialog.accept();
      });

      const bookmarkChip = bili.locator('.sj-chip.sj-bookmark').first();
      await bookmarkChip.click();
      await bili.waitForTimeout(2200);
      console.log('capture dialog:', dialogMessage);
      console.log(
        'capture toast:',
        await bili.locator('.sj-toast').textContent().catch(() => null),
      );

      for (let i = 0; i < 40; i += 1) {
        const text = (await bookmarkChip.textContent().catch(() => '')) ?? '';
        if (!text.includes('原声')) break;
        await bili.waitForTimeout(500);
      }
      console.log('bookmark chip:', await bookmarkChip.textContent().catch(() => null));
      const restored = await bili.evaluate(() => {
        const video = document.querySelector('video');
        return { time: video?.currentTime ?? -1, paused: video?.paused ?? null };
      });
      console.log('playback restored:', JSON.stringify(restored));

      const downloadPromise = bili
        .waitForEvent('download', { timeout: 15_000 })
        .catch(() => null);
      await bili.locator('.sj-chip', { hasText: '导出' }).click();
      const download = await downloadPromise;
      if (download) {
        const filePath = await download.path();
        const raw = filePath ? readFileSync(filePath, 'utf8') : '';
        const parsed = raw ? JSON.parse(raw) : null;
        console.log('export download:', {
          filename: download.suggestedFilename(),
          schema: parsed?.schema,
          cards: parsed?.cards?.length ?? 0,
          assets: (parsed?.assets ?? []).map((asset) => ({
            kind: asset.kind,
            bytes: asset.bytes,
            inline: (asset.dataBase64?.length ?? 0) > 0,
          })),
        });
      } else {
        console.log('export download: 未触发下载');
      }

      const stored = await optionsPage.evaluate(async () => {
        const data = await chrome.storage.local.get('subjump.bookmarks.v1');
        const list = data['subjump.bookmarks.v1'] ?? [];
        const latest = list[0];
        return {
          count: list.length,
          clipBytes: latest?.clip?.bytes ?? 0,
          clipBase64Length: latest?.clip?.dataBase64?.length ?? 0,
          thumbBytes: latest?.thumb?.bytes ?? 0,
          text: latest?.text?.slice(0, 80) ?? '',
        };
      });
      console.log('stored bookmark:', JSON.stringify(stored));
    }
  }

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
