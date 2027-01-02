import { createHomeFeed } from './homeFeed';
import {
  AutoPause,
  CueIndex,
  dedupeRollingCues,
  extractWordToken,
  mergeBalancedCues,
  mergeSentenceCues,
  normalizeYouTubeTimedTextUrl,
  parseYouTubeJson3,
  parseYouTubeTracks,
  parseYouTubeXml,
  pickTrack,
  tokenizeSubtitleText,
  wordProgressAt,
} from '@subjump/core';
import type { Cue, Track } from '@subjump/core';

interface YouTubePlayerElement extends HTMLElement {
  getVideoData?: () => { video_id?: string; title?: string; isLive?: boolean } | null;
  getPlayerResponse?: () => unknown;
  getAudioTrack?: () => { captionTracks?: unknown[] } | null;
  loadModule?: (name: string) => void;
}

interface RawCaptionTrack {
  baseUrl?: unknown;
  url?: unknown;
  languageCode?: unknown;
  vssId?: unknown;
  kind?: unknown;
  name?: unknown;
  isTranslatable?: unknown;
}

interface HookedCaptionUrl {
  url: string;
  language?: string;
  kind?: string;
  videoId?: string;
  body?: string;
  at: number;
}

type OverlayBackdrop = 'frosted' | 'soft-pill' | 'gradient' | 'transparent';
type SentenceMergeMode = 'off' | 'balanced' | 'sentence';

interface SubJumpAndroidApi {
  seekTo(sec: number, autoPlay?: boolean): void;
  seekToCue(cueIdx: number, fallbackSec?: number, autoPlay?: boolean): void;
  togglePlay(): void;
  play(): void;
  pause(): void;
  prevCue(): void;
  nextCue(): void;
  replayCue(): void;
  setPlaybackRate(rate: number): void;
  setLoopCue(enabled: boolean, cueIndex?: number, endCueIndex?: number): void;
  setAutoPause(enabled: boolean): void;
  setStudyMode(enabled: boolean): void;
  setShowWebHeader(show: boolean): void;
  setHideNativeCaptions(enabled: boolean): void;
  setAutoSkipAds(enabled: boolean): void;
  setSentenceMergeMode(mode: string): void;
  setSmartSentenceMerge(enabled: boolean): void;
  setThemePalette(payload: {
    isLight?: boolean;
    canvasCss?: string;
    surfaceCss?: string;
    elevatedCss?: string;
    textPrimaryCss?: string;
    textSecondaryCss?: string;
    borderCss?: string;
    chipBgCss?: string;
    accentCss?: string;
    accentSecondaryCss?: string;
    accentOnCss?: string;
    overlayBgCss?: string;
    overlayBorderCss?: string;
    overlayGlowCss?: string;
    wordBgCss?: string;
    wordLineCss?: string;
    overlayRadiusPx?: number;
    overlayMotionCss?: string;
  }): void;
  setOverlayConfig(
    showOverlay: boolean,
    showTranslations: boolean,
    backdropMode?: string,
    blurTranslation?: boolean,
    fontSizePx?: number,
    videoVerticalBias?: number,
  ): void;
  setRules(rules: Record<string, unknown>): void;
  setTranslations(map: Record<string, string>, reset?: boolean): void;
  selectTrack(trackId: string): void;
  reloadSubtitles(): void;
  navigateHome(): void;
  navigatePath(path: string): void;
  navigateWatch(videoId: string, startSec?: number): void;
  refreshHomeFeed(): void;
  selectHomeChip(index: number, generation: number): void;
  loadMoreHomeFeed(known: string[], generation: number): void;
  forceResize(): void;
  syncState(): void;
}

declare global {
  interface Window {
    __SUBJUMP_ANDROID_INSTALLED__?: boolean;
    __SUBJUMP_ANDROID__?: SubJumpAndroidApi;
    ytInitialPlayerResponse?: unknown;
  }
}

(() => {
  if (window.__SUBJUMP_ANDROID_INSTALLED__) {
    window.__SUBJUMP_ANDROID__?.syncState();
    return;
  }
  window.__SUBJUMP_ANDROID_INSTALLED__ = true;

  const PREFERRED_LANGS = ['en', 'zh-Hans', 'zh-CN', 'zh', 'ja'];
  const YOUTUBE_SKIP_SELECTORS = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-container button',
    '.ytp-ad-skip-button-slot button',
    '[id^="skip-button"] button',
    '[id^="skip-button"]',
    '[class*="skip-ad-button"]',
    '[class*="ad-skip-button"]',
  ];
  const SKIP_TEXT_RE = /^(?:跳过|跳过广告|skip(?:\s+ads?)?)$/i;

  const hooked: HookedCaptionUrl[] = [];
  let studyMode = true;
  let showWebHeader = false;
  let hideNativeCaptions = true;
  let autoSkipAds = true;
  let sentenceMergeMode: SentenceMergeMode = 'balanced';
  let showVideoOverlay = true;
  let showTranslations = true;
  let overlayBackdrop: OverlayBackdrop = 'frosted';
  let blurOverlayTranslation = false;
  let overlayFontSizePx = 20;
  let themeIsLight = false;
  let overlayMotionEasing = 'cubic-bezier(0.22, 1, 0.36, 1)';
  let loopCue = false;
  let loopCueIndex = -1;
  let loopCueEndIndex = -1;
  let translationMap = new Map<number, string>();

  // In-player overlay DOM refs (matching desktop extension Overlay.tsx)
  let overlayEl: HTMLDivElement | null = null;
  let overlayInnerEl: HTMLDivElement | null = null;
  let overlayEnEl: HTMLDivElement | null = null;
  let overlayZhEl: HTMLDivElement | null = null;
  let overlayWordSpans: HTMLSpanElement[] = [];
  let overlayResizeObserver: ResizeObserver | null = null;
  let observedPlayerEl: HTMLElement | null = null;
  let overlayEnterAnim: Animation | null = null;
  let lastOverlayCueIdx = -1;
  let lastOverlayZh = '';
  let lastOverlayVisible = false;
  let lastOverlayBackdrop: OverlayBackdrop | '' = '';
  let lastOverlayBlurred: boolean | null = null;
  let lastOverlayFontSizePx = -1;
  let overlayFitRaf = 0;
  let homeReadyEmitted = false;
  let homeBootObserver: MutationObserver | null = null;
  let homeBootRaf = 0;
  let lastClutterSignature = '';

  const autoPause = new AutoPause();
  autoPause.setEnabled(false);

  let currentUrl = '';
  let currentVideoId: string | null = null;
  let currentTitle = '';
  let isWatchPage = false;
  let tracks: Track[] = [];
  let activeTrackId: string | null = null;
  let activeTrackLang = 'en';
  let rawDedupedCues: Cue[] = [];
  let cueIndex = new CueIndex([]);
  let loadGeneration = 0;

  let lastActiveCueIndex = -1;
  let lastActiveWordIndex = -1;
  let lastPassedWordCount = 0;
  let lastSentSecond = -1;
  let lastSentTimeMs = 0;
  const homeFeed = createHomeFeed(isYouTubeHomePath, clickElementLikeUser, emit);
  let hotPlayerSelectors: string[] = ['#movie_player', '.html5-video-player'];
  let hotVideoSelectors: string[] = [
    '#movie_player video.html5-main-video',
    'video.video-stream.html5-main-video',
    'video.html5-main-video',
    'video',
  ];
  let hotSkipAdSelectors: string[] = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    "button[class*='skip-ad']",
  ];
  let lastSentPaused: boolean | null = null;
  let lastSentRate: number | null = null;
  let lastSentAd: boolean | null = null;
  let cachedPlayer: YouTubePlayerElement | null = null;
  let boundVideo: HTMLVideoElement | null = null;
  let rafId = 0;
  let lastRafTickAt = 0;
  let pendingSeekGuard: { cueIndex: number; targetSec: number; until: number } | null = null;

  function emit(type: string, payload: Record<string, unknown>): void {
    try {
      window.postMessage({ __subjumpToNative: true, payload: { type, ...payload } }, '*');
    } catch {
      // ignore
    }
  }

  function absolutize(raw: string): string | null {
    try {
      return new URL(raw, location.href).toString();
    } catch {
      return null;
    }
  }

  function normalizeBackdrop(raw?: string): OverlayBackdrop {
    if (raw === 'transparent' || raw === 'soft-pill' || raw === 'gradient' || raw === 'frosted') {
      return raw;
    }
    return 'frosted';
  }

  function normalizeSentenceMergeMode(raw?: string): SentenceMergeMode {
    if (raw === 'off' || raw === 'balanced' || raw === 'sentence') return raw;
    return 'balanced';
  }

  function currentVideoIdFromUrl(): string | null {
    try {
      const url = new URL(location.href);
      if (url.pathname === '/watch') return url.searchParams.get('v');
      return null;
    } catch {
      return null;
    }
  }

  function checkIsWatchPage(): boolean {
    try {
      const url = new URL(location.href);
      return url.pathname === '/watch' && Boolean(url.searchParams.get('v'));
    } catch {
      return false;
    }
  }

  /** Redirect /shorts/<id> directly to /watch?v=<id> so Shorts become full learnable videos. */
  function redirectShortsIfNeeded(): boolean {
    try {
      const url = new URL(location.href);
      const m = /^\/shorts\/([A-Za-z0-9_-]{6,})/.exec(url.pathname);
      if (m?.[1]) {
        location.replace(`https://www.youtube.com/watch?v=${m[1]}`);
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  function recordCaptionUrl(rawUrl: string, body?: string): void {
    if (!rawUrl.includes('/api/timedtext')) return;
    const absolute = absolutize(rawUrl);
    if (!absolute) return;
    const cleanBody = body && body.trim() ? body : undefined;
    const existing = hooked.find((entry) => entry.url === absolute);
    if (existing) {
      if (cleanBody && !existing.body) {
        existing.body = cleanBody;
        existing.at = Date.now();
        maybePushCapturedBody(existing);
      }
      return;
    }
    let language: string | undefined;
    let kind: string | undefined;
    let videoId: string | undefined;
    try {
      const parsed = new URL(absolute);
      language = parsed.searchParams.get('lang') ?? undefined;
      kind = parsed.searchParams.get('kind') ?? undefined;
      videoId = parsed.searchParams.get('v') ?? undefined;
    } catch {
      // ignore
    }
    const entry: HookedCaptionUrl = {
      url: absolute,
      at: Date.now(),
      ...(language ? { language } : {}),
      ...(kind ? { kind } : {}),
      ...(videoId ? { videoId } : {}),
      ...(cleanBody ? { body: cleanBody } : {}),
    };
    hooked.push(entry);
    if (hooked.length > 30) hooked.shift();
    if (cleanBody) {
      maybePushCapturedBody(entry);
    }
  }

  function parseDedupedCaptionText(text: string): Cue[] | null {
    if (!text.trim()) return null;
    try {
      const parsed = text.trimStart().startsWith('<')
        ? parseYouTubeXml(text)
        : parseYouTubeJson3(text);
      const deduped = dedupeRollingCues(parsed);
      if (deduped.length === 0) return null;
      return deduped;
    } catch {
      return null;
    }
  }

  function applySentenceMerge(deduped: Cue[]): Cue[] {
    if (deduped.length === 0) return [];
    if (sentenceMergeMode === 'off') return deduped;
    if (sentenceMergeMode === 'balanced') return mergeBalancedCues(deduped);
    return mergeSentenceCues(deduped);
  }

  function commitLoadedCues(deduped: Cue[], trackId: string | null, trackLang: string): void {
    rawDedupedCues = deduped;
    activeTrackId = trackId;
    activeTrackLang = trackLang || 'en';
    const finalCues = applySentenceMerge(deduped);
    cueIndex = new CueIndex(finalCues);
    lastActiveCueIndex = -1;
    lastActiveWordIndex = -1;
    lastPassedWordCount = 0;
    lastOverlayCueIdx = -1;
    lastOverlayZh = '';
    loopCueIndex = -1;
    loopCueEndIndex = -1;
    const video = getVideo();
    if (video) {
      autoPause.onSeek(cueIndex, video.currentTime);
    }
    emit('subtitlesLoaded', {
      videoId: currentVideoId,
      title: currentTitle || (currentVideoId ? readVideoTitle(currentVideoId) : ''),
      tracks: serializeTracks(tracks),
      activeTrackId,
      trackLanguage: activeTrackLang,
      cues: serializeCues(cueIndex.cues),
      status: 'ready',
      message: '',
    });
    pushPlaybackState(true);
    syncRafLoop();
  }

  function maybePushCapturedBody(entry: HookedCaptionUrl): void {
    if (!entry.body || !isWatchPage || !currentVideoId) return;
    if (entry.videoId && entry.videoId !== currentVideoId) return;
    if (cueIndex.length > 0) return;
    const deduped = parseDedupedCaptionText(entry.body);
    if (!deduped || deduped.length === 0) return;

    if (tracks.length === 0) {
      tracks = collectTracks(currentVideoId);
    }
    const matchedTrack =
      tracks.find(
        (t) =>
          t.language === entry.language &&
          ((entry.kind === 'asr' && t.kind === 'asr') || (entry.kind !== 'asr' && t.kind !== 'asr')),
      ) ??
      tracks.find((t) => t.language === entry.language) ??
      tracks[0];

    commitLoadedCues(
      deduped,
      matchedTrack?.id ?? activeTrackId,
      matchedTrack?.language ?? entry.language ?? 'en',
    );
  }

  function installNetworkHooks(): void {
    try {
      const originalFetch = window.fetch;
      window.fetch = function patchedFetch(input: RequestInfo | URL, init?: RequestInit) {
        let raw = '';
        try {
          raw =
            typeof input === 'string'
              ? input
              : input instanceof URL
                ? input.toString()
                : input.url;
          if (raw) recordCaptionUrl(raw);
        } catch {
          // ignore
        }
        const promise = originalFetch.call(this, input, init);
        if (raw && raw.includes('/api/timedtext')) {
          void promise
            .then((resp) => {
              if (!resp || !resp.ok) return;
              return resp.clone().text().then((body) => {
                if (body && body.trim()) recordCaptionUrl(raw, body);
              });
            })
            .catch(() => {});
        }
        return promise;
      };
    } catch {
      // ignore
    }

    try {
      const xhrUrlMap = new WeakMap<XMLHttpRequest, string>();
      const originalOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function patchedOpen(
        this: XMLHttpRequest,
        method: string,
        url: string | URL,
        ...rest: unknown[]
      ) {
        try {
          const raw = typeof url === 'string' ? url : url.toString();
          if (raw.includes('/api/timedtext')) {
            xhrUrlMap.set(this, raw);
            recordCaptionUrl(raw);
          }
        } catch {
          // ignore
        }
        return (originalOpen as unknown as (...args: unknown[]) => void).apply(this, [
          method,
          url,
          ...rest,
        ]) as void;
      } as typeof XMLHttpRequest.prototype.open;

      const originalSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function patchedSend(
        this: XMLHttpRequest,
        body?: Document | XMLHttpRequestBodyInit | null,
      ) {
        const raw = xhrUrlMap.get(this);
        if (raw) {
          this.addEventListener(
            'load',
            () => {
              try {
                if (this.status >= 200 && this.status < 300) {
                  const text =
                    typeof this.responseText === 'string'
                      ? this.responseText
                      : typeof this.response === 'string'
                        ? this.response
                        : '';
                  if (text && text.trim()) {
                    recordCaptionUrl(raw, text);
                  }
                }
              } catch {
                // ignore
              }
            },
            { once: true },
          );
        }
        return originalSend.call(this, body);
      };
    } catch {
      // ignore
    }

    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          recordCaptionUrl(entry.name);
        }
      });
      observer.observe({ type: 'resource', buffered: true });
    } catch {
      // ignore
    }
  }

  function sweepPerformanceTimedText(): void {
    try {
      const entries = performance.getEntriesByType('resource');
      for (const entry of entries) {
        if (entry.name && entry.name.includes('/api/timedtext')) {
          recordCaptionUrl(entry.name);
        }
      }
    } catch {
      // ignore
    }
  }

  /**
   * Incrementally hide Shorts shelves/cards, ad containers, and Shorts nav entries without expensive CSS :has().
   * Skipped completely during study split-screen playback and short-circuited when DOM counts haven't changed.
   */
  function sweepPageClutter(force = false): void {
    if (studyMode && isWatchPage) return;
    try {
      const richCount = document.getElementsByTagName('ytd-rich-item-renderer').length;
      const secCount = document.getElementsByTagName('ytd-rich-section-renderer').length;
      const navCount = document.getElementsByTagName('ytd-mini-guide-entry-renderer').length;
      const sig = `${richCount}|${secCount}|${navCount}|${location.pathname}`;
      if (!force && sig === lastClutterSignature) {
        maybeEmitHomeReady(richCount);
        return;
      }
      lastClutterSignature = sig;

      const navEntries = document.querySelectorAll<HTMLElement>(
        'ytd-mini-guide-entry-renderer:not([data-sj-chk]), ytd-guide-entry-renderer:not([data-sj-chk])',
      );
      for (const el of navEntries) {
        el.dataset.sjChk = '1';
        const link = el.querySelector('a');
        const label = (el.getAttribute('aria-label') || link?.getAttribute('title') || el.textContent || '')
          .trim()
          .toLowerCase();
        const href = link?.getAttribute('href') || '';
        if (label === 'shorts' || href.startsWith('/shorts')) {
          el.style.setProperty('display', 'none', 'important');
        }
      }

      // Collapse outer rich-grid items containing ads or Shorts so no blank grid hole appears
      const richItems = document.querySelectorAll<HTMLElement>('ytd-rich-item-renderer:not([data-sj-chk])');
      for (const item of richItems) {
        item.dataset.sjChk = '1';
        if (
          item.querySelector(
            'ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-display-ad-renderer, ytd-promoted-sparkles-web-renderer, a[href^="/shorts/"]',
          )
        ) {
          item.style.setProperty('display', 'none', 'important');
        }
      }

      // Collapse outer rich sections for Shorts shelves or Playables
      const sections = document.querySelectorAll<HTMLElement>(
        'ytd-rich-section-renderer:not([data-sj-chk]), grid-shelf-view-model:not([data-sj-chk])',
      );
      for (const sec of sections) {
        sec.dataset.sjChk = '1';
        if (
          sec.querySelector(
            'ytd-rich-shelf-renderer[is-shorts], ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, a[href*="/playables"]',
          )
        ) {
          sec.style.setProperty('display', 'none', 'important');
        }
      }

      // Hide individual Shorts links in search / related feeds
      const shortsLinks = document.querySelectorAll<HTMLElement>('a[href^="/shorts/"]:not([data-sj-chk])');
      for (const link of shortsLinks) {
        link.dataset.sjChk = '1';
        const card = link.closest<HTMLElement>(
          'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, yt-lockup-view-model',
        );
        if (card) {
          card.style.setProperty('display', 'none', 'important');
        }
      }

      maybeEmitHomeReady(richCount);
    } catch {
      // ignore
    }
  }

  function maybeEmitHomeReady(richCount: number): void {
    if (homeReadyEmitted) return;
    if (isWatchPage) {
      homeReadyEmitted = true;
      homeBootObserver?.disconnect();
      homeBootObserver = null;
      emit('homeReady', {});
      return;
    }
    const hasFeedCards =
      richCount >= 2 ||
      document.getElementsByTagName('ytd-video-renderer').length >= 1 ||
      document.getElementsByTagName('yt-lockup-view-model').length >= 2 ||
      document.getElementsByTagName('ytd-playlist-video-renderer').length >= 1;
    const ready =
      hasFeedCards ||
      (document.readyState === 'complete' &&
        Boolean(document.querySelector('ytd-browse, ytd-search, #contents, form')));
    if (ready) {
      homeReadyEmitted = true;
      homeBootObserver?.disconnect();
      homeBootObserver = null;
      // Wait 1 paint frame so hidden Shorts/ads have already committed before lifting the skeleton veil
      window.requestAnimationFrame(() => {
        emit('homeReady', {});
      });
    }
  }

  /**
   * High-speed cold-start observer: lifts the startup skeleton the exact frame YouTube mounts
   * its first feed cards (instead of waiting up to 850ms for the housekeeping interval),
   * and immediately disconnects itself for 0% ongoing runtime cost.
   */
  function installHomeBootObserver(): void {
    if (homeReadyEmitted || homeBootObserver || typeof MutationObserver !== 'function') return;
    const target = document.documentElement;
    if (!target) return;
    homeBootObserver = new MutationObserver(() => {
      if (homeReadyEmitted) {
        homeBootObserver?.disconnect();
        homeBootObserver = null;
        return;
      }
      if (homeBootRaf) return;
      homeBootRaf = window.requestAnimationFrame(() => {
        homeBootRaf = 0;
        sweepPageClutter(false);
      });
    });
    homeBootObserver.observe(target, { childList: true, subtree: true });
  }

  const STUDY_STYLE_ID = 'subjump-android-study-style';

  /** Ensure YouTube serves its native official dark theme (PREF f6=400) so every title/chip/icon is crisp. */
  function ensureYouTubeDarkThemeCookie(): boolean {
    try {
      if (!location.hostname.endsWith('youtube.com')) return false;
      const match = /(?:^|;\s*)PREF=([^;]*)/.exec(document.cookie);
      const raw = match?.[1] ?? '';
      const params = new URLSearchParams(raw);
      if (params.get('f6') !== '400') {
        params.set('f6', '400');
        document.cookie = `PREF=${params.toString()}; domain=.youtube.com; path=/; max-age=31536000; SameSite=Lax`;
        if (!sessionStorage.getItem('__sj_dark_reloaded')) {
          sessionStorage.setItem('__sj_dark_reloaded', '1');
          location.reload();
          return true;
        }
      }
    } catch {
      // ignore
    }
    return false;
  }

  function ensureStudyStyleTag(): void {
    const existing = document.getElementById(STUDY_STYLE_ID);
    if (existing) {
      if (document.head && existing.parentElement !== document.head) {
        document.head.appendChild(existing);
      }
      return;
    }
    const style = document.createElement('style');
    style.id = STUDY_STYLE_ID;
    style.textContent = `
      /* ---------- Holistic Theme-Synced YouTube Tablet Canvas (Dark & Full Light Worlds) ---------- */
      :root, html, body, ytd-app, html[dark], [dark] {
        color-scheme: dark !important;
        --yt-spec-base-background: var(--sj-web-canvas, #121211) !important;
        --yt-spec-raised-background: var(--sj-web-surface, #0f1117) !important;
        --yt-spec-menu-background: var(--sj-web-elevated, #171a23) !important;
        --yt-spec-general-background-a: var(--sj-web-canvas, #121211) !important;
        --yt-spec-general-background-b: var(--sj-web-canvas, #121211) !important;
        --yt-spec-general-background-c: var(--sj-web-surface, #0f1117) !important;
        --yt-spec-inverted-background: var(--sj-web-accent, #f4f6fa) !important;
        --yt-spec-text-primary: var(--sj-web-text, #f8fafc) !important;
        --yt-spec-text-primary-inverse: var(--sj-web-accent-on, #121211) !important;
        --yt-spec-text-secondary: var(--sj-web-text2, #9ca3af) !important;
        --yt-spec-text-disabled: var(--sj-web-text2, #71717a) !important;
        --yt-spec-call-to-action: var(--sj-web-accent, #f4f6fa) !important;
        --yt-spec-icon-active-other: var(--sj-web-text, #f8fafc) !important;
        --yt-spec-icon-inactive: var(--sj-web-text2, #9ca3af) !important;
        --yt-spec-icon-disabled: var(--sj-web-text2, #52525b) !important;
        --yt-spec-brand-icon-active: var(--sj-web-text, #f8fafc) !important;
        --yt-spec-brand-icon-inactive: var(--sj-web-text2, #9ca3af) !important;
        --yt-spec-badge-chip-background: var(--sj-web-chip, rgba(255, 255, 255, 0.10)) !important;
        --yt-spec-button-chip-background-hover: var(--sj-web-elevated, rgba(255, 255, 255, 0.16)) !important;
        --yt-spec-10-percent-layer: var(--sj-web-border, rgba(255, 255, 255, 0.10)) !important;
        --yt-spec-outline: var(--sj-web-border, rgba(255, 255, 255, 0.16)) !important;
        --yt-spec-brand-background-primary: var(--sj-web-canvas, #121211) !important;
        --yt-spec-brand-background-solid: var(--sj-web-surface, #0f1117) !important;
        --ytd-searchbox-background: var(--sj-web-surface, #0f1117) !important;
        --ytd-searchbox-legacy-border-color: var(--sj-web-border, #27272a) !important;
        --ytd-searchbox-legacy-button-color: var(--sj-web-elevated, #171a23) !important;
        --ytd-searchbox-legacy-button-border-color: var(--sj-web-border, #27272a) !important;
        --ytd-searchbox-text-color: var(--sj-web-text, #f8fafc) !important;
        overscroll-behavior-y: none !important;
        -webkit-tap-highlight-color: transparent;
      }
      /* Hide YouTube's broken web pull-to-refresh (#refresh) that freezes mid-pull on GeckoView APZ touchcancel */
      html.subjump-app-shell #refresh,
      ytd-browse #refresh,
      ytd-rich-grid-renderer #refresh,
      ytd-app #refresh,
      ytd-pull-to-refresh,
      yt-pull-to-refresh-container,
      #pull-to-refresh,
      .pull-to-refresh-container,
      .yt-pull-to-refresh-indicator,
      [class*="pull-to-refresh"] {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
      }
      /* Native-feeling SubJump Home Pull-to-Refresh indicator (always self-dismisses) */
      #subjump-ptr-indicator {
        position: fixed !important;
        left: 50% !important;
        top: 0 !important;
        width: 40px !important;
        height: 40px !important;
        border-radius: 999px !important;
        background: var(--sj-web-elevated, #252524) !important;
        border: 1px solid var(--sj-web-border, rgba(255, 255, 255, 0.14)) !important;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.36) !important;
        color: var(--sj-web-text2, #bfbeea) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        pointer-events: none !important;
        z-index: 2147483001 !important;
        opacity: 0 !important;
        transform: translate3d(-50%, -56px, 0) scale(0.86) !important;
        transition: opacity 160ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms ease, border-color 140ms ease !important;
      }
      #subjump-ptr-indicator.is-pulling {
        transition: color 140ms ease, border-color 140ms ease !important;
      }
      #subjump-ptr-indicator.is-ready,
      #subjump-ptr-indicator.is-refreshing {
        color: var(--sj-web-accent, #ff9b69) !important;
        border-color: var(--sj-web-accent, #ff9b69) !important;
      }
      #subjump-ptr-indicator.is-refreshing svg {
        animation: sj-ptr-spin 720ms linear infinite !important;
      }
      @keyframes sj-ptr-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      html.subjump-theme-light,
      html.subjump-theme-light body,
      html.subjump-theme-light ytd-app {
        color-scheme: light !important;
      }
      html, body, ytd-app, #page-manager, ytd-masthead, #masthead-container, ytd-mini-guide-renderer {
        background: var(--sj-web-canvas, #121211) !important;
        color: var(--sj-web-text, #f8fafc) !important;
        transition: background-color 220ms ease, color 220ms ease;
      }
      /* Ensure titles, search input, chips & metadata stay razor-sharp in BOTH light and dark themes */
      ytd-rich-grid-media #video-title,
      ytd-video-renderer #video-title,
      ytd-compact-video-renderer #video-title,
      yt-lockup-view-model a.yt-lockup-metadata-view-model__title,
      yt-lockup-view-model h3,
      yt-lockup-view-model h3 *,
      yt-lockup-metadata-view-model h3,
      yt-lockup-metadata-view-model h3 *,
      .yt-lockup-metadata-view-model-wiz__title,
      .yt-lockup-metadata-view-model-wiz__title *,
      .yt-lockup-metadata-view-model__title,
      .yt-lockup-metadata-view-model__title *,
      html.subjump-theme-light ytd-rich-item-renderer h3,
      html.subjump-theme-light ytd-rich-item-renderer h3 *,
      html.subjump-theme-light ytd-rich-item-renderer a,
      html.subjump-theme-light ytd-rich-item-renderer a span,
      html.subjump-theme-light yt-lockup-view-model a,
      html.subjump-theme-light yt-lockup-view-model a span,
      html.subjump-theme-light ytd-rich-item-renderer a#video-title-link,
      html.subjump-theme-light ytd-rich-item-renderer a#video-title-link *,
      html.subjump-theme-light ytd-video-renderer a#video-title,
      html.subjump-theme-light ytd-video-renderer a#video-title *,
      html.subjump-theme-light ytd-browse h1,
      html.subjump-theme-light ytd-browse h2,
      html.subjump-theme-light ytd-browse h3,
      ytd-watch-metadata h1,
      ytd-searchbox input#search,
      .ytSearchboxComponentInput {
        color: var(--sj-web-text, #f8fafc) !important;
      }
      ytd-searchbox input#search::placeholder,
      .ytSearchboxComponentInput::placeholder {
        color: var(--sj-web-text2, #71717a) !important;
      }
      .ytSearchboxComponentInputBox {
        background: var(--sj-web-surface, #0f1117) !important;
        border-color: var(--sj-web-border, #27272a) !important;
      }
      .ytSearchboxComponentSearchButton {
        background: var(--sj-web-elevated, #171a23) !important;
        border-color: var(--sj-web-border, #27272a) !important;
        color: var(--sj-web-text, #f8fafc) !important;
      }
      /* YouTube can nest a chip button inside another chip wrapper. Paint just the control. */
      html.subjump-app-shell ytd-feed-filter-chip-bar-renderer :is(yt-chip-cloud-chip-renderer, #chip-container, chip-shape, .ytChipShapeChip, button) {
        background: transparent !important;
        border: none !important;
        box-shadow: none !important;
        border-radius: 8px !important;
        color: var(--sj-web-text2, #aaa9a4) !important;
      }
      html.subjump-app-shell ytd-feed-filter-chip-bar-renderer :is(yt-chip-cloud-chip-renderer[selected] #chip-container, button.ytChipShapeActive, button[aria-selected="true"], button[aria-pressed="true"]) {
        background: var(--sj-web-elevated, #252524) !important;
        color: var(--sj-web-text, #f6f5f1) !important;
      }
      html.subjump-app-shell ytd-feed-filter-chip-bar-renderer :is(#chip-container, button) * {
        color: inherit !important;
      }
      /* Channel names & view/time metadata (higher specificity overrides light-theme anchor rule) */
      ytd-mini-guide-entry-renderer .title,
      ytd-guide-entry-renderer .title,
      ytd-video-meta-block #metadata-line,
      ytd-video-meta-block #metadata-line *,
      ytd-channel-name a,
      html.subjump-theme-light ytd-rich-item-renderer ytd-channel-name a,
      html.subjump-theme-light yt-lockup-view-model yt-content-metadata-view-model,
      html.subjump-theme-light yt-lockup-view-model yt-content-metadata-view-model *,
      .yt-content-metadata-view-model-wiz__metadata-text,
      .yt-content-metadata-view-model__metadata-text,
      yt-content-metadata-view-model,
      yt-content-metadata-view-model * {
        color: var(--sj-web-text2, #a1a1aa) !important;
      }
      ytd-mini-guide-entry-renderer[is-active] .title,
      ytd-mini-guide-entry-renderer[is-active] yt-icon,
      ytd-masthead yt-icon,
      ytd-masthead button,
      ytd-rich-grid-media #menu yt-icon,
      yt-lockup-view-model button yt-icon,
      yt-lockup-view-model .yt-spec-button-shape-next {
        color: var(--sj-web-text, #f8fafc) !important;
      }
      /* New lockup menus use an inline SVG with a white fill even on a light canvas. */
      html.subjump-theme-light ytd-rich-item-renderer
        :is(yt-lockup-metadata-view-model, [class*="lockup-metadata-view-model"], #menu) button :is(svg, svg path) {
        color: var(--sj-web-text2, #57534e) !important;
        fill: currentColor !important;
      }
      /* Keep video thumbnails crisp with subtle theme-matched framing on light canvases */
      html.subjump-theme-light ytd-thumbnail a#thumbnail,
      html.subjump-theme-light yt-thumbnail-view-model {
        box-shadow: 0 2px 10px rgba(28, 25, 23, 0.08) !important;
      }
      /* Keep time-duration & LIVE overlay badges readable white-on-dark even in light theme */
      html.subjump-theme-light ytd-rich-item-renderer ytd-thumbnail-overlay-time-status-renderer *,
      html.subjump-theme-light yt-lockup-view-model yt-thumbnail-overlay-badge-view-model *,
      html.subjump-theme-light yt-lockup-view-model badge-shape *,
      ytd-thumbnail-overlay-time-status-renderer *,
      badge-shape .badge-shape-wiz__text,
      yt-thumbnail-overlay-badge-view-model *,
      #movie_player .ytp-time-display,
      #movie_player .ytp-chrome-bottom * {
        color: #ffffff !important;
      }
      /* Sleek minimal theme-matched scrollbars */
      * {
        scrollbar-width: thin;
        scrollbar-color: var(--sj-web-border, rgba(255, 255, 255, 0.16)) transparent;
      }
      /* ---------- Native Tablet App Shell Canvas (Home / Subscriptions / History / Search) ---------- */
      html.subjump-app-shell,
      html.subjump-app-shell body,
      html.subjump-app-shell ytd-app,
      html.subjump-app-shell ytd-page-manager {
        --ytd-masthead-height: 0px !important;
        --ytd-toolbar-height: 0px !important;
        --ytd-mini-guide-width: 0px !important;
      }
      html.subjump-app-shell #masthead-container,
      html.subjump-app-shell ytd-masthead,
      html.subjump-app-shell ytd-mini-guide-renderer,
      html.subjump-app-shell tp-yt-app-drawer,
      html.subjump-app-shell #guide,
      html.subjump-app-shell #frosted-glass,
      html.subjump-app-shell ytd-video-preview,
      html.subjump-app-shell #video-preview,
      html.subjump-app-shell #mouseover-overlay,
      html.subjump-app-shell ytd-thumbnail-overlay-toggle-button-renderer {
        display: none !important;
      }
      html.subjump-app-shell ytd-page-manager,
      html.subjump-app-shell ytd-app[mini-guide-visible] ytd-page-manager,
      html.subjump-app-shell ytd-app[guide-persistent-and-visible] ytd-page-manager {
        margin-top: 0 !important;
        margin-left: 0 !important;
      }
      /* Never flash raw desktop watch comments/recommendations underneath Home App Shell during SPA exit */
      html.subjump-app-shell ytd-watch-flexy,
      html.subjump-app-shell ytd-watch-grid {
        opacity: 0 !important;
        pointer-events: none !important;
      }
      html.subjump-app-shell ytd-feed-filter-chip-bar-renderer {
        height: 52px !important;
        max-height: 52px !important;
      }
      html.subjump-app-shell ytd-feed-filter-chip-bar-renderer #chips-wrapper {
        position: sticky !important;
        top: 0 !important;
        height: 52px !important;
        background: var(--sj-web-canvas, #121211) !important;
        border-bottom: none !important;
        z-index: 20 !important;
      }
      html.subjump-app-shell ytd-browse,
      html.subjump-app-shell ytd-two-column-browse-results-renderer,
      html.subjump-app-shell ytd-rich-grid-renderer {
        max-width: 100% !important;
        width: 100% !important;
      }
      html.subjump-app-shell ytd-rich-grid-renderer #header {
        margin-top: 0 !important;
        padding: 0 18px !important;
        min-height: 52px !important;
      }
      html.subjump-app-shell ytd-browse #contents,
      html.subjump-app-shell ytd-rich-grid-renderer #contents {
        padding: 14px 18px 36px 18px !important;
        margin-top: 0 !important;
      }
      html.subjump-app-shell ytd-thumbnail a#thumbnail,
      html.subjump-app-shell yt-thumbnail-view-model {
        border-radius: 10px !important;
        overflow: hidden !important;
      }
      html.subjump-app-shell ytd-rich-item-renderer {
        margin-bottom: 24px !important;
      }
      /* Clean up top masthead clutter on tablet (fast O(1) selectors, zero :has() reflow cost) */
      #voice-search-button,
      ytd-masthead #country-code,
      /* Hide distracting desktop hover video preview player */
      ytd-video-preview,
      #video-preview,
      /* Hide all Shorts shelves, cards, and navigation entries */
      ytd-reel-shelf-renderer,
      ytd-rich-shelf-renderer[is-shorts],
      ytm-shorts-lockup-view-model,
      ytm-shorts-lockup-view-model-v2,
      ytd-mini-guide-entry-renderer[aria-label="Shorts"],
      yt-tab-shape[tab-title="Shorts"],
      /* Hide ads, promo banners, upsell modals & merch shelves */
      ytd-ad-slot-renderer,
      ytd-in-feed-ad-layout-renderer,
      ytd-banner-promo-renderer,
      ytd-statement-banner-renderer,
      ytd-brand-video-shelf-renderer,
      ytd-merch-shelf-renderer,
      ytd-primetime-promo-renderer,
      ytd-promoted-sparkles-web-renderer,
      ytd-display-ad-renderer,
      #masthead-ad,
      #player-ads,
      ytd-mealbar-promo-renderer,
      yt-upsell-dialog-renderer,
      ytd-miniplayer,
      ytd-guide-renderer #footer {
        display: none !important;
      }
      /* Keep hold feedback away from both subtitle rows */
      #subjump-speed-pill {
        position: absolute !important;
        right: 10px !important;
        top: 10px !important;
        transform: translate3d(0, -6px, 0) scale(0.92) !important;
        padding: 4px 9px !important;
        border-radius: 999px !important;
        background: rgba(9, 9, 11, 0.86) !important;
        border: 1px solid rgba(255, 255, 255, 0.22) !important;
        color: #fafafa !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        font-size: 12px !important;
        font-weight: 600 !important;
        letter-spacing: 0.2px !important;
        pointer-events: none !important;
        z-index: 70 !important;
        opacity: 0 !important;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.48) !important;
        transition: opacity 140ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1) !important;
      }
      #subjump-speed-pill.is-visible {
        opacity: 1 !important;
        transform: translate3d(0, 0, 0) scale(1) !important;
      }
      /* Minimalist centered Play/Pause feedback badge on double-tap */
      #subjump-tap-feedback {
        position: absolute !important;
        left: 50% !important;
        top: 50% !important;
        transform: translate(-50%, -50%) scale(0.86) !important;
        width: 64px !important;
        height: 64px !important;
        border-radius: 999px !important;
        background: rgba(9, 9, 11, 0.78) !important;
        border: 1px solid rgba(255, 255, 255, 0.22) !important;
        color: #fafafa !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        pointer-events: none !important;
        z-index: 68 !important;
        opacity: 0 !important;
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45) !important;
      }
      #subjump-tap-feedback.is-showing {
        animation: sj-tap-pop 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards !important;
      }
      @keyframes sj-tap-pop {
        0% { opacity: 0; transform: translate(-50%, -50%) scale(0.76); }
        25% { opacity: 1; transform: translate(-50%, -50%) scale(1.0); }
        70% { opacity: 0.92; transform: translate(-50%, -50%) scale(1.03); }
        100% { opacity: 0; transform: translate(-50%, -50%) scale(1.12); }
      }
      /* Hide distracting in-video end-screen cards & channel watermarks */
      #movie_player .ytp-ce-element,
      #movie_player .ytp-cards-teaser,
      #movie_player .iv-branding,
      #movie_player .ytp-paid-content-overlay,
      #movie_player .ytp-suggested-action {
        display: none !important;
      }

      /* ---------- Study Split Mode (Left 62% Clean Player) ---------- */
      html.subjump-study-mode,
      html.subjump-study-mode body,
      html.subjump-study-mode ytd-app,
      html.subjump-study-mode ytd-page-manager,
      html.subjump-study-mode #page-manager,
      html.subjump-study-mode ytd-watch-flexy,
      html.subjump-study-mode ytd-watch-grid {
        --ytd-masthead-height: 0px !important;
        --ytd-toolbar-height: 0px !important;
        --ytd-mini-guide-width: 0px !important;
      }
      html.subjump-study-mode,
      html.subjump-study-mode body {
        overflow: hidden !important;
        width: 100% !important;
        height: 100% !important;
        background: #000 !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      html.subjump-study-mode #masthead-container,
      html.subjump-study-mode ytd-masthead,
      html.subjump-study-mode ytd-mini-guide-renderer,
      html.subjump-study-mode tp-yt-app-drawer,
      html.subjump-study-mode #secondary,
      html.subjump-study-mode #below,
      html.subjump-study-mode ytd-watch-metadata,
      html.subjump-study-mode ytd-comments,
      html.subjump-study-mode #cinematics,
      html.subjump-study-mode #cinematics-container,
      html.subjump-study-mode #player-cinematics,
      html.subjump-study-mode ytd-watch-flexy #cinematics,
      html.subjump-study-mode ytd-watch-grid #cinematics,
      html.subjump-study-mode #watch-page-skeleton,
      html.subjump-study-mode .watch-skeleton,
      html.subjump-study-mode #home-page-skeleton {
        display: none !important;
      }
      /* Neutralize masthead margin-top & any transform/contain/filter fixed-position containing blocks on player ancestors */
      html.subjump-study-mode ytd-app,
      html.subjump-study-mode ytd-app #content,
      html.subjump-study-mode ytd-page-manager,
      html.subjump-study-mode #page-manager,
      html.subjump-study-mode ytd-watch-flexy,
      html.subjump-study-mode ytd-watch-grid,
      html.subjump-study-mode #columns,
      html.subjump-study-mode #primary,
      html.subjump-study-mode #primary-inner,
      html.subjump-study-mode #player,
      html.subjump-study-mode #full-bleed-container,
      html.subjump-study-mode #player-full-bleed-container,
      html.subjump-study-mode #player-container-outer,
      html.subjump-study-mode #player-container-inner,
      html.subjump-study-mode #player-container,
      html.subjump-study-mode ytd-player,
      html.subjump-study-mode #ytd-player,
      html.subjump-study-mode #ytd-player > #container,
      html.subjump-study-mode [data-sj-player-ancestor="1"] {
        margin: 0 !important;
        padding: 0 !important;
        top: 0 !important;
        left: 0 !important;
        transform: none !important;
        filter: none !important;
        backdrop-filter: none !important;
        perspective: none !important;
        contain: none !important;
        content-visibility: visible !important;
        will-change: auto !important;
        clip-path: none !important;
        mask: none !important;
        border-radius: 0 !important;
        min-width: 0 !important;
      }
      html.subjump-study-mode #movie_player {
        position: fixed !important;
        inset: 0 !important;
        top: 0 !important;
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        width: 100% !important;
        height: 100% !important;
        max-width: 100% !important;
        max-height: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border-radius: 0 !important;
        transform: none !important;
        z-index: 2147483000 !important;
        background: #000 !important;
      }
      html.subjump-study-mode #movie_player .html5-video-container {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
      }
      html.subjump-study-mode #movie_player video.html5-main-video {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        left: 0 !important;
        top: 0 !important;
        object-fit: contain !important;
        object-position: center var(--sj-video-pos-y, 33.33%) !important;
        background: #000 !important;
      }
      html.subjump-study-mode #movie_player.ytp-fullscreen video.html5-main-video,
      html.subjump-study-mode:fullscreen #movie_player video.html5-main-video {
        object-position: center center !important;
      }
      html.subjump-study-mode #movie_player .ytp-cued-thumbnail-overlay-image {
        background-size: contain !important;
        background-repeat: no-repeat !important;
        background-position: center var(--sj-video-pos-y, 33.33%) !important;
      }
      html.subjump-study-mode #movie_player .ytp-chrome-top,
      html.subjump-study-mode #movie_player .ytp-gradient-top,
      html.subjump-study-mode #movie_player .ytp-bezel,
      html.subjump-study-mode #movie_player .ytp-bezel-text-wrapper,
      html.subjump-study-mode #movie_player .ytp-doubletap-ui-legacy,
      html.subjump-study-mode #movie_player .ytp-doubletap-ui {
        display: none !important;
      }
      /* The dock owns playback in the split layout. Retain volume, settings and fullscreen. */
      html.subjump-study-mode:not(:fullscreen) #movie_player:not(.ytp-fullscreen) :is(
        .ytp-play-button, .ytp-large-play-button, .ytp-play-button-overlay,
        .ytp-touch-response, .ytp-speedmaster-overlay, .ytp-speedmaster-user-edu
      ) {
        display: none !important;
      }
      html.subjump-study-mode #movie_player .ytp-chrome-bottom {
        width: calc(100% - 24px) !important;
        left: 12px !important;
      }
      html.subjump-hide-native-captions .ytp-caption-window-container,
      html.subjump-hide-native-captions .caption-window {
        opacity: 0 !important;
        pointer-events: none !important;
      }

      /* ---------- In-Player Bilingual Subtitle Overlay (Desktop Overlay.tsx parity) ---------- */
      #subjump-player-overlay {
        position: absolute !important;
        left: 50% !important;
        bottom: 64px !important;
        transform: translate3d(-50%, 0, 0) !important;
        width: max-content !important;
        max-width: min(94%, 960px) !important;
        z-index: 62 !important;
        pointer-events: none !important;
        text-align: center !important;
        box-sizing: border-box !important;
        contain: layout style !important;
        will-change: transform !important;
        transition:
          bottom 200ms cubic-bezier(0.22, 1, 0.36, 1),
          background 150ms ease,
          padding 150ms ease,
          border-radius 150ms ease !important;
      }
      #movie_player.ytp-autohide #subjump-player-overlay {
        bottom: 24px !important;
      }
      #subjump-player-overlay.subjump-overlay-hidden {
        display: none !important;
      }
      /* GPU-friendly theme-coupled frosted glass: zero real-time blur cost at 120Hz playback; real blur activates when paused */
      #subjump-player-overlay[data-bg="frosted"] {
        background: var(--sj-ov-bg, linear-gradient(180deg, rgba(24, 24, 29, 0.84), rgba(11, 11, 14, 0.88))) !important;
        padding: 9px 18px !important;
        border-radius: var(--sj-ov-radius, 12px) !important;
        border: 1px solid var(--sj-ov-border, rgba(255, 255, 255, 0.16)) !important;
        box-shadow: var(--sj-ov-glow, 0 6px 20px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.12)) !important;
      }
      #movie_player.paused-mode #subjump-player-overlay[data-bg="frosted"] {
        background: var(--sj-ov-bg, rgba(12, 12, 15, 0.72)) !important;
        backdrop-filter: blur(10px) saturate(135%) !important;
        -webkit-backdrop-filter: blur(10px) saturate(135%) !important;
      }
      #subjump-player-overlay[data-bg="soft-pill"] {
        background: rgba(9, 9, 11, 0.82) !important;
        padding: 9px 18px !important;
        border-radius: var(--sj-ov-radius, 10px) !important;
        border: 1px solid var(--sj-ov-border, rgba(255, 255, 255, 0.10)) !important;
      }
      #subjump-player-overlay[data-bg="gradient"] {
        background: linear-gradient(
          90deg,
          transparent,
          rgba(9, 9, 11, 0.72) 14%,
          rgba(9, 9, 11, 0.72) 86%,
          transparent
        ) !important;
        padding: 9px 28px !important;
      }
      #subjump-player-overlay[data-bg="transparent"] {
        background: transparent !important;
        padding: 4px 10px !important;
      }
      #subjump-player-overlay .subjump-ov-inner {
        display: flex !important;
        flex-direction: column !important;
        align-items: center !important;
        gap: 4px !important;
      }
      #subjump-player-overlay .subjump-ov-en {
        color: #FAFAFA !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        font-size: var(--sj-ov-en-size, 20px) !important;
        font-weight: 600 !important;
        line-height: 1.34 !important;
        width: fit-content !important;
        max-width: 100% !important;
        align-self: center !important;
        text-align: left !important;
        text-wrap: wrap !important;
        word-break: break-word !important;
        text-shadow:
          0 0 2px rgba(0, 0, 0, 0.95),
          0 1px 4px rgba(0, 0, 0, 0.88) !important;
      }
      #subjump-player-overlay .subjump-ov-zh.is-balanced {
        text-wrap: balance !important;
      }
      #subjump-player-overlay .sj-ov-word {
        display: inline !important;
        padding: 0 1.5px !important;
        border-radius: 4px !important;
        pointer-events: auto !important;
        cursor: pointer !important;
        transition: color 100ms ease, background-color 100ms ease, box-shadow 100ms ease !important;
      }
      #subjump-player-overlay .sj-ov-word.is-upcoming {
        color: rgba(255, 255, 255, 0.56) !important;
      }
      #subjump-player-overlay .sj-ov-word.is-past {
        color: rgba(255, 255, 255, 0.96) !important;
      }
      #subjump-player-overlay .sj-ov-word.is-active {
        color: #FFFFFF !important;
        background: var(--sj-ov-word-bg, rgba(255, 255, 255, 0.22)) !important;
        box-shadow: inset 0 -2px 0 var(--sj-ov-word-line, rgba(255, 255, 255, 0.88)) !important;
      }
      #subjump-player-overlay .sj-ov-word:active {
        background: rgba(255, 255, 255, 0.36) !important;
      }
      #subjump-player-overlay .subjump-ov-zh {
        color: rgba(228, 228, 231, 0.92) !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        font-size: var(--sj-ov-zh-size, 15.5px) !important;
        font-weight: 400 !important;
        line-height: 1.34 !important;
        width: 100% !important;
        text-align: center !important;
        text-wrap: wrap !important;
        word-break: break-word !important;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85) !important;
        transition: filter 160ms ease !important;
      }
      #subjump-player-overlay .subjump-ov-zh:empty {
        display: none !important;
      }
      #subjump-player-overlay .subjump-ov-zh.is-blurred {
        filter: blur(5.5px) !important;
        pointer-events: auto !important;
        cursor: pointer !important;
        user-select: none !important;
      }
      #subjump-player-overlay .subjump-ov-zh.is-blurred.is-peek {
        filter: blur(0) !important;
      }
    `;
    (document.head ?? document.documentElement).appendChild(style);
  }

  interface OverlayLineMetrics {
    lineCount: number;
    maxLineWidth: number;
  }

  function measureOverlayLines(el: HTMLElement | null): OverlayLineMetrics {
    if (!el || !el.textContent?.trim() || typeof document.createRange !== 'function') {
      return { lineCount: 0, maxLineWidth: 0 };
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines: Array<{ top: number; bottom: number; left: number; right: number }> = [];
    for (const rect of range.getClientRects()) {
      if (rect.width < 0.5 || rect.height < 0.5) continue;
      const midY = (rect.top + rect.bottom) * 0.5;
      let matched: { top: number; bottom: number; left: number; right: number } | undefined;
      for (const line of lines) {
        if (midY >= line.top - 2 && midY <= line.bottom + 2) {
          matched = line;
          break;
        }
      }
      if (matched) {
        matched.top = Math.min(matched.top, rect.top);
        matched.bottom = Math.max(matched.bottom, rect.bottom);
        matched.left = Math.min(matched.left, rect.left);
        matched.right = Math.max(matched.right, rect.right);
      } else {
        lines.push({ top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right });
      }
    }
    let maxLineWidth = 0;
    for (const line of lines) {
      maxLineWidth = Math.max(maxLineWidth, line.right - line.left);
    }
    return { lineCount: lines.length, maxLineWidth };
  }

  const BACKDROP_PAD_X: Record<OverlayBackdrop, number> = {
    frosted: 38,
    'soft-pill': 38,
    gradient: 58,
    transparent: 22,
  };

  let lastBaseOverlaySizePx = -1;

  function computeBaseOverlayFontSize(): number {
    const player = getPlayer();
    const playerH = player?.clientHeight ?? 0;
    // Clamp subtitle size gracefully on shorter portrait split players so bilingual lines stay airy
    const heightCap = playerH > 120 ? Math.max(14, Math.round(playerH * 0.056)) : overlayFontSizePx;
    return Math.min(overlayFontSizePx, heightCap);
  }

  function applyOverlayFontVars(el: HTMLDivElement, enSizePx: number): void {
    el.style.setProperty('--sj-ov-en-size', `${enSizePx}px`);
    el.style.setProperty('--sj-ov-zh-size', `${Math.max(12, Math.round(enSizePx * 0.78))}px`);
  }

  /**
   * Synchronous single-frame overlay layout (eliminates 3-line -> 2-line cue-switch flicker):
   * 1) Immediately clears any previous cue's locked width so measurement uses the full 94% budget.
   * 2) Measures natural wrap lines and gently steps down font size if needed so English stays <= 2 lines.
   * 3) Enables CSS text-wrap: balance ONLY when it preserves <= 2 lines (never forces a 3rd line).
   * 4) Shrink-wraps backdrop with safe margin and verifies lineCount did not increase.
   */
  function layoutOverlaySync(): void {
    if (!overlayEl || !overlayEnEl || !overlayZhEl) return;
    if (overlayEl.classList.contains('subjump-overlay-hidden')) return;

    if (overlayFitRaf) {
      window.cancelAnimationFrame(overlayFitRaf);
      overlayFitRaf = 0;
    }

    overlayEl.style.removeProperty('width');
    overlayEnEl.classList.remove('is-balanced');
    overlayZhEl.classList.remove('is-balanced');

    const baseEnSize = computeBaseOverlayFontSize();
    lastBaseOverlaySizePx = baseEnSize;
    let effectiveEnSize = baseEnSize;
    applyOverlayFontVars(overlayEl, effectiveEnSize);

    const naturalRect = overlayEl.getBoundingClientRect();
    if (naturalRect.width <= 0) return;

    let enMetrics = measureOverlayLines(overlayEnEl);
    const minEnSize = Math.max(13, Math.round(baseEnSize * 0.74));
    while (enMetrics.lineCount > 2 && effectiveEnSize > minEnSize) {
      effectiveEnSize -= 1;
      applyOverlayFontVars(overlayEl, effectiveEnSize);
      enMetrics = measureOverlayLines(overlayEnEl);
    }

    // Keep English natural full-line fill (NO text-wrap: balance) so line 1 fills maximally
    // before wrapping left-aligned onto line 2; only balance centered Chinese translation.
    let zhMetrics = measureOverlayLines(overlayZhEl);
    if (zhMetrics.lineCount === 2) {
      overlayZhEl.classList.add('is-balanced');
      const balancedZh = measureOverlayLines(overlayZhEl);
      if (balancedZh.lineCount <= 2 && balancedZh.maxLineWidth > 0) {
        zhMetrics = balancedZh;
      } else {
        overlayZhEl.classList.remove('is-balanced');
      }
    }

    const maxLine = Math.max(enMetrics.maxLineWidth, zhMetrics.maxLineWidth);
    if (maxLine <= 0) return;
    const padX = BACKDROP_PAD_X[overlayBackdrop] ?? 38;
    const targetWidth = Math.ceil(maxLine + padX) + 8;
    if (naturalRect.width - targetWidth > 8) {
      const clamped = Math.min(naturalRect.width, targetWidth);
      overlayEl.style.setProperty('width', `${clamped}px`, 'important');
      const verifyEn = measureOverlayLines(overlayEnEl);
      const verifyZh = measureOverlayLines(overlayZhEl);
      if (verifyEn.lineCount > enMetrics.lineCount || verifyZh.lineCount > zhMetrics.lineCount) {
        overlayEl.style.removeProperty('width');
      }
    }
  }

  function scheduleFitOverlayWidth(): void {
    if (overlayFitRaf) return;
    overlayFitRaf = window.requestAnimationFrame(() => {
      overlayFitRaf = 0;
      layoutOverlaySync();
    });
  }

  function ensurePlayerOverlay(): HTMLDivElement | null {
    const player = getPlayer();
    if (!player) return null;
    if (typeof ResizeObserver === 'function' && player !== observedPlayerEl) {
      overlayResizeObserver?.disconnect();
      overlayResizeObserver = new ResizeObserver(() => scheduleFitOverlayWidth());
      overlayResizeObserver.observe(player);
      observedPlayerEl = player;
    }
    if (overlayEl && overlayEl.parentElement === player) {
      return overlayEl;
    }
    const existing = player.querySelector('#subjump-player-overlay') as HTMLDivElement | null;
    if (existing) {
      existing.remove();
    }
    const el = document.createElement('div');
    el.id = 'subjump-player-overlay';
    el.className = 'subjump-overlay-hidden';
    el.dataset.bg = overlayBackdrop;
    lastBaseOverlaySizePx = computeBaseOverlayFontSize();
    applyOverlayFontVars(el, lastBaseOverlaySizePx);
    lastOverlayBackdrop = overlayBackdrop;
    lastOverlayFontSizePx = overlayFontSizePx;
    lastOverlayBlurred = null;

    const inner = document.createElement('div');
    inner.className = 'subjump-ov-inner';

    const enEl = document.createElement('div');
    enEl.className = 'subjump-ov-en';
    enEl.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement | null)?.closest('.sj-ov-word') as HTMLElement | null;
      const word = target?.dataset.word;
      if (!word) return;
      event.preventDefault();
      event.stopPropagation();
      emit('wordTapped', {
        word,
        cueIndex: lastActiveCueIndex,
      });
    });

    const zhEl = document.createElement('div');
    zhEl.className = 'subjump-ov-zh';
    zhEl.addEventListener('click', (event) => {
      if (!zhEl.classList.contains('is-blurred')) return;
      event.preventDefault();
      event.stopPropagation();
      zhEl.classList.toggle('is-peek');
    });

    inner.appendChild(enEl);
    inner.appendChild(zhEl);
    el.appendChild(inner);
    player.appendChild(el);
    overlayEl = el;
    overlayInnerEl = inner;
    overlayEnEl = enEl;
    overlayZhEl = zhEl;
    overlayWordSpans = [];
    lastOverlayCueIdx = -1;
    lastOverlayVisible = false;
    return el;
  }

  function applyOverlayWordStates(activeWordIdx: number, passedCount: number): void {
    if (overlayWordSpans.length === 0) return;
    for (let i = 0; i < overlayWordSpans.length; i += 1) {
      const span = overlayWordSpans[i]!;
      const want =
        i === activeWordIdx
          ? 'sj-ov-word is-active'
          : i < passedCount
            ? 'sj-ov-word is-past'
            : 'sj-ov-word is-upcoming';
      if (span.className !== want) {
        span.className = want;
      }
    }
  }

  function renderOverlayCueContent(cue: Cue): void {
    if (!overlayEnEl) return;
    overlayEnEl.textContent = '';
    overlayWordSpans = [];

    if (cue.words && cue.words.length > 0) {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < cue.words.length; i += 1) {
        const w = cue.words[i]!;
        if (i > 0 && w.spaceBefore) {
          frag.appendChild(document.createTextNode(' '));
        }
        const span = document.createElement('span');
        span.className = 'sj-ov-word is-upcoming';
        const parsed = extractWordToken(w.text);
        if (parsed) {
          span.dataset.word = parsed.word;
        }
        span.textContent = w.text;
        overlayWordSpans.push(span);
        frag.appendChild(span);
      }
      overlayEnEl.appendChild(frag);
    } else {
      const frag = document.createDocumentFragment();
      for (const seg of tokenizeSubtitleText(cue.text)) {
        if (seg.word) {
          const span = document.createElement('span');
          span.className = 'sj-ov-word';
          span.dataset.word = seg.word;
          span.textContent = seg.text;
          frag.appendChild(span);
        } else {
          frag.appendChild(document.createTextNode(seg.text));
        }
      }
      overlayEnEl.appendChild(frag);
    }
  }

  function updatePlayerOverlay(
    activeIdx: number,
    activeWordIdx: number,
    passedCount: number,
    ad: boolean,
  ): void {
    const el = ensurePlayerOverlay();
    if (!el || !overlayInnerEl || !overlayEnEl || !overlayZhEl) return;

    let styleChanged = false;
    if (lastOverlayBackdrop !== overlayBackdrop) {
      el.dataset.bg = overlayBackdrop;
      lastOverlayBackdrop = overlayBackdrop;
      styleChanged = true;
    }
    const baseSizeNow = computeBaseOverlayFontSize();
    if (lastOverlayFontSizePx !== overlayFontSizePx || baseSizeNow !== lastBaseOverlaySizePx) {
      lastOverlayFontSizePx = overlayFontSizePx;
      lastBaseOverlaySizePx = baseSizeNow;
      applyOverlayFontVars(el, baseSizeNow);
      styleChanged = true;
    }

    if (!isWatchPage || !showVideoOverlay || ad || activeIdx < 0) {
      if (lastOverlayVisible) {
        el.classList.add('subjump-overlay-hidden');
        el.style.removeProperty('width');
        lastOverlayVisible = false;
        lastOverlayCueIdx = -1;
      }
      return;
    }

    const cue = cueIndex.at(activeIdx);
    const en = cue?.text?.trim() ?? '';
    if (!cue || !en) {
      if (lastOverlayVisible) {
        el.classList.add('subjump-overlay-hidden');
        el.style.removeProperty('width');
        lastOverlayVisible = false;
        lastOverlayCueIdx = -1;
      }
      return;
    }

    const zh = showTranslations ? (translationMap.get(activeIdx) ?? '').trim() : '';
    const cueChanged = activeIdx !== lastOverlayCueIdx;
    const zhChanged = zh !== lastOverlayZh;

    if (cueChanged) {
      lastOverlayCueIdx = activeIdx;
      renderOverlayCueContent(cue);
      overlayZhEl.classList.remove('is-peek');
    }

    if (cueChanged || zhChanged) {
      lastOverlayZh = zh;
      overlayZhEl.textContent = zh;
    }

    const wantBlurred = blurOverlayTranslation && zh.length > 0;
    if (lastOverlayBlurred !== wantBlurred) {
      overlayZhEl.classList.toggle('is-blurred', wantBlurred);
      lastOverlayBlurred = wantBlurred;
    }

    if (cue.words && cue.words.length > 0) {
      applyOverlayWordStates(activeWordIdx, passedCount);
    }

    if (!lastOverlayVisible) {
      el.classList.remove('subjump-overlay-hidden');
      lastOverlayVisible = true;
      styleChanged = true;
    }

    // Finalize width & 2-line fit synchronously BEFORE paint & BEFORE starting enter animation
    // so new cues NEVER flash at the previous cue's width or distort measurements via scale().
    if (cueChanged || zhChanged || styleChanged) {
      layoutOverlaySync();
    }

    if (cueChanged && typeof overlayInnerEl.animate === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      overlayEnterAnim?.cancel();
      overlayEnterAnim = overlayInnerEl.animate(
        [
          { opacity: 0.75 },
          { opacity: 1 },
        ],
        {
          duration: 90,
          easing: overlayMotionEasing,
          fill: 'none',
        },
      );
    }
  }

  function markPlayerAncestors(): void {
    const player = getPlayer();
    if (!player) return;
    let node: HTMLElement | null = player.parentElement;
    let guard = 0;
    while (node && node !== document.documentElement && guard < 24) {
      guard += 1;
      if (node !== document.body && node.dataset.sjPlayerAncestor !== '1') {
        node.dataset.sjPlayerAncestor = '1';
      }
      const nextParent = node.parentElement;
      if (nextParent) {
        node = nextParent;
      } else {
        const root = node.getRootNode?.();
        node = root instanceof ShadowRoot && root.host instanceof HTMLElement ? root.host : null;
      }
    }
  }

  function applyDomClasses(): void {
    ensureStudyStyleTag();
    const root = document.documentElement;
    if (!root) return;
    if (themeIsLight) {
      root.removeAttribute('dark');
    } else if (!root.hasAttribute('dark')) {
      root.setAttribute('dark', '');
    }
    root.classList.toggle('subjump-theme-light', themeIsLight);
    const enableStudy = studyMode && isWatchPage;
    const enableRawWatch = isWatchPage && !studyMode;
    const enableAppShell = !isWatchPage && !showWebHeader;
    if (enableStudy) {
      markPlayerAncestors();
    }
    root.classList.toggle('subjump-study-mode', enableStudy);
    root.classList.toggle('subjump-raw-watch', enableRawWatch);
    root.classList.toggle('subjump-app-shell', enableAppShell);
    root.classList.toggle('subjump-show-web-header', !isWatchPage && showWebHeader);
    root.classList.toggle(
      'subjump-hide-native-captions',
      hideNativeCaptions && showVideoOverlay && isWatchPage,
    );
    if (enableStudy) {
      window.scrollTo(0, 0);
    }
    const triggerResize = (): void => {
      try {
        window.dispatchEvent(new Event('resize'));
      } catch {
        // ignore
      }
    };
    triggerResize();
    window.requestAnimationFrame(() => {
      if (studyMode && isWatchPage) {
        markPlayerAncestors();
        window.scrollTo(0, 0);
      }
      triggerResize();
    });
    if (!enableStudy) {
      window.setTimeout(triggerResize, 160);
    }
    updatePlayerOverlay(lastActiveCueIndex, lastActiveWordIndex, lastPassedWordCount, isAdPlaying());
  }

  function getPlayer(): YouTubePlayerElement | null {
    if (cachedPlayer && cachedPlayer.isConnected) return cachedPlayer;
    for (const sel of hotPlayerSelectors) {
      try {
        const el = document.querySelector(sel) as YouTubePlayerElement | null;
        if (el) {
          cachedPlayer = el;
          return el;
        }
      } catch {
        // ignore invalid selector from remote rule
      }
    }
    cachedPlayer = document.getElementById('movie_player') as YouTubePlayerElement | null;
    return cachedPlayer;
  }

  function getVideo(): HTMLVideoElement | null {
    if (isWatchPage) {
      const primary = document.querySelector<HTMLVideoElement>('#movie_player video.html5-main-video');
      if (primary) return primary;
    }
    if (boundVideo && boundVideo.isConnected) return boundVideo;
    for (const sel of hotVideoSelectors) {
      try {
        const v = document.querySelector(sel) as HTMLVideoElement | null;
        if (v) return v;
      } catch {
        // ignore invalid selector
      }
    }
    const player = getPlayer();
    const inPlayer = player?.querySelector('video.html5-main-video') as HTMLVideoElement | null;
    if (inPlayer) return inPlayer;
    return document.querySelector('video') as HTMLVideoElement | null;
  }

  function isAdPlaying(): boolean {
    const player = getPlayer();
    if (!player) return false;
    return player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
  }

  function isClickableVisible(element: HTMLElement): boolean {
    if ((element as HTMLButtonElement).disabled) return false;
    if (element.getAttribute('aria-disabled') === 'true') return false;
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function clickElementLikeUser(element: HTMLElement): void {
    const target = element.closest<HTMLElement>('button, [role="button"]') ?? element;
    const rect = target.getBoundingClientRect();
    const opts: MouseEventInit = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };
    try {
      if (typeof PointerEvent === 'function') {
        target.dispatchEvent(new PointerEvent('pointerdown', opts));
      }
      target.dispatchEvent(new MouseEvent('mousedown', opts));
      if (typeof PointerEvent === 'function') {
        target.dispatchEvent(new PointerEvent('pointerup', opts));
      }
      target.dispatchEvent(new MouseEvent('mouseup', opts));
    } catch {
      // ignore
    }
    target.click();
  }

  /** Desktop-grade ad skipper ported from extension/src/content/youtube-state.ts (zero work when no ad). */
  function trySkipAd(): void {
    if (!autoSkipAds || !isWatchPage) return;
    const player = getPlayer();
    if (!player) return;
    if (!isAdPlaying()) {
      const overlayClose = player.querySelector<HTMLElement>('.ytp-ad-overlay-close-button');
      if (overlayClose && isClickableVisible(overlayClose)) {
        clickElementLikeUser(overlayClose);
      }
      return;
    }
    for (const sel of YOUTUBE_SKIP_SELECTORS) {
      const buttons = player.querySelectorAll<HTMLElement>(sel);
      for (const btn of buttons) {
        if (isClickableVisible(btn)) {
          clickElementLikeUser(btn);
          return;
        }
      }
    }
    const candidates = player.querySelectorAll<HTMLElement>(
      'button, [role="button"], [class*="skip-ad"], [class*="ad-skip"]',
    );
    for (const btn of candidates) {
      if (!isClickableVisible(btn)) continue;
      const label = (btn.getAttribute('aria-label') || btn.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (SKIP_TEXT_RE.test(label)) {
        clickElementLikeUser(btn);
        return;
      }
    }
  }

  function parseRawTracks(input: unknown): RawCaptionTrack[] {
    const obj = input as
      | {
          captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: unknown[] } };
          captionTracks?: unknown[];
        }
      | null;
    const lists = [
      obj?.captions?.playerCaptionsTracklistRenderer?.captionTracks,
      obj?.captionTracks,
    ];
    const out: RawCaptionTrack[] = [];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item && typeof item === 'object') out.push(item as RawCaptionTrack);
      }
    }
    return out;
  }

  function trackUrl(track: RawCaptionTrack): string | undefined {
    if (typeof track.baseUrl === 'string') return track.baseUrl;
    if (typeof track.url === 'string') return track.url;
    return undefined;
  }

  function trackKey(track: RawCaptionTrack): string {
    const language = typeof track.languageCode === 'string' ? track.languageCode : 'unknown';
    const kind = typeof track.kind === 'string' ? track.kind : 'cc';
    const vss = typeof track.vssId === 'string' ? track.vssId : '';
    return `${vss}|${language}|${kind}`;
  }

  function collectTracks(videoId: string): Track[] {
    const player = getPlayer();
    const raw: RawCaptionTrack[] = [];
    try {
      const audioTrack = player?.getAudioTrack?.();
      if (audioTrack?.captionTracks) {
        raw.push(...parseRawTracks({ captionTracks: audioTrack.captionTracks }));
      }
    } catch {
      // ignore
    }
    try {
      const resp = player?.getPlayerResponse?.() as { videoDetails?: { videoId?: string } } | null;
      if (!resp?.videoDetails?.videoId || resp.videoDetails.videoId === videoId) {
        raw.push(...parseRawTracks(resp));
      }
    } catch {
      // ignore
    }
    try {
      const initial = window.ytInitialPlayerResponse as { videoDetails?: { videoId?: string } } | null;
      if (!initial?.videoDetails?.videoId || initial.videoDetails.videoId === videoId) {
        raw.push(...parseRawTracks(initial));
      }
    } catch {
      // ignore
    }

    const merged = new Map<string, RawCaptionTrack>();
    for (const track of raw) {
      if (!track.languageCode) continue;
      const key = trackKey(track);
      const existing = merged.get(key);
      const url = trackUrl(track);
      if (!existing) {
        merged.set(key, { ...track });
        continue;
      }
      const existingUrl = trackUrl(existing);
      const preferNew = Boolean(
        url && (!existingUrl || (!existingUrl.includes('pot=') && url.includes('pot='))),
      );
      if (preferNew) merged.set(key, { ...track });
    }

    for (const entry of hooked) {
      if (entry.videoId && entry.videoId !== videoId) continue;
      const language = entry.language ?? 'unknown';
      const kind = entry.kind ?? 'cc';
      let targetKey: string | null = null;
      for (const [key, track] of merged) {
        if (track.languageCode === language && (track.kind ?? 'cc') === kind) {
          targetKey = key;
          break;
        }
      }
      if (targetKey) {
        const existing = merged.get(targetKey);
        if (existing && !trackUrl(existing)?.includes('pot=')) {
          merged.set(targetKey, { ...existing, baseUrl: entry.url });
        }
      } else {
        merged.set(`hook:${language}:${kind}`, {
          baseUrl: entry.url,
          languageCode: language,
          kind,
          name: { simpleText: language },
          isTranslatable: true,
        });
      }
    }

    return parseYouTubeTracks({ captionTracks: [...merged.values()] });
  }

  function readVideoTitle(videoId: string): string {
    const player = getPlayer();
    try {
      const data = player?.getVideoData?.();
      if (data?.video_id === videoId && data.title) return data.title;
    } catch {
      // ignore
    }
    return document.title.replace(/\s*-\s*YouTube\s*$/, '').trim();
  }

  function readIsLive(): boolean {
    try {
      return getPlayer()?.getVideoData?.()?.isLive === true;
    } catch {
      return false;
    }
  }

  function findHookedEntry(videoId: string, track: Track): HookedCaptionUrl | null {
    const wantKind = track.kind === 'asr' ? 'asr' : undefined;
    const baseLang = track.language.toLowerCase().split('-')[0];
    for (let i = hooked.length - 1; i >= 0; i -= 1) {
      const entry = hooked[i]!;
      if (!entry.body) continue;
      if (entry.videoId && entry.videoId !== videoId) continue;
      if (entry.language === track.language && (entry.kind === wantKind || !wantKind)) return entry;
    }
    for (let i = hooked.length - 1; i >= 0; i -= 1) {
      const entry = hooked[i]!;
      if (!entry.body) continue;
      if (entry.videoId && entry.videoId !== videoId) continue;
      if (entry.language?.toLowerCase().split('-')[0] === baseLang) return entry;
    }
    for (let i = hooked.length - 1; i >= 0; i -= 1) {
      const entry = hooked[i]!;
      if (entry.videoId && entry.videoId !== videoId) continue;
      if (entry.language === track.language && (entry.kind === wantKind || !wantKind)) return entry;
    }
    for (let i = hooked.length - 1; i >= 0; i -= 1) {
      const entry = hooked[i]!;
      if (entry.videoId && entry.videoId !== videoId) continue;
      if (entry.language?.toLowerCase().split('-')[0] === baseLang) return entry;
    }
    return null;
  }

  async function tryFetchCueList(url: string): Promise<Cue[] | null> {
    try {
      const resp = await fetch(url, { credentials: 'include' });
      if (!resp.ok) return null;
      const text = await resp.text();
      return parseDedupedCaptionText(text);
    } catch {
      return null;
    }
  }

  function nudgeYouTubeCaptionsModule(): void {
    try {
      const player = getPlayer();
      player?.loadModule?.('captions');
      const ccBtn = document.querySelector('.ytp-subtitles-button') as HTMLButtonElement | null;
      if (!ccBtn) return;
      const pressed = ccBtn.getAttribute('aria-pressed');
      if (pressed === 'false') {
        clickElementLikeUser(ccBtn);
      } else if (pressed === 'true') {
        clickElementLikeUser(ccBtn);
        window.setTimeout(() => {
          if (ccBtn.getAttribute('aria-pressed') === 'false') {
            clickElementLikeUser(ccBtn);
          }
        }, 200);
      }
    } catch {
      // ignore
    }
  }

  function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  async function fetchTrackCues(videoId: string, track: Track): Promise<Cue[] | null> {
    const tried = new Set<string>();
    const attempt = async (rawUrl: string | null | undefined): Promise<Cue[] | null> => {
      if (!rawUrl) return null;
      const urls = [rawUrl];
      try {
        const norm = normalizeYouTubeTimedTextUrl(rawUrl);
        if (!urls.includes(norm)) urls.push(norm);
      } catch {
        // ignore
      }
      for (const candidate of urls) {
        if (tried.has(candidate)) continue;
        tried.add(candidate);
        const cues = await tryFetchCueList(candidate);
        if (cues) return cues;
      }
      return null;
    };

    sweepPerformanceTimedText();
    const hookedFirst = findHookedEntry(videoId, track);
    if (hookedFirst?.body) {
      const parsed = parseDedupedCaptionText(hookedFirst.body);
      if (parsed) return parsed;
    }
    if (hookedFirst?.url) {
      const cues = await attempt(hookedFirst.url);
      if (cues) return cues;
    }

    const direct = await attempt(track.url);
    if (direct) return direct;

    nudgeYouTubeCaptionsModule();
    for (let retry = 0; retry < 8; retry += 1) {
      await sleep(450);
      if (currentVideoId !== videoId) return null;
      sweepPerformanceTimedText();
      const hookedLater = findHookedEntry(videoId, track);
      if (hookedLater?.body) {
        const parsed = parseDedupedCaptionText(hookedLater.body);
        if (parsed) return parsed;
      }
      if (hookedLater?.url) {
        const cues = await attempt(hookedLater.url);
        if (cues) return cues;
      }
    }
    return null;
  }

  function serializeTracks(list: Track[]): Array<Record<string, unknown>> {
    return list.map((t) => ({
      id: t.id,
      language: t.language,
      label: t.label,
      kind: t.kind,
    }));
  }

  function serializeCues(cues: readonly Cue[]): Array<Record<string, unknown>> {
    return cues.map((c, index) => ({
      index,
      id: c.id,
      start: Number(c.start.toFixed(3)),
      end: Number(c.end.toFixed(3)),
      text: c.text,
      // Single delimiter-joined string stays 100% compatible with GeckoView GeckoBundle (no nested/mixed arrays)
      ...(c.words && c.words.length > 0 ? { wt: c.words.map((w) => w.text).join('\u001f') } : {}),
    }));
  }

  async function loadVideoSubtitles(videoId: string, requestedTrackId?: string): Promise<void> {
    const gen = ++loadGeneration;
    emit('subtitleStatus', {
      videoId,
      status: 'loading',
      message: '正在加载字幕…',
    });

    let collected: Track[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      if (gen !== loadGeneration || currentVideoId !== videoId) return;
      if (readIsLive()) {
        emit('subtitleStatus', {
          videoId,
          status: 'error',
          message: '直播暂不支持字幕跳句',
        });
        return;
      }
      collected = collectTracks(videoId);
      if (collected.length > 0) break;
      await sleep(400);
    }

    if (gen !== loadGeneration || currentVideoId !== videoId) return;

    currentTitle = readVideoTitle(videoId);
    tracks = collected;

    if (tracks.length === 0) {
      cueIndex = new CueIndex([]);
      activeTrackId = null;
      emit('subtitlesLoaded', {
        videoId,
        title: currentTitle,
        tracks: [],
        activeTrackId: null,
        cues: [],
        status: 'empty',
        message: '该视频没有可用字幕',
      });
      return;
    }

    const chosen =
      (requestedTrackId ? tracks.find((t) => t.id === requestedTrackId) : undefined) ??
      pickTrack(tracks, PREFERRED_LANGS) ??
      tracks[0]!;

    activeTrackId = chosen.id;
    const cues = await fetchTrackCues(videoId, chosen);
    if (gen !== loadGeneration || currentVideoId !== videoId) return;

    if (!cues || cues.length === 0) {
      rawDedupedCues = [];
      cueIndex = new CueIndex([]);
      emit('subtitlesLoaded', {
        videoId,
        title: currentTitle,
        tracks: serializeTracks(tracks),
        activeTrackId: chosen.id,
        cues: [],
        status: 'error',
        message: '字幕请求返回空内容，请点击重试或稍后再试',
      });
      return;
    }

    commitLoadedCues(cues, chosen.id, chosen.language);
  }

  function pushPlaybackState(force = false): void {
    const video = getVideo();
    if (!video) return;
    const rawTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const paused = video.paused || video.ended;
    const rate = video.playbackRate || 1;
    const ad = isAdPlaying();

    // Prevent stale pre-seek video.currentTime from flashing the old cue back while MSE decoder is seeking
    let guard = pendingSeekGuard;
    if (guard) {
      const now = Date.now();
      const converged = !video.seeking && Math.abs(rawTime - guard.targetSec) <= 0.85;
      if (converged || now >= guard.until) {
        pendingSeekGuard = null;
        guard = null;
      }
    }
    const time = guard ? guard.targetSec : rawTime;

    if (!paused && !ad && !guard && cueIndex.length > 0) {
      if (loopCue) {
        const startIdx =
          loopCueIndex >= 0 && loopCueIndex < cueIndex.length
            ? loopCueIndex
            : cueIndex.activeOrLastIndex(time);
        const endIdx =
          loopCueEndIndex >= startIdx && loopCueEndIndex < cueIndex.length
            ? loopCueEndIndex
            : startIdx;
        const startCue = startIdx >= 0 ? cueIndex.at(startIdx) : undefined;
        const endCue = endIdx >= 0 ? cueIndex.at(endIdx) : startCue;
        if (startCue && endCue && time >= endCue.end - 0.04) {
          video.currentTime = safeCueSeekTarget(startCue);
          return;
        }
      } else if (autoPause.tick(time)) {
        video.pause();
        autoPause.onPause(true);
      }
    }

    const activeIdx =
      guard && guard.cueIndex >= 0 && guard.cueIndex < cueIndex.length
        ? guard.cueIndex
        : cueIndex.length > 0
          ? cueIndex.highlightIndexAt(time)
          : -1;
    const activeCue = activeIdx >= 0 ? cueIndex.at(activeIdx) : undefined;
    const wp = wordProgressAt(activeCue, time);
    const wholeSecond = Math.floor(time);
    const wordChanged =
      activeIdx !== lastActiveCueIndex ||
      wp.activeIndex !== lastActiveWordIndex ||
      wp.passedCount !== lastPassedWordCount;

    // Overlay config, translations and resize events also update the overlay directly.
    if (force || wordChanged || ad !== lastSentAd || wholeSecond !== lastSentSecond) {
      updatePlayerOverlay(activeIdx, wp.activeIndex, wp.passedCount, ad);
    }
    const metaChanged =
      force ||
      activeIdx !== lastActiveCueIndex ||
      paused !== lastSentPaused ||
      rate !== lastSentRate ||
      ad !== lastSentAd ||
      wholeSecond !== lastSentSecond;

    if (metaChanged) {
      lastActiveCueIndex = activeIdx;
      lastActiveWordIndex = wp.activeIndex;
      lastPassedWordCount = wp.passedCount;
      lastSentPaused = paused;
      lastSentRate = rate;
      lastSentAd = ad;
      lastSentSecond = wholeSecond;
      lastSentTimeMs = performance.now();

      emit('playback', {
        videoId: currentVideoId,
        currentTime: Number(time.toFixed(3)),
        duration: Number(duration.toFixed(2)),
        paused,
        playbackRate: rate,
        activeCueIndex: activeIdx,
        activeWordIndex: wp.activeIndex,
        passedWordCount: wp.passedCount,
        isAd: ad,
      });
    } else if (wordChanged) {
      lastActiveWordIndex = wp.activeIndex;
      lastPassedWordCount = wp.passedCount;
      lastSentTimeMs = performance.now();
      emit('wordProgress', {
        activeCueIndex: activeIdx,
        activeWordIndex: wp.activeIndex,
        passedWordCount: wp.passedCount,
        currentTime: Number(time.toFixed(3)),
      });
    } else if (!paused && !ad) {
      const nowMs = performance.now();
      if (nowMs - lastSentTimeMs >= 48) {
        lastSentTimeMs = nowMs;
        emit('timeTick', {
          currentTime: Number(time.toFixed(3)),
        });
      }
    }
  }

  /** Throttled 30Hz word-level progress loop — runs ONLY while visible & playing on a watch page with cues. */
  function syncRafLoop(): void {
    const video = getVideo();
    const shouldRun = Boolean(
      !document.hidden && isWatchPage && video && !video.paused && cueIndex.length > 0,
    );
    if (shouldRun && !rafId) {
      const tick = (now: number): void => {
        rafId = 0;
        const v = getVideo();
        if (document.hidden || !isWatchPage || !v || v.paused || cueIndex.length === 0) return;
        if (now - lastRafTickAt >= 32) {
          lastRafTickAt = now;
          pushPlaybackState(false);
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    } else if (!shouldRun && rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  let gesturesInstalled = false;
  let lastVideoTapAt = 0;
  let lastVideoTapX = 0;
  let lastVideoTapY = 0;
  let singleTapTimer = 0;
  let touchTracking = false;
  let touchMoved = false;
  let touchStartAt = 0;
  let touchStartX = 0;
  let touchStartY = 0;
  let lastTouchTapHandledAt = 0;
  let holdSpeedTimer = 0;
  let holdSpeedActive = false;
  let holdPrevRate = 1;
  let homeBackDepth = -1;
  let leavingWatchUntil = 0;
  let leavingVideoId: string | null = null;

  function showHoldSpeedPill(rate: number | null): void {
    const player = getPlayer();
    if (!player) return;
    let pill = player.querySelector('#subjump-speed-pill') as HTMLDivElement | null;
    if (rate == null) {
      pill?.classList.remove('is-visible');
      return;
    }
    if (!pill) {
      pill = document.createElement('div');
      pill.id = 'subjump-speed-pill';
      player.appendChild(pill);
    }
    pill.textContent = String(rate) + '×';
    pill.classList.add('is-visible');
  }

  function cancelHoldSpeed(): void {
    if (holdSpeedTimer) {
      window.clearTimeout(holdSpeedTimer);
      holdSpeedTimer = 0;
    }
    if (holdSpeedActive) {
      holdSpeedActive = false;
      const video = getVideo();
      if (video && Number.isFinite(holdPrevRate) && holdPrevRate > 0) {
        video.playbackRate = holdPrevRate;
        autoPause.onRateChange(cueIndex, video.currentTime);
        pushPlaybackState(true);
      }
      showHoldSpeedPill(null);
    }
  }

  function isYouTubeHomePath(): boolean {
    try {
      const u = new URL(location.href);
      return u.hostname.endsWith('youtube.com') && u.pathname === '/';
    } catch {
      return false;
    }
  }

  function showTapFeedback(nowPaused: boolean): void {
    const player = getPlayer();
    if (!player) return;
    let badge = player.querySelector('#subjump-tap-feedback') as HTMLDivElement | null;
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'subjump-tap-feedback';
      player.appendChild(badge);
    }
    badge.innerHTML = nowPaused
      ? '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>'
      : '<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><polygon points="7,4 20,12 7,20"/></svg>';
    badge.classList.remove('is-showing');
    void badge.offsetWidth;
    badge.classList.add('is-showing');
  }

  function isVideoSurfaceTarget(target: EventTarget | null): boolean {
    if (!isWatchPage) return false;
    const player = getPlayer();
    const el = target as HTMLElement | null;
    if (!player || !el || typeof el.closest !== 'function' || !player.contains(el)) {
      return false;
    }
    if (
      el.closest(
        '.ytp-chrome-bottom, .ytp-chrome-top, .ytp-popup, .ytp-settings-menu, .ytp-panel, .ytp-contextmenu, #subjump-player-overlay, .ytp-ad-overlay-container, .ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-button, .ytp-menuitem, button, a, input, [role="slider"]',
      )
    ) {
      return false;
    }
    return true;
  }

  function handleVideoSurfaceTap(clientX: number, clientY: number): void {
    const now = Date.now();
    const dx = clientX - lastVideoTapX;
    const dy = clientY - lastVideoTapY;
    const isDoubleTap =
      lastVideoTapAt > 0 && now - lastVideoTapAt <= 340 && dx * dx + dy * dy <= 140 * 140;

    if (isDoubleTap) {
      if (singleTapTimer) {
        window.clearTimeout(singleTapTimer);
        singleTapTimer = 0;
      }
      lastVideoTapAt = 0;
      const video = getVideo();
      if (video) {
        window.__SUBJUMP_ANDROID__?.togglePlay();
        if (!studyMode || document.fullscreenElement) showTapFeedback(video.paused);
      }
    } else {
      lastVideoTapAt = now;
      lastVideoTapX = clientX;
      lastVideoTapY = clientY;
      if (singleTapTimer) window.clearTimeout(singleTapTimer);
      singleTapTimer = window.setTimeout(() => {
        singleTapTimer = 0;
        const p = getPlayer();
        if (p) p.classList.toggle('ytp-autohide');
      }, 310);
    }
  }

  /**
   * Tablet-friendly document-level capture gesture handler:
   * - Intercepts touchstart/touchend BEFORE YouTube's touch listener can swallow synthetic clicks or seek ±10s.
   * - Double-tap video surface -> toggle Play / Pause with centered feedback badge.
   * - Single-tap video surface -> toggle YouTube player progress bar visibility.
   */
  let ptrInstalled = false;
  let ptrArmed = false;
  let ptrActive = false;
  let ptrRefreshing = false;
  let ptrStartX = 0;
  let ptrStartY = 0;
  let ptrDistance = 0;
  let ptrEl: HTMLDivElement | null = null;
  let ptrResetTimer = 0;

  const PTR_THRESHOLD_PX = 68;
  const PTR_MAX_PULL_PX = 104;

  function getHomeScrollTop(): number {
    return Math.max(
      window.scrollY || 0,
      document.documentElement?.scrollTop || 0,
      document.body?.scrollTop || 0,
    );
  }

  function ensurePtrIndicator(): HTMLDivElement | null {
    if (ptrEl && ptrEl.isConnected) return ptrEl;
    if (!document.body) return null;
    const existing = document.getElementById('subjump-ptr-indicator') as HTMLDivElement | null;
    if (existing) {
      ptrEl = existing;
      return existing;
    }
    const el = document.createElement('div');
    el.id = 'subjump-ptr-indicator';
    el.innerHTML =
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M21 12a9 9 0 1 1-2.64-6.36"/>' +
      '<polyline points="21 3 21 8.5 15.5 8.5"/>' +
      '</svg>';
    document.body.appendChild(el);
    ptrEl = el;
    return el;
  }

  function hidePtrIndicator(): void {
    if (ptrResetTimer) {
      window.clearTimeout(ptrResetTimer);
      ptrResetTimer = 0;
    }
    ptrArmed = false;
    ptrActive = false;
    ptrRefreshing = false;
    ptrDistance = 0;
    if (!ptrEl) return;
    ptrEl.classList.remove('is-pulling', 'is-ready', 'is-refreshing');
    ptrEl.style.setProperty('opacity', '0', 'important');
    ptrEl.style.setProperty('transform', 'translate3d(-50%, -56px, 0) scale(0.86)', 'important');
  }

  function updatePtrVisual(dist: number): void {
    const el = ensurePtrIndicator();
    if (!el) return;
    const progress = Math.min(1, dist / PTR_THRESHOLD_PX);
    const dampedY = Math.min(PTR_MAX_PULL_PX, dist * 0.58) - 24;
    const scale = 0.86 + 0.14 * progress;
    const deg = Math.round(progress * 260);
    el.classList.add('is-pulling');
    el.classList.toggle('is-ready', dist >= PTR_THRESHOLD_PX);
    el.classList.remove('is-refreshing');
    el.style.setProperty('opacity', String(Math.min(1, progress * 1.15).toFixed(2)), 'important');
    el.style.setProperty('transform', `translate3d(-50%, ${Math.round(dampedY)}px, 0) scale(${scale.toFixed(2)})`, 'important');
    const svg = el.querySelector('svg') as SVGElement | null;
    if (svg) svg.style.transform = `rotate(${deg}deg)`;
  }

  function triggerHomePullRefresh(): void {
    const el = ensurePtrIndicator();
    ptrArmed = false;
    ptrActive = false;
    ptrRefreshing = true;
    ptrDistance = 0;
    if (el) {
      el.classList.remove('is-pulling', 'is-ready');
      el.classList.add('is-refreshing');
      el.style.setProperty('opacity', '1', 'important');
      el.style.setProperty('transform', 'translate3d(-50%, 18px, 0) scale(1)', 'important');
      const svg = el.querySelector('svg') as SVGElement | null;
      if (svg) svg.style.transform = '';
    }
    emit('haptic', { style: 'tick' });
    emit('pullRefresh', { path: `${location.pathname}${location.search}` });
    if (ptrResetTimer) window.clearTimeout(ptrResetTimer);
    // Hard safety cap so the refresh indicator can NEVER get stuck on screen
    ptrResetTimer = window.setTimeout(() => {
      hidePtrIndicator();
    }, 1800);
  }

  function installHomePullToRefresh(): void {
    if (ptrInstalled) return;
    ptrInstalled = true;

    let activeMoveBound = false;

    const detachActiveMove = (): void => {
      if (!activeMoveBound) return;
      activeMoveBound = false;
      document.removeEventListener('touchmove', onArmedTouchMove, true);
    };

    const onArmedTouchMove = (e: TouchEvent): void => {
      if (!ptrArmed || ptrRefreshing || isWatchPage || e.touches.length !== 1) {
        detachActiveMove();
        return;
      }
      if (getHomeScrollTop() > 2) {
        if (ptrActive) hidePtrIndicator();
        ptrArmed = false;
        detachActiveMove();
        return;
      }
      const t = e.touches[0]!;
      const dx = t.clientX - ptrStartX;
      const dy = t.clientY - ptrStartY;
      if (!ptrActive) {
        if (dy < -6 || Math.abs(dx) > Math.max(16, dy * 0.9)) {
          // User is scrolling down into feed or swiping chips horizontally: release immediately for 120Hz APZ
          ptrArmed = false;
          detachActiveMove();
          return;
        }
        if (dy > 10 && dy > Math.abs(dx) * 1.35) {
          ptrActive = true;
        } else {
          return;
        }
      }
      if (dy <= 0) {
        hidePtrIndicator();
        detachActiveMove();
        return;
      }
      ptrDistance = dy;
      // Prevent GeckoView APZ from taking over and emitting touchcancel, and block YouTube's broken #refresh handler
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      updatePtrVisual(dy);
    };

    document.addEventListener(
      'touchstart',
      (e) => {
        detachActiveMove();
        if (isWatchPage || ptrRefreshing || e.touches.length !== 1) {
          ptrArmed = false;
          ptrActive = false;
          return;
        }
        const target = e.target as HTMLElement | null;
        if (
          target?.closest(
            'ytd-feed-filter-chip-bar-renderer, #chips-wrapper, input, textarea, [role="dialog"], tp-yt-iron-dropdown, tp-yt-paper-dialog',
          )
        ) {
          ptrArmed = false;
          return;
        }
        if (getHomeScrollTop() > 2) {
          ptrArmed = false;
          return;
        }
        const t = e.touches[0]!;
        ptrArmed = true;
        ptrActive = false;
        ptrStartX = t.clientX;
        ptrStartY = t.clientY;
        ptrDistance = 0;
        activeMoveBound = true;
        document.addEventListener('touchmove', onArmedTouchMove, { capture: true, passive: false });
      },
      { capture: true, passive: true },
    );

    const finishPull = (cancelled: boolean, e?: Event) => {
      detachActiveMove();
      if (!ptrArmed && !ptrActive) return;
      const wasActive = ptrActive;
      const dist = ptrDistance;
      ptrArmed = false;
      ptrActive = false;
      ptrDistance = 0;
      if (!wasActive) return;
      if (e) e.stopImmediatePropagation();
      if (!cancelled && !isWatchPage && dist >= PTR_THRESHOLD_PX) {
        triggerHomePullRefresh();
      } else {
        hidePtrIndicator();
      }
    };

    document.addEventListener('touchend', (e) => finishPull(false, e), { capture: true, passive: true });
    document.addEventListener('touchcancel', (e) => finishPull(true, e), { capture: true, passive: true });
    window.addEventListener(
      'scroll',
      () => {
        if (ptrActive && getHomeScrollTop() > 4) {
          detachActiveMove();
          hidePtrIndicator();
        }
      },
      { passive: true },
    );
  }

  function installPlayerGestures(): void {
    installHomePullToRefresh();
    if (gesturesInstalled) return;
    gesturesInstalled = true;

    document.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1 || !isVideoSurfaceTarget(e.target)) {
          touchTracking = false;
          cancelHoldSpeed();
          return;
        }
        const t = e.touches[0]!;
        touchTracking = true;
        touchMoved = false;
        touchStartAt = Date.now();
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        if (holdSpeedTimer) {
          window.clearTimeout(holdSpeedTimer);
          holdSpeedTimer = 0;
        }
        // Long-press (>380ms) on playing video -> temporary 2.0x boost, restored immediately on release
        holdSpeedTimer = window.setTimeout(() => {
          holdSpeedTimer = 0;
          if (!touchTracking || touchMoved) return;
          const video = getVideo();
          if (!video || video.paused) return;
          if (singleTapTimer) {
            window.clearTimeout(singleTapTimer);
            singleTapTimer = 0;
          }
          holdPrevRate = video.playbackRate || 1;
          const boost = holdPrevRate < 2.0 ? 2.0 : Math.min(3.0, Number((holdPrevRate + 0.5).toFixed(2)));
          video.playbackRate = boost;
          holdSpeedActive = true;
          autoPause.onRateChange(cueIndex, video.currentTime);
          showHoldSpeedPill(boost);
          emit('haptic', { style: 'tick' });
          pushPlaybackState(true);
        }, 380);
        // Prevent YouTube's player from starting hold-2x or double-tap-seek timers,
        // while keeping passive:true so page vertical scrolling still works in non-study mode.
        e.stopImmediatePropagation();
      },
      { capture: true, passive: true },
    );

    document.addEventListener(
      'touchmove',
      (e) => {
        if (!touchTracking || e.touches.length !== 1) return;
        const t = e.touches[0]!;
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;
        if (dx * dx + dy * dy > 24 * 24) {
          touchMoved = true;
          if (holdSpeedTimer) {
            window.clearTimeout(holdSpeedTimer);
            holdSpeedTimer = 0;
          }
        }
      },
      { capture: true, passive: true },
    );

    document.addEventListener(
      'touchend',
      (e) => {
        if (holdSpeedTimer) {
          window.clearTimeout(holdSpeedTimer);
          holdSpeedTimer = 0;
        }
        if (holdSpeedActive) {
          touchTracking = false;
          cancelHoldSpeed();
          e.preventDefault();
          e.stopImmediatePropagation();
          lastTouchTapHandledAt = Date.now();
          return;
        }
        if (!touchTracking) return;
        touchTracking = false;
        if (touchMoved || Date.now() - touchStartAt > 370 || e.changedTouches.length !== 1) {
          return;
        }
        const t = e.changedTouches[0]!;
        e.preventDefault();
        e.stopImmediatePropagation();
        lastTouchTapHandledAt = Date.now();
        handleVideoSurfaceTap(t.clientX, t.clientY);
      },
      { capture: true, passive: false },
    );

    document.addEventListener(
      'touchcancel',
      () => {
        touchTracking = false;
        cancelHoldSpeed();
      },
      { capture: true, passive: true },
    );

    // Block YouTube's own pointer/mouse tap handlers on the bare video surface so they never fight
    // our single-tap / double-tap handler (e.g. toggling play twice or opening fullscreen).
    for (const evt of ['pointerdown', 'pointerup', 'mousedown', 'mouseup'] as const) {
      document.addEventListener(
        evt,
        (e) => {
          if (!isVideoSurfaceTarget(e.target)) return;
          e.stopImmediatePropagation();
        },
        { capture: true, passive: true },
      );
    }

    document.addEventListener(
      'dblclick',
      (e) => {
        if (!isVideoSurfaceTarget(e.target)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );

    document.addEventListener(
      'click',
      (e) => {
        if (!isVideoSurfaceTarget(e.target)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        // Ignore delayed synthetic click if touch already handled this tap
        if (Date.now() - lastTouchTapHandledAt < 650) return;
        handleVideoSurfaceTap(e.clientX, e.clientY);
      },
      true,
    );
  }

  let readyFor: string | null = null;
  function reportFrameReady(video: HTMLVideoElement): void {
    const id = currentVideoId;
    if (!isWatchPage || !id || readyFor === id || video !== getVideo() ||
        !video.isConnected || !video.videoWidth || video.readyState < 2 || video.seeking) return;
    const player = getPlayer();
    if (!player?.contains(video)) return;
    const actual = player.getVideoData?.()?.video_id;
    if (actual && actual !== id && !isAdPlaying()) return;
    readyFor = id;
    window.requestAnimationFrame(() => {
      if (currentVideoId !== id || !isWatchPage) return;
      if (video !== getVideo() || video.readyState < 2) {
        readyFor = null;
        return;
      }
      pushPlaybackState(true);
      emit('watchReady', { videoId: id });
    });
  }

  function bindVideoElement(): void {
    installPlayerGestures();
    const video = getVideo();
    if (!video) return;
    if (video === boundVideo) {
      reportFrameReady(video);
      return;
    }
    boundVideo = video;
    for (const event of ['loadeddata', 'playing', 'canplay', 'seeked', 'ended', 'emptied']) {
      video.addEventListener(event, () => {
        if (!isWatchPage || getVideo() !== video) return;
        reportFrameReady(video);
        pushPlaybackState(true);
        syncRafLoop();
      });
    }

    video.addEventListener('play', () => {
      autoPause.onPlay(cueIndex, video.currentTime);
      pushPlaybackState(true);
      syncRafLoop();
    });
    video.addEventListener('pause', () => {
      autoPause.onPause(false);
      pushPlaybackState(true);
      syncRafLoop();
    });
    video.addEventListener('ratechange', () => {
      autoPause.onRateChange(cueIndex, video.currentTime);
      pushPlaybackState(true);
    });
    video.addEventListener('seeked', () => {
      if (pendingSeekGuard && Math.abs(video.currentTime - pendingSeekGuard.targetSec) <= 0.85) {
        pendingSeekGuard = null;
      }
      autoPause.onSeek(cueIndex, video.currentTime);
      pushPlaybackState(true);
    });
    video.addEventListener('timeupdate', () => {
      if (!rafId) pushPlaybackState(false);
    });
    if (isWatchPage) {
      if (studyMode) markPlayerAncestors();
      reportFrameReady(video);
      pushPlaybackState(true);
    }
    syncRafLoop();
  }

  function handleRouteChange(force = false): void {
    if (redirectShortsIfNeeded()) return;

    const href = location.href;
    const watch = checkIsWatchPage();
    const videoId = watch ? currentVideoIdFromUrl() : null;
    if (!force && watch && Date.now() < leavingWatchUntil && videoId === leavingVideoId) {
      return;
    }
    if (!watch || videoId !== leavingVideoId) {
      leavingWatchUntil = 0;
      leavingVideoId = null;
    }

    const urlChanged = href !== currentUrl;
    const videoChanged = videoId !== currentVideoId;
    const watchChanged = watch !== isWatchPage;

    if (!force && !urlChanged && !videoChanged && !watchChanged) return;

    const wasWatch = isWatchPage;
    currentUrl = href;
    isWatchPage = watch;
    if (!isYouTubeHomePath()) homeFeed.reset();
    if (isYouTubeHomePath()) {
      homeBackDepth = 0;
    }

    if (wasWatch && !watch) {
      // Stop decoding immediately when leaving a watch page so Home feed renders smoothly
      try {
        getVideo()?.pause();
      } catch {
        // ignore
      }
    }

    applyDomClasses();
    if (!watch || !studyMode) {
      sweepPageClutter();
    }

    if (!watch || !videoId) {
      cancelHoldSpeed();
      hidePtrIndicator();
      currentVideoId = null;
      currentTitle = '';
      tracks = [];
      activeTrackId = null;
      rawDedupedCues = [];
      cueIndex = new CueIndex([]);
      translationMap.clear();
      lastActiveCueIndex = -1;
      lastActiveWordIndex = -1;
      lastPassedWordCount = 0;
      lastOverlayCueIdx = -1;
      lastOverlayZh = '';
      updatePlayerOverlay(-1, -1, 0, false);
      autoPause.reset();
      loopCue = false;
      loopCueIndex = -1;
      syncRafLoop();
      emit('pageState', {
        url: href,
        path: `${location.pathname}${location.search}`,
        isWatchPage: false,
        videoId: null,
        title: document.title,
      });
      return;
    }

    if (videoChanged || force) {
      cancelHoldSpeed();
      hidePtrIndicator();
      currentVideoId = videoId;
      currentTitle = readVideoTitle(videoId);
      tracks = [];
      activeTrackId = null;
      rawDedupedCues = [];
      cueIndex = new CueIndex([]);
      translationMap.clear();
      lastActiveCueIndex = -1;
      lastActiveWordIndex = -1;
      lastPassedWordCount = 0;
      lastOverlayCueIdx = -1;
      lastOverlayZh = '';
      updatePlayerOverlay(-1, -1, 0, false);
      autoPause.reset();
      loopCue = false;
      loopCueIndex = -1;
      syncRafLoop();
      emit('pageState', {
        url: href,
        path: `${location.pathname}${location.search}`,
        isWatchPage: true,
        videoId,
        title: currentTitle,
      });
      readyFor = null;
      bindVideoElement();
      pushPlaybackState(true);
      void loadVideoSubtitles(videoId);
    } else {
      emit('pageState', {
        url: href,
        path: `${location.pathname}${location.search}`,
        isWatchPage: true,
        videoId,
        title: readVideoTitle(videoId),
      });
    }
  }

  function safeCueSeekTarget(cue: Cue): number {
    const dur = Math.max(0, cue.end - cue.start);
    const pad = dur > 0.08 ? Math.min(0.035, dur * 0.2) : 0.005;
    return Math.max(0, cue.start + pad);
  }

  function seekTo(sec: number, autoPlay = true, targetCueIdx = -1): void {
    const video = getVideo();
    if (!video || !Number.isFinite(sec)) return;
    const target = Math.max(0, sec);
    const resolvedCueIdx =
      targetCueIdx >= 0 && targetCueIdx < cueIndex.length
        ? targetCueIdx
        : cueIndex.length > 0
          ? cueIndex.highlightIndexAt(target)
          : -1;
    pendingSeekGuard = {
      cueIndex: resolvedCueIdx,
      targetSec: target,
      until: Date.now() + 650,
    };
    video.currentTime = target;
    if (loopCue && resolvedCueIdx >= 0) {
      loopCueIndex = resolvedCueIdx;
    }
    autoPause.onSeek(cueIndex, target);
    if (autoPlay && video.paused) {
      void video.play().catch(() => {});
    }
    pushPlaybackState(true);
    syncRafLoop();
  }

  function jumpToCue(index: number, autoPlay = true): void {
    const cue = cueIndex.at(index);
    if (!cue) return;
    if (loopCue) loopCueIndex = index;
    seekTo(safeCueSeekTarget(cue), autoPlay, index);
  }

  window.__SUBJUMP_ANDROID__ = {
    seekTo(sec: number, autoPlay = true) {
      seekTo(sec, autoPlay);
    },
    seekToCue(cueIdx: number, fallbackSec?: number, autoPlay = true) {
      const idx = Math.trunc(cueIdx);
      const cue = idx >= 0 && idx < cueIndex.length ? cueIndex.at(idx) : undefined;
      if (cue) {
        jumpToCue(idx, autoPlay);
      } else if (typeof fallbackSec === 'number' && Number.isFinite(fallbackSec)) {
        seekTo(fallbackSec, autoPlay, idx);
      }
    },
    togglePlay() {
      const video = getVideo();
      if (!video) return;
      if (video.paused) {
        void video.play().catch(() => pushPlaybackState(true));
      } else {
        video.pause();
      }
      pushPlaybackState(true);
      syncRafLoop();
    },
    play() {
      const video = getVideo();
      if (!video) return;
      if (video.paused) {
        void video.play().catch(() => pushPlaybackState(true));
      }
      pushPlaybackState(true);
      syncRafLoop();
    },
    pause() {
      const video = getVideo();
      if (!video) return;
      video.pause();
      pushPlaybackState(true);
      syncRafLoop();
    },
    prevCue() {
      const video = getVideo();
      if (!video || cueIndex.length === 0) return;
      const target = cueIndex.prevIndex(video.currentTime);
      jumpToCue(target >= 0 ? target : 0);
    },
    nextCue() {
      const video = getVideo();
      if (!video || cueIndex.length === 0) return;
      const target = cueIndex.nextIndex(video.currentTime);
      if (target >= 0) jumpToCue(target);
    },
    replayCue() {
      const video = getVideo();
      if (!video || cueIndex.length === 0) return;
      const idx = cueIndex.activeOrLastIndex(video.currentTime);
      jumpToCue(idx >= 0 ? idx : 0);
    },
    setPlaybackRate(rate: number) {
      const video = getVideo();
      if (!video || !Number.isFinite(rate) || rate <= 0) return;
      video.playbackRate = Math.min(4, Math.max(0.25, rate));
      autoPause.onRateChange(cueIndex, video.currentTime);
      pushPlaybackState(true);
    },
    setLoopCue(enabled: boolean, cueIdx = -1, endCueIdx = -1) {
      loopCue = Boolean(enabled);
      if (!loopCue) {
        loopCueIndex = -1;
        loopCueEndIndex = -1;
        return;
      }
      let start = cueIdx;
      if (!(start >= 0 && start < cueIndex.length)) {
        const video = getVideo();
        start = video && cueIndex.length > 0 ? cueIndex.activeOrLastIndex(video.currentTime) : -1;
      }
      if (start < 0) {
        loopCueIndex = -1;
        loopCueEndIndex = -1;
        return;
      }
      let end = endCueIdx >= 0 && endCueIdx < cueIndex.length ? endCueIdx : start;
      if (end < start) {
        const tmp = start;
        start = end;
        end = tmp;
      }
      loopCueIndex = start;
      loopCueEndIndex = end;
    },
    setAutoPause(enabled: boolean) {
      const video = getVideo();
      autoPause.setEnabled(Boolean(enabled), cueIndex, video?.currentTime ?? 0);
    },
    setStudyMode(enabled: boolean) {
      studyMode = Boolean(enabled);
      applyDomClasses();
    },
    setShowWebHeader(show: boolean) {
      showWebHeader = Boolean(show);
      applyDomClasses();
    },
    setHideNativeCaptions(enabled: boolean) {
      hideNativeCaptions = Boolean(enabled);
      applyDomClasses();
    },
    setAutoSkipAds(enabled: boolean) {
      autoSkipAds = Boolean(enabled);
    },
    setSentenceMergeMode(mode: string) {
      const next = normalizeSentenceMergeMode(mode);
      if (sentenceMergeMode === next) return;
      sentenceMergeMode = next;
      if (isWatchPage && currentVideoId && rawDedupedCues.length > 0) {
        commitLoadedCues(rawDedupedCues, activeTrackId, activeTrackLang);
      }
    },
    setSmartSentenceMerge(enabled: boolean) {
      this.setSentenceMergeMode(enabled ? 'sentence' : 'off');
    },
    setOverlayConfig(
      visible: boolean,
      showZh: boolean,
      backdrop?: string,
      blurZh?: boolean,
      fontSizePx?: number,
      videoVerticalBias?: number,
    ) {
      showVideoOverlay = Boolean(visible);
      showTranslations = Boolean(showZh);
      if (backdrop !== undefined) overlayBackdrop = normalizeBackdrop(backdrop);
      if (blurZh !== undefined) blurOverlayTranslation = Boolean(blurZh);
      if (typeof fontSizePx === 'number' && Number.isFinite(fontSizePx)) {
        overlayFontSizePx = Math.min(34, Math.max(14, Math.round(fontSizePx)));
      }
      const root = document.documentElement;
      if (root) {
        if (typeof videoVerticalBias === 'number' && Number.isFinite(videoVerticalBias)) {
          const pct = (Math.min(1, Math.max(0, videoVerticalBias)) * 100).toFixed(2);
          root.style.setProperty('--sj-video-pos-y', `${pct}%`);
        }
        root.classList.toggle(
          'subjump-hide-native-captions',
          hideNativeCaptions && showVideoOverlay && isWatchPage,
        );
      }
      lastOverlayZh = '__force__';
      updatePlayerOverlay(lastActiveCueIndex, lastActiveWordIndex, lastPassedWordCount, isAdPlaying());
    },
    setRules(rules: Record<string, unknown>) {
      if (!rules || typeof rules !== 'object') return;
      const selObj = rules.selectors as Record<string, unknown> | undefined;
      if (selObj && typeof selObj === 'object') {
        const readList = (key: string): string[] => {
          const arr = selObj[key];
          if (!Array.isArray(arr)) return [];
          return arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
        };
        const pList = readList('player');
        if (pList.length > 0) hotPlayerSelectors = pList;
        const vList = readList('video');
        if (vList.length > 0) hotVideoSelectors = vList;
        const aList = readList('skipAdButtons');
        if (aList.length > 0) hotSkipAdSelectors = aList;
      }
      const extraCss = typeof rules.extraCss === 'string' ? rules.extraCss.trim() : '';
      let styleEl = document.getElementById('subjump-hot-rules-css') as HTMLStyleElement | null;
      if (extraCss) {
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.id = 'subjump-hot-rules-css';
          (document.head || document.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = extraCss;
      } else if (styleEl) {
        styleEl.textContent = '';
      }
      // Re-resolve player/video bindings under updated selectors if needed
      cachedPlayer = null;
      if (hotSkipAdSelectors.length > 0 && isAdPlaying()) {
        for (const sel of hotSkipAdSelectors) {
          try {
            const btn = document.querySelector(sel) as HTMLElement | null;
            if (btn && isClickableVisible(btn)) {
              clickElementLikeUser(btn);
              break;
            }
          } catch {
            // ignore
          }
        }
      }
    },
    setTranslations(map: Record<string, string>, reset = false) {
      if (reset) translationMap.clear();
      if (map && typeof map === 'object') {
        for (const [k, v] of Object.entries(map)) {
          const idx = Number(k);
          if (Number.isInteger(idx) && typeof v === 'string' && v.trim()) {
            translationMap.set(idx, v.trim());
          }
        }
      }
      lastOverlayZh = '__force__';
      updatePlayerOverlay(lastActiveCueIndex, lastActiveWordIndex, lastPassedWordCount, isAdPlaying());
    },
    selectTrack(trackId: string) {
      if (!currentVideoId) return;
      void loadVideoSubtitles(currentVideoId, trackId);
    },
    reloadSubtitles() {
      if (!currentVideoId) return;
      void loadVideoSubtitles(currentVideoId, activeTrackId ?? undefined);
    },
    navigateHome() {
      // 1. Immediately pause media & exit study split-screen so native UI transitions in a single frame
      try {
        getVideo()?.pause();
      } catch {
        // ignore
      }
      if (isWatchPage) {
        leavingVideoId = currentVideoId;
        leavingWatchUntil = Date.now() + 900;
        pendingSeekGuard = null;
        isWatchPage = false;
        currentVideoId = null;
        currentTitle = '';
        tracks = [];
        activeTrackId = null;
        rawDedupedCues = [];
        cueIndex = new CueIndex([]);
        translationMap.clear();
        lastActiveCueIndex = -1;
        lastActiveWordIndex = -1;
        lastPassedWordCount = 0;
        lastOverlayCueIdx = -1;
        lastOverlayZh = '';
        updatePlayerOverlay(-1, -1, 0, false);
        autoPause.reset();
        loopCue = false;
        loopCueIndex = -1;
        loopCueEndIndex = -1;
        syncRafLoop();
        applyDomClasses();
        emit('pageState', {
          url: 'https://www.youtube.com/',
          path: '/',
          isWatchPage: false,
          videoId: null,
          title: 'YouTube',
        });
      }

      if (!location.hostname.endsWith('youtube.com')) {
        emit('fallbackLoadHome', {});
        return;
      }
      if (isYouTubeHomePath()) {
        sweepPageClutter(true);
        return;
      }

      const dispatchSpaHome = (): boolean => {
        try {
          const app = document.querySelector('ytd-app');
          if (!app) return false;
          app.dispatchEvent(
            new CustomEvent('yt-navigate', {
              bubbles: true,
              composed: true,
              detail: {
                endpoint: {
                  browseEndpoint: { browseId: 'FEwhat_to_watch' },
                  commandMetadata: {
                    webCommandMetadata: {
                      url: '/',
                      webPageType: 'WEB_PAGE_TYPE_BROWSE',
                      rootVe: 3854,
                    },
                  },
                },
              },
            }),
          );
          return true;
        } catch {
          return false;
        }
      };

      // 2. If user came directly from Home -> Video, history.back() restores YouTube's cached
      //    ytd-browse DOM instantly (<150ms) with ZERO reload and ZERO network buffering!
      if (homeBackDepth === 1 && history.length > 1) {
        history.back();
        window.setTimeout(() => {
          if (!isYouTubeHomePath()) {
            if (!dispatchSpaHome()) {
              emit('fallbackLoadHome', {});
            } else {
              window.setTimeout(() => {
                if (!isYouTubeHomePath()) emit('fallbackLoadHome', {});
              }, 260);
            }
          }
        }, 200);
        return;
      }

      // 3. Multi-hop watch path: dispatch YouTube's native SPA router directly (works even with hidden masthead)
      if (dispatchSpaHome()) {
        window.setTimeout(() => {
          if (!isYouTubeHomePath()) emit('fallbackLoadHome', {});
        }, 300);
        return;
      }

      // 4. Last-resort fallback: hard navigation
      emit('fallbackLoadHome', {});
    },
    navigatePath(rawPath: string) {
      const targetPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
      if (targetPath === '/') {
        this.navigateHome();
        return;
      }
      cancelHoldSpeed();
      if (isWatchPage) {
        try {
          getVideo()?.pause();
        } catch {
          // ignore
        }
        leavingVideoId = currentVideoId;
        leavingWatchUntil = Date.now() + 900;
        pendingSeekGuard = null;
        isWatchPage = false;
        currentVideoId = null;
        currentTitle = '';
        tracks = [];
        activeTrackId = null;
        rawDedupedCues = [];
        cueIndex = new CueIndex([]);
        translationMap.clear();
        lastActiveCueIndex = -1;
        lastActiveWordIndex = -1;
        lastPassedWordCount = 0;
        lastOverlayCueIdx = -1;
        lastOverlayZh = '';
        updatePlayerOverlay(-1, -1, 0, false);
        autoPause.reset();
        loopCue = false;
        loopCueIndex = -1;
        loopCueEndIndex = -1;
        syncRafLoop();
        applyDomClasses();
      }

      const fullUrl = `https://www.youtube.com${targetPath}`;
      emit('pageState', {
        url: fullUrl,
        path: targetPath,
        isWatchPage: false,
        videoId: null,
        title: 'YouTube',
      });

      if (!location.hostname.endsWith('youtube.com')) {
        emit('fallbackLoadUrl', { url: fullUrl });
        return;
      }
      if (`${location.pathname}${location.search}` === targetPath) {
        sweepPageClutter(true);
        return;
      }

      // Dispatch YouTube's internal SPA router event with official browseEndpoint / searchEndpoint
      try {
        const app = document.querySelector('ytd-app');
        if (app) {
          const endpoint: Record<string, unknown> = {
            commandMetadata: {
              webCommandMetadata: {
                url: targetPath,
                webPageType: targetPath.startsWith('/results')
                  ? 'WEB_PAGE_TYPE_SEARCH'
                  : 'WEB_PAGE_TYPE_BROWSE',
                rootVe: 3854,
              },
            },
          };
          if (targetPath === '/feed/subscriptions') {
            endpoint.browseEndpoint = { browseId: 'FEsubscriptions' };
          } else if (targetPath === '/feed/history') {
            endpoint.browseEndpoint = { browseId: 'FEhistory' };
          } else if (targetPath.includes('list=WL')) {
            endpoint.browseEndpoint = { browseId: 'VLWL' };
          } else if (targetPath.startsWith('/results')) {
            const parsed = new URL(fullUrl);
            const q = parsed.searchParams.get('search_query') ?? '';
            if (q) endpoint.searchEndpoint = { query: q };
          }
          app.dispatchEvent(
            new CustomEvent('yt-navigate', {
              bubbles: true,
              composed: true,
              detail: { endpoint },
            }),
          );
          window.setTimeout(() => {
            if (`${location.pathname}${location.search}` !== targetPath) {
              emit('fallbackLoadUrl', { url: fullUrl });
            }
          }, 300);
          return;
        }
      } catch {
        // ignore
      }

      emit('fallbackLoadUrl', { url: fullUrl });
    },
    navigateWatch(videoId: string, startSec = 0) {
      const cleanId = String(videoId || '').trim();
      if (!cleanId) return;
      const sec = Math.max(0, Math.floor(Number.isFinite(startSec) ? startSec : 0));
      const fullUrl = sec > 0
        ? `https://www.youtube.com/watch?v=${cleanId}&t=${sec}s`
        : `https://www.youtube.com/watch?v=${cleanId}`;

      if (isWatchPage && currentVideoId === cleanId) {
        seekTo(sec, true);
        return;
      }
      if (!location.hostname.endsWith('youtube.com')) {
        emit('fallbackLoadUrl', { url: fullUrl });
        return;
      }
      if (studyMode) {
        document.documentElement?.classList.add('subjump-study-mode');
      }
      emit('watchEntering', {});
      try {
        const app = document.querySelector('ytd-app');
        if (app) {
          const watchPath = sec > 0 ? `/watch?v=${cleanId}&t=${sec}s` : `/watch?v=${cleanId}`;
          app.dispatchEvent(
            new CustomEvent('yt-navigate', {
              bubbles: true,
              composed: true,
              detail: {
                endpoint: {
                  watchEndpoint: {
                    videoId: cleanId,
                    ...(sec > 0 ? { startTimeSeconds: sec } : {}),
                  },
                  commandMetadata: {
                    webCommandMetadata: {
                      url: watchPath,
                      webPageType: 'WEB_PAGE_TYPE_WATCH',
                      rootVe: 3832,
                    },
                  },
                },
              },
            }),
          );
          window.setTimeout(() => {
            if (currentVideoIdFromUrl() !== cleanId) {
              emit('fallbackLoadUrl', { url: fullUrl });
            }
          }, 360);
          return;
        }
      } catch {
        // ignore
      }
      emit('fallbackLoadUrl', { url: fullUrl });
    },
    refreshHomeFeed() {
      homeFeed.reset();
      if (isYouTubeHomePath()) window.location.reload();
      else window.location.href = 'https://www.youtube.com/';
    },
    selectHomeChip(index, generation) {
      homeFeed.select(index, generation);
    },
    loadMoreHomeFeed(known, generation) {
      homeFeed.more(known, generation);
    },
    forceResize() {
      try {
        if (studyMode && isWatchPage) {
          markPlayerAncestors();
        }
        window.dispatchEvent(new Event('resize'));
      } catch {
        // ignore
      }
    },
    setThemePalette(payload) {
      try {
        const root = document.documentElement;
        if (!root) return;
        themeIsLight = Boolean(payload.isLight);
        root.classList.toggle('subjump-theme-light', themeIsLight);
        if (themeIsLight) {
          root.removeAttribute('dark');
        } else if (!root.hasAttribute('dark')) {
          root.setAttribute('dark', '');
        }
        if (payload.canvasCss) root.style.setProperty('--sj-web-canvas', payload.canvasCss);
        if (payload.surfaceCss) root.style.setProperty('--sj-web-surface', payload.surfaceCss);
        if (payload.elevatedCss) root.style.setProperty('--sj-web-elevated', payload.elevatedCss);
        if (payload.textPrimaryCss) root.style.setProperty('--sj-web-text', payload.textPrimaryCss);
        if (payload.textSecondaryCss) root.style.setProperty('--sj-web-text2', payload.textSecondaryCss);
        if (payload.borderCss) root.style.setProperty('--sj-web-border', payload.borderCss);
        if (payload.chipBgCss) root.style.setProperty('--sj-web-chip', payload.chipBgCss);
        if (payload.accentCss) root.style.setProperty('--sj-web-accent', payload.accentCss);
        if (payload.accentSecondaryCss) root.style.setProperty('--sj-web-accent2', payload.accentSecondaryCss);
        if (payload.accentOnCss) root.style.setProperty('--sj-web-accent-on', payload.accentOnCss);
        if (payload.overlayBgCss) root.style.setProperty('--sj-ov-bg', payload.overlayBgCss);
        if (payload.overlayBorderCss) root.style.setProperty('--sj-ov-border', payload.overlayBorderCss);
        if (payload.overlayGlowCss) root.style.setProperty('--sj-ov-glow', payload.overlayGlowCss);
        if (payload.wordBgCss) root.style.setProperty('--sj-ov-word-bg', payload.wordBgCss);
        if (payload.wordLineCss) root.style.setProperty('--sj-ov-word-line', payload.wordLineCss);
        if (typeof payload.overlayRadiusPx === 'number' && Number.isFinite(payload.overlayRadiusPx)) {
          root.style.setProperty('--sj-ov-radius', `${Math.max(6, Math.min(22, payload.overlayRadiusPx))}px`);
        }
        if (payload.overlayMotionCss) {
          overlayMotionEasing = payload.overlayMotionCss;
        }
      } catch {
        // ignore
      }
    },
    syncState() {
      emit('bridgeReady', {});
      applyDomClasses();
      bindVideoElement();
      handleRouteChange(true);
    },
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data as { __subjumpFromNative?: boolean; cmd?: Record<string, unknown> } | null;
    if (!data || data.__subjumpFromNative !== true || !data.cmd) return;
    const api = window.__SUBJUMP_ANDROID__;
    if (!api) return;
    const cmd = data.cmd;
    switch (cmd.action) {
      case 'seekTo':
        api.seekTo(Number(cmd.sec ?? 0), cmd.autoPlay !== false);
        break;
      case 'seekToCue':
        api.seekToCue(
          Number(cmd.cueIndex ?? -1),
          typeof cmd.sec === 'number' ? cmd.sec : undefined,
          cmd.autoPlay !== false,
        );
        break;
      case 'togglePlay':
        api.togglePlay();
        break;
      case 'play':
        api.play();
        break;
      case 'pause':
        api.pause();
        break;
      case 'prevCue':
        api.prevCue();
        break;
      case 'nextCue':
        api.nextCue();
        break;
      case 'replayCue':
        api.replayCue();
        break;
      case 'setPlaybackRate':
        api.setPlaybackRate(Number(cmd.rate ?? 1));
        break;
      case 'setLoopCue':
        api.setLoopCue(Boolean(cmd.enabled), Number(cmd.cueIndex ?? -1), Number(cmd.endCueIndex ?? -1));
        break;
      case 'setAutoPause':
        api.setAutoPause(Boolean(cmd.enabled));
        break;
      case 'setStudyMode':
        api.setStudyMode(Boolean(cmd.enabled));
        break;
      case 'setShowWebHeader':
        api.setShowWebHeader(Boolean(cmd.show));
        break;
      case 'setHideNativeCaptions':
        api.setHideNativeCaptions(Boolean(cmd.enabled));
        break;
      case 'setAutoSkipAds':
        api.setAutoSkipAds(Boolean(cmd.enabled));
        break;
      case 'setSentenceMergeMode':
        api.setSentenceMergeMode(String(cmd.mode ?? 'balanced'));
        break;
      case 'setThemePalette':
        api.setThemePalette({
          isLight: Boolean(cmd.isLight),
          canvasCss: String(cmd.canvasCss ?? '#121211'),
          surfaceCss: String(cmd.surfaceCss ?? '#0f1117'),
          elevatedCss: String(cmd.elevatedCss ?? '#171a23'),
          textPrimaryCss: String(cmd.textPrimaryCss ?? '#f8fafc'),
          textSecondaryCss: String(cmd.textSecondaryCss ?? '#9ca3af'),
          borderCss: String(cmd.borderCss ?? 'rgba(255, 255, 255, 0.10)'),
          chipBgCss: String(cmd.chipBgCss ?? '#171a23'),
          accentCss: String(cmd.accentCss ?? '#f4f6fa'),
          accentSecondaryCss: String(cmd.accentSecondaryCss ?? '#93c5fd'),
          accentOnCss: String(cmd.accentOnCss ?? '#121211'),
          overlayBgCss: String(cmd.overlayBgCss ?? ''),
          overlayBorderCss: String(cmd.overlayBorderCss ?? ''),
          overlayGlowCss: String(cmd.overlayGlowCss ?? ''),
          wordBgCss: String(cmd.wordBgCss ?? 'rgba(226, 232, 240, 0.24)'),
          wordLineCss: String(cmd.wordLineCss ?? '#e2e8f0'),
          overlayRadiusPx: typeof cmd.overlayRadiusPx === 'number' ? cmd.overlayRadiusPx : 12,
          overlayMotionCss: String(cmd.overlayMotionCss ?? 'cubic-bezier(0.22, 1, 0.36, 1)'),
        });
        break;
      case 'setSmartSentenceMerge':
        api.setSmartSentenceMerge(Boolean(cmd.enabled));
        break;
      case 'setOverlayConfig':
        api.setOverlayConfig(
          Boolean(cmd.showOverlay),
          Boolean(cmd.showTranslations),
          typeof cmd.backdropMode === 'string' ? cmd.backdropMode : undefined,
          typeof cmd.blurTranslation === 'boolean' ? cmd.blurTranslation : undefined,
          typeof cmd.fontSizePx === 'number' ? cmd.fontSizePx : undefined,
          typeof cmd.videoVerticalBias === 'number' ? cmd.videoVerticalBias : undefined,
        );
        break;
      case 'setRules':
        if (cmd.rules && typeof cmd.rules === 'object') {
          api.setRules(cmd.rules as Record<string, unknown>);
        }
        break;
      case 'setTranslations':
        api.setTranslations((cmd.map as Record<string, string>) ?? {}, Boolean(cmd.reset));
        break;
      case 'selectTrack':
        api.selectTrack(String(cmd.trackId ?? ''));
        break;
      case 'reloadSubtitles':
        api.reloadSubtitles();
        break;
      case 'navigateHome':
        api.navigateHome();
        break;
      case 'navigatePath':
        api.navigatePath(String(cmd.path ?? '/'));
        break;
      case 'navigateWatch':
        api.navigateWatch(String(cmd.videoId ?? ''), Number(cmd.sec ?? 0));
        break;
      case 'refreshHomeFeed':
        api.refreshHomeFeed();
        break;
      case 'selectHomeChip':
        api.selectHomeChip(Number(cmd.index), Number(cmd.generation));
        break;
      case 'loadMoreHomeFeed':
        api.loadMoreHomeFeed(Array.isArray(cmd.known) ? cmd.known : [], Number(cmd.generation));
        break;
      case 'forceResize':
        api.forceResize();
        break;
      case 'syncState':
        api.syncState();
        break;
    }
  });

  if (ensureYouTubeDarkThemeCookie()) return;
  installNetworkHooks();

  // Patch history pushState / replaceState for instant SPA navigation detection
  try {
    const origPush = history.pushState.bind(history);
    history.pushState = (...args: Parameters<History['pushState']>) => {
      const wasHome = isYouTubeHomePath();
      origPush(...args);
      if (wasHome && !isYouTubeHomePath()) {
        homeBackDepth = 1;
      } else if (homeBackDepth >= 1 && !isYouTubeHomePath()) {
        homeBackDepth += 1;
      } else if (isYouTubeHomePath()) {
        homeBackDepth = 0;
      }
      window.setTimeout(() => handleRouteChange(false), 60);
    };
    const origReplace = history.replaceState.bind(history);
    history.replaceState = (...args: Parameters<History['replaceState']>) => {
      origReplace(...args);
      window.setTimeout(() => handleRouteChange(false), 60);
    };
  } catch {
    // ignore
  }

  window.addEventListener('popstate', () => {
    if (isYouTubeHomePath()) {
      homeBackDepth = 0;
    } else if (homeBackDepth > 0) {
      homeBackDepth -= 1;
    }
    window.setTimeout(() => handleRouteChange(false), 60);
  });

  // Pre-lock study mode BEFORE YouTube renders desktop watch sidebar/comments on video click
  window.addEventListener('yt-navigate-start', (event) => {
    try {
      const detail = (event as CustomEvent<{ endpoint?: { commandMetadata?: { webCommandMetadata?: { url?: string } } } }>).detail;
      const targetUrl = detail?.endpoint?.commandMetadata?.webCommandMetadata?.url ?? '';
      if (targetUrl.startsWith('/watch') || targetUrl.startsWith('/shorts/')) {
        if (studyMode) {
          document.documentElement?.classList.add('subjump-study-mode');
        }
        emit('watchEntering', {});
      }
    } catch {
      // ignore
    }
  });

  for (const evt of ['yt-navigate-finish', 'yt-page-data-updated']) {
    window.addEventListener(evt, () => {
      window.setTimeout(() => {
        if (studyMode && isWatchPage) markPlayerAncestors();
        handleRouteChange(false);
      }, 80);
    });
  }

  // Pause rAF loop & housekeeping automatically when backgrounded or overlay screen is open
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelHoldSpeed();
      hidePtrIndicator();
      syncRafLoop();
    } else {
      syncRafLoop();
      if (isWatchPage) pushPlaybackState(false);
    }
  });

  // Light housekeeping timer (skipped completely when hidden; clutter sweep short-circuits in O(1))
  window.setInterval(() => {
    if (document.hidden) return;
    bindVideoElement();
    homeFeed.poll();
    if (studyMode && isWatchPage) {
      const p = getPlayer();
      if (p?.parentElement && p.parentElement.dataset.sjPlayerAncestor !== '1') {
        markPlayerAncestors();
      }
    }
    handleRouteChange(false);
    sweepPageClutter(false);
    trySkipAd();
    if (isWatchPage && !rafId) {
      pushPlaybackState(false);
    }
  }, 850);

  installHomeBootObserver();
  installHomePullToRefresh();
  // Always announce bridge readiness AFTER the message listener is attached so initial theme & settings never drop.
  emit('bridgeReady', {});
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => handleRouteChange(true), { once: true });
  } else {
    handleRouteChange(true);
  }
})();
