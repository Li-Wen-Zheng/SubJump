import {
  AutoPause,
  CueIndex,
  SubJumpError,
  TranslationCache,
  TranslationQueue,
  cuesToSrt,
  cuesToVtt,
  dedupeRollingCues,
  describeError,
  languageBase,
  mergeSentenceCues,
  parseSubtitleFile,
  pickTrack,
  sanitizeDownloadFilename,
  wordProgressAt,
} from '@subjump/core';
import type {
  CaptionProvider,
  Cue,
  DownloadQuality,
  Site,
  Track,
  VideoContext,
} from '@subjump/core';
import { browser } from 'wxt/browser';
import { DomPlayerAdapter, waitForVideo } from '@/player/adapter';
import { downloadVideoToOffline } from '@/media/video-downloader';
import { downloadText } from '@/shared/download';
import { formatBytes, offlineVideoId } from '@/storage/offline-videos';
import {
  DEFAULT_SETTINGS,
  ENGINE_LABELS,
  TRANSLATION_CACHE_KEY,
  loadSettings,
  normalizeScrollEffect,
  patchSettings,
  resolveShortcuts,
  watchSettings,
  type OverlayBgMode,
  type Settings,
  type SidebarScrollEffect,
  type WordHighlightStyle,
} from '@/storage/settings';
import { Store, createInitialState, type SubjumpUiState } from '@/ui/state';
import type { SubjumpActions } from '@/ui/actions';
import { stopSpeakingClient } from '@/dict/client';
import { bindShortcuts } from '@/content/shortcuts';
import {
  getYouTubeCaptionState,
  isYouTubeAdShowing,
  tryClickYouTubeAdSkip,
  tryCloseYouTubeOverlayAd,
} from '@/content/youtube-state';
import {
  PageRpcClient,
  type BackgroundRequest,
  type BackgroundResponse,
  type ContentStatus,
  type PageBuiltinAvailability,
  type RemoteEngineId,
  isContentCommand,
} from '@/shared/protocol';

interface ExtendedProvider extends CaptionProvider {
  title?: string;
  notice?: string;
}

interface ControllerOptions {
  site: Site;
  provider: CaptionProvider;
  player: DomPlayerAdapter;
  rpc: PageRpcClient;
}

type BuiltinStatus = 'unknown' | 'ready' | 'needs-setup' | 'unavailable';
type TranslateErrorCode = 'permission' | 'rate-limit' | 'config' | 'network';

class TranslationRequestError extends Error {
  constructor(
    message: string,
    readonly code: TranslateErrorCode,
  ) {
    super(message);
    this.name = 'TranslationRequestError';
  }
}

const GOOGLE_PACE_MS = 400;
const TRANSLATE_BATCH_SIZE = 8;
const TRANSLATE_BATCH_MAX_CHARS = 1000;

const SHORT_ENGINE_LABELS: Record<string, string> = {
  google: 'Google',
  'chrome-builtin': 'Chrome 内置',
  deepl: 'DeepL',
  azure: 'Azure',
  openai: 'OpenAI',
  libretranslate: 'LibreTranslate',
  custom: '自定义 API',
};

const TOAST_MS = 2600;

function shortcutsEqual(a: Settings['shortcuts'], b: Settings['shortcuts']): boolean {
  for (const key of Object.keys(a) as Array<keyof Settings['shortcuts']>) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('已取消下载', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      window.clearTimeout(timer);
      reject(new DOMException('已取消下载', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * 页面内总控制器：provider + player + cue index + autopause + UI store。
 * 所有页面状态留在 content script，SW 只做翻译代理。
 */
export class SubjumpController implements SubjumpActions {
  readonly store: Store<SubjumpUiState>;
  readonly actions: SubjumpActions;

  private readonly site: Site;
  private readonly provider: ExtendedProvider;
  private readonly player: DomPlayerAdapter;
  private readonly rpc: PageRpcClient;

  private settings: Settings = DEFAULT_SETTINGS;
  private rawCues: Cue[] = [];
  private index: CueIndex | null = null;
  private cueById = new Map<string, number>();
  private loopCueId: string | null = null;
  private pendingSeek: { index: number; cueStart: number; expiresAt: number } | null = null;
  private video: HTMLVideoElement | null = null;
  private context: VideoContext | null = null;
  private autoPause = new AutoPause();
  private autoPaused = false;
  private hoverPausedVideo = false;
  private expectingHoverResume = false;
  private videoDownloadAbort: AbortController | null = null;
  private adSkipTimer: number | null = null;
  private preAdPlayback: { muted: boolean; playbackRate: number } | null = null;
  private lastAdSkipToastAt = 0;
  private lastAdJumpAt = 0;

  private translationCache: TranslationCache | null = null;
  private queue: TranslationQueue | null = null;
  private builtinStatus: BuiltinStatus = 'unknown';
  private translatorSeq = 0;

  private cachePersistTimer: number | null = null;
  private cacheDirty = false;
  private translationFlushPending = false;
  private pendingTranslationPatch: Partial<SubjumpUiState> | null = null;

  private toastId = 0;
  private toastTimer: number | null = null;
  private rafId = 0;
  private loadToken = 0;
  private started = false;
  private disposed = false;
  private lastHref = '';
  private lastLocationKey = '';
  private reloadTimer: number | null = null;
  private sidebarBeforeFullscreen: boolean | null = null;
  private permissionNoticeShown = false;
  private youtubeVideoIdLoaded: string | null = null;
  private youtubeTracksLoaded: readonly Track[] = [];
  private youtubeTrackIdLoaded: string | null = null;
  private youtubeTitleLoaded = '';
  private manualSubtitle = false;
  private youtubeWatchCleanup: (() => void) | null = null;
  private youtubeDeferredLoadTimer: number | null = null;
  private unbindShortcuts: (() => void) | null = null;
  private unwatchSettings: (() => void) | null = null;
  private videoCleanups: Array<() => void> = [];
  private readonly cleanups: Array<() => void> = [];

  constructor(options: ControllerOptions) {
    this.site = options.site;
    this.provider = options.provider as ExtendedProvider;
    this.player = options.player;
    this.rpc = options.rpc;

    this.store = new Store(
      createInitialState({
        site: this.site,
        sidebarWidth: DEFAULT_SETTINGS.sidebarWidth,
        sidebarFontSize: DEFAULT_SETTINGS.sidebarFontSize,
        sidebarScrollEffect: DEFAULT_SETTINGS.sidebarScrollEffect,
        overlayVisible: DEFAULT_SETTINGS.overlayEnabled,
        sidebarVisible: DEFAULT_SETTINGS.sidebarEnabled,
        overlayFontSize: DEFAULT_SETTINGS.overlayFontSize,
        overlayBgMode: DEFAULT_SETTINGS.overlayBgMode,
        overlayBgOpacity: DEFAULT_SETTINGS.overlayBgOpacity,
        overlayWordHighlight: DEFAULT_SETTINGS.overlayWordHighlight,
        overlayShowTranslation: DEFAULT_SETTINGS.overlayShowTranslation,
        overlayTranslationFirst: DEFAULT_SETTINGS.overlayTranslationFirst,
        overlayBlurTranslation: DEFAULT_SETTINGS.overlayBlurTranslation,
        mergeSentences: DEFAULT_SETTINGS.mergeSentences,
        autoPauseEnabled: DEFAULT_SETTINGS.autoPauseEnabled,
        autoSkipAds: DEFAULT_SETTINGS.autoSkipAds,
        translationEnabled: DEFAULT_SETTINGS.translationEnabled,
        targetLanguage: DEFAULT_SETTINGS.targetLanguage,
        engineLabel: 'Google',
        hoverDictEnabled: DEFAULT_SETTINGS.hoverDictEnabled,
        hoverDictAutoPause: DEFAULT_SETTINGS.hoverDictAutoPause,
        hoverDictAutoPlay: DEFAULT_SETTINGS.hoverDictAutoPlay,
        phraseUnderlineEnabled: DEFAULT_SETTINGS.phraseUnderlineEnabled,
        downloadQuality: DEFAULT_SETTINGS.downloadQuality,
        theme: DEFAULT_SETTINGS.theme,
        shortcuts: resolveShortcuts(DEFAULT_SETTINGS),
      }),
    );
    this.actions = this;
  }

  private get state(): SubjumpUiState {
    return this.store.getState();
  }

  private set(patch: Partial<SubjumpUiState>): void {
    this.store.setState((state) => ({ ...patch, version: state.version + 1 }));
  }

  private bumpTranslations(patch?: Partial<SubjumpUiState>): void {
    this.store.setState((state) => ({
      ...patch,
      translationRevision: state.translationRevision + 1,
      version: state.version + 1,
    }));
  }

  /** 将同批到达的译文更新合并为单次 Store 通知，避免每批 8 句触发 8 次全树重渲。 */
  private scheduleTranslationFlush(patch?: Partial<SubjumpUiState>): void {
    if (patch) {
      this.pendingTranslationPatch = this.pendingTranslationPatch
        ? { ...this.pendingTranslationPatch, ...patch }
        : { ...patch };
    }
    if (this.translationFlushPending) return;
    this.translationFlushPending = true;
    queueMicrotask(() => {
      this.translationFlushPending = false;
      const mergedPatch = this.pendingTranslationPatch;
      this.pendingTranslationPatch = null;
      if (this.disposed) return;
      this.bumpTranslations(mergedPatch ?? undefined);
    });
  }

  /** 同步更新本地 settings、UI store，并异步持久化到 storage.local（消除同步读到旧 settings 的竞态）。 */
  private applySettingPatch(
    settingsPatch: Partial<Settings>,
    uiPatch: Partial<SubjumpUiState> = settingsPatch as Partial<SubjumpUiState>,
    persist = true,
  ): void {
    this.settings = { ...this.settings, ...settingsPatch };
    if (Object.keys(uiPatch).length > 0) this.set(uiPatch);
    if (persist) void patchSettings(settingsPatch);
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    this.settings = await loadSettings();
    this.applySettingsSnapshot();
    await this.hydrateTranslationCache();
    this.queue = this.createTranslationQueue();

    this.bindGlobalEvents();
    await this.prepareTranslator();
    await this.loadVideo();
  }

  private applySettingsSnapshot(): void {
    this.set({
      overlayVisible: this.settings.overlayEnabled,
      sidebarVisible: this.settings.sidebarEnabled,
      sidebarFontSize: this.settings.sidebarFontSize,
      sidebarScrollEffect: this.settings.sidebarScrollEffect,
      overlayFontSize: this.settings.overlayFontSize,
      overlayBgMode: this.settings.overlayBgMode,
      overlayBgOpacity: this.settings.overlayBgOpacity,
      overlayWordHighlight: this.settings.overlayWordHighlight,
      overlayShowTranslation: this.settings.overlayShowTranslation,
      overlayTranslationFirst: this.settings.overlayTranslationFirst,
      overlayBlurTranslation: this.settings.overlayBlurTranslation,
      mergeSentences: this.settings.mergeSentences,
      autoPauseEnabled: this.settings.autoPauseEnabled,
      autoSkipAds: this.settings.autoSkipAds,
      translationEnabled: this.settings.translationEnabled,
      targetLanguage: this.settings.targetLanguage,
      sidebarWidth: this.settings.sidebarWidth,
      hoverDictEnabled: this.settings.hoverDictEnabled,
      hoverDictAutoPause: this.settings.hoverDictAutoPause,
      hoverDictAutoPlay: this.settings.hoverDictAutoPlay,
      phraseUnderlineEnabled: this.settings.phraseUnderlineEnabled,
      downloadQuality: this.settings.downloadQuality,
      theme: this.settings.theme,
      shortcuts: resolveShortcuts(this.settings),
    });
  }

  private bindGlobalEvents(): void {
    this.unbindShortcuts = bindShortcuts({
      getMap: () => resolveShortcuts(this.settings),
      handlers: {
        prev: this.prev,
        replay: this.replay,
        next: this.next,
        autoPause: this.toggleAutoPause,
        loop: this.toggleLoopCurrent,
        rate05: () => this.setRate(0.5),
        rate1: () => this.setRate(1),
        rate15: () => this.setRate(1.5),
        toggleOverlay: this.toggleOverlay,
        toggleSidebar: this.toggleSidebar,
      },
    });
    this.cleanups.push(() => this.unbindShortcuts?.());

    this.unwatchSettings = watchSettings((next) => this.handleSettingsChanged(next));
    this.cleanups.push(() => this.unwatchSettings?.());

    browser.runtime.onMessage.addListener(this.onRuntimeMessage);
    this.cleanups.push(() => browser.runtime.onMessage.removeListener(this.onRuntimeMessage));

    const flush = (): void => this.flushTranslationCache();
    window.addEventListener('pagehide', flush);
    this.cleanups.push(() => window.removeEventListener('pagehide', flush));

    const fullscreenHandler = (): void => this.syncFullscreen();
    document.addEventListener('fullscreenchange', fullscreenHandler);
    document.addEventListener('webkitfullscreenchange', fullscreenHandler);
    this.cleanups.push(() => {
      document.removeEventListener('fullscreenchange', fullscreenHandler);
      document.removeEventListener('webkitfullscreenchange', fullscreenHandler);
    });

    const navHandler = (): void => this.maybeReloadForNavigation();
    window.addEventListener('popstate', navHandler);
    window.addEventListener('yt-navigate-finish', navHandler);
    this.cleanups.push(() => {
      window.removeEventListener('popstate', navHandler);
      window.removeEventListener('yt-navigate-finish', navHandler);
    });

    this.lastHref = location.href;
    this.lastLocationKey = this.locationKey();
    const navInterval = window.setInterval(navHandler, 1200);
    this.cleanups.push(() => window.clearInterval(navInterval));
  }

  private onRuntimeMessage = (
    message: unknown,
    _sender: unknown,
    sendResponse: (response?: unknown) => void,
  ): boolean => {
    if (!isContentCommand(message)) return false;
    switch (message.command) {
      case 'toggle-overlay':
        this.toggleOverlay();
        break;
      case 'toggle-sidebar':
        this.toggleSidebar();
        break;
      case 'toggle-autopause':
        this.toggleAutoPause();
        break;
      case 'toggle-autoskip-ads':
        this.toggleAutoSkipAds();
        break;
      case 'toggle-translation':
        this.toggleTranslation();
        break;
      case 'download-subtitles':
        this.downloadSubtitles();
        break;
      case 'download-video':
        void this.downloadVideo();
        break;
      case 'get-status':
      default:
        break;
    }
    const status: ContentStatus = {
      ready: this.state.phase === 'ready',
      site: this.state.phase === 'idle' && !this.context ? null : this.site,
      title: this.state.title,
      cueCount: this.state.cueCount,
      overlayVisible: this.state.overlayVisible,
      sidebarVisible: this.state.sidebarVisible,
      autoPauseEnabled: this.state.autoPauseEnabled,
      autoSkipAds: this.settings.autoSkipAds,
      translationEnabled: this.settings.translationEnabled,
      offlineSaved: this.state.offlineSaved,
      videoDownloading: Boolean(this.state.videoDownload),
      videoDownloadProgress: this.state.videoDownload?.progress ?? 0,
    };
    sendResponse(status);
    return false;
  };

  private locationKey(): string {
    const url = new URL(location.href);
    return `yt:${url.searchParams.get('v') ?? ''}`;
  }

  private maybeReloadForNavigation(): void {
    const href = location.href;
    if (href === this.lastHref) return;
    this.lastHref = href;
    const key = this.locationKey();
    if (key === this.lastLocationKey) return;
    this.lastLocationKey = key;
    if (this.reloadTimer) window.clearTimeout(this.reloadTimer);
    this.reloadTimer = window.setTimeout(() => {
      this.reloadTimer = null;
      void this.loadVideo();
    }, 600);
  }

  private contextFromLocation(): VideoContext | null {
    const url = new URL(location.href);
    const videoId = url.searchParams.get('v');
    if (!videoId || url.pathname !== '/watch') return null;
    return { site: 'youtube', videoId, url: url.toString() };
  }

  private chooseTrack(tracks: readonly Track[]): Track | undefined {
    const targetBase = languageBase(this.settings.targetLanguage);
    const otherLanguages = [
      ...new Set(
        tracks
          .map((track) => track.language)
          .filter((language) => language && languageBase(language) !== targetBase),
      ),
    ];
    const preferred = [this.settings.sourceLanguage, 'en', ...otherLanguages];
    const picked = pickTrack(tracks, preferred);
    return picked ?? tracks[0];
  }

  async loadVideo(): Promise<void> {
    const token = (this.loadToken += 1);
    this.videoDownloadAbort?.abort();
    this.videoDownloadAbort = null;
    this.stopAdSkipLoop();
    this.restorePreAdPlayback();
    this.queue?.clear();
    this.disposeVideoListeners();
    this.stopYouTubeWatcher();
    if (this.youtubeDeferredLoadTimer) {
      window.clearTimeout(this.youtubeDeferredLoadTimer);
      this.youtubeDeferredLoadTimer = null;
    }
    this.manualSubtitle = false;
    this.youtubeVideoIdLoaded = null;
    this.youtubeTracksLoaded = [];
    this.youtubeTrackIdLoaded = null;
    this.youtubeTitleLoaded = '';
    this.rawCues = [];
    this.index = null;
    this.cueById.clear();
    this.loopCueId = null;
    this.pendingSeek = null;
    this.hoverPausedVideo = false;
    this.expectingHoverResume = false;
    stopSpeakingClient();
    this.autoPause.reset();
    this.stopTickLoop();
    this.set({
      phase: 'loading',
      title: '',
      videoUrl: location.href,
      cues: [],
      cueCount: 0,
      translationRevision: 0,
      offlineSaved: false,
      videoDownload: null,
      currentIndex: -1,
      activeWordIndex: -1,
      passedWordCount: 0,
      tracks: [],
      trackId: null,
      loopCueId: null,
      error: null,
      notice: null,
    });

    const ctx = this.contextFromLocation();
    if (!ctx) {
      this.context = null;
      this.set({ phase: 'idle' });
      return;
    }
    this.context = ctx;
    void this.refreshOfflineSaved(ctx);

    await this.loadYouTubeVideo(ctx, token);
  }

  private async loadYouTubeVideo(ctx: VideoContext, token: number): Promise<void> {
    try {
      const video = await waitForVideo('youtube', 15_000);
      if (token !== this.loadToken) return;
      if (!video) {
        throw new SubJumpError('NO_VIDEO', '未找到视频播放器，请确认页面已加载完成');
      }
      this.bindVideo(video);
      this.startYouTubeWatcher();

      if (isYouTubeAdShowing()) {
        this.enterYouTubeAdState();
        return;
      }

      // 等待播放器字幕按钮就绪，避免误判为未打开字幕
      if (getYouTubeCaptionState() === 'unknown') {
        const deadline = Date.now() + 1500;
        while (Date.now() < deadline) {
          await new Promise((resolve) => window.setTimeout(resolve, 150));
          if (token !== this.loadToken) return;
          if (isYouTubeAdShowing()) {
            this.enterYouTubeAdState();
            return;
          }
          if (getYouTubeCaptionState() !== 'unknown') break;
        }
      }

      if (getYouTubeCaptionState() !== 'on') {
        this.enterYouTubeCaptionsOffState();
        return;
      }

      await this.fetchYouTubeCaptions(ctx, token);
    } catch (error) {
      if (token !== this.loadToken) return;
      if (isYouTubeAdShowing()) {
        this.enterYouTubeAdState();
        return;
      }
      if (getYouTubeCaptionState() !== 'on' && !this.manualSubtitle) {
        this.enterYouTubeCaptionsOffState();
        return;
      }
      this.showError(error);
    }
  }

  private async fetchYouTubeCaptions(ctx: VideoContext, token: number): Promise<void> {
    this.set({ phase: 'loading', error: null });
    try {
      const tracks = await this.provider.listTracks(ctx);
      if (token !== this.loadToken) return;
      if (isYouTubeAdShowing()) {
        this.enterYouTubeAdState();
        return;
      }
      if (getYouTubeCaptionState() !== 'on' && !this.manualSubtitle) {
        this.enterYouTubeCaptionsOffState();
        return;
      }

      const track = this.chooseTrack(tracks);
      if (!track) throw new SubJumpError('NO_CAPTIONS', '没有可用的字幕轨');

      const title = this.provider.title || document.title;
      this.set({ tracks, trackId: track.id, title, videoUrl: location.href });

      const cues = await this.provider.fetchCues(ctx, track);
      if (token !== this.loadToken) return;

      this.youtubeVideoIdLoaded = ctx.videoId;
      this.youtubeTracksLoaded = tracks;
      this.youtubeTrackIdLoaded = track.id;
      this.youtubeTitleLoaded = title;

      this.applyCues(cues, { tracks, trackId: track.id, title });

      if (isYouTubeAdShowing()) {
        this.enterYouTubeAdState();
      } else if (getYouTubeCaptionState() === 'off' && !this.manualSubtitle) {
        this.enterYouTubeCaptionsOffState();
      }
    } catch (error) {
      if (token !== this.loadToken) return;
      if (isYouTubeAdShowing()) {
        this.enterYouTubeAdState();
        return;
      }
      if (getYouTubeCaptionState() !== 'on' && !this.manualSubtitle) {
        this.enterYouTubeCaptionsOffState();
        return;
      }
      this.showError(error);
    }
  }

  private startYouTubeWatcher(): void {
    this.stopYouTubeWatcher();

    let debounceTimer: number | null = null;
    const scheduleSync = (): void => {
      if (debounceTimer !== null) return;
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        this.syncYouTubePlayerState();
      }, 80);
    };

    let observedPlayer: HTMLElement | null = null;
    let observedBtn: HTMLElement | null = null;
    const playerObserver = new MutationObserver(scheduleSync);
    const buttonObserver = new MutationObserver(scheduleSync);

    const attachObservers = (): void => {
      const player = document.getElementById('movie_player');
      if (player !== observedPlayer) {
        playerObserver.disconnect();
        observedPlayer = player;
        // 仅监听播放器自身 class（广告状态切换），不监听 subtree 避免进度条与字幕更新风暴
        if (player) {
          playerObserver.observe(player, {
            attributes: true,
            attributeFilter: ['class'],
          });
        }
      }
      const btn = player?.querySelector<HTMLElement>('.ytp-subtitles-button') ?? null;
      if (btn !== observedBtn) {
        buttonObserver.disconnect();
        observedBtn = btn;
        if (btn) {
          buttonObserver.observe(btn, {
            attributes: true,
            attributeFilter: ['aria-pressed', 'disabled', 'aria-disabled', 'style'],
          });
        }
      }
    };

    attachObservers();
    const interval = window.setInterval(() => {
      attachObservers();
      this.syncYouTubePlayerState();
    }, 600);

    this.youtubeWatchCleanup = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      playerObserver.disconnect();
      buttonObserver.disconnect();
      window.clearInterval(interval);
    };
  }

  private stopYouTubeWatcher(): void {
    this.youtubeWatchCleanup?.();
    this.youtubeWatchCleanup = null;
  }

  private enterYouTubeAdState(): void {
    this.loadToken += 1;
    this.autoPause.reset();
    this.cancelLoop();
    this.stopTickLoop();
    this.set({
      phase: 'ad',
      cues: [],
      cueCount: 0,
      currentIndex: -1,
      activeWordIndex: -1,
      passedWordCount: 0,
      error: null,
    });
    if (this.settings.autoSkipAds) {
      this.performYouTubeAdSkip();
      this.startAdSkipLoop();
    }
  }

  private startAdSkipLoop(): void {
    if (this.adSkipTimer !== null) return;
    this.adSkipTimer = window.setInterval(() => {
      if (this.disposed || !this.settings.autoSkipAds) {
        this.stopAdSkipLoop();
        return;
      }
      if (isYouTubeAdShowing()) {
        this.performYouTubeAdSkip();
      } else {
        this.stopAdSkipLoop();
        this.restorePreAdPlayback();
      }
    }, 250);
  }

  private stopAdSkipLoop(): void {
    if (this.adSkipTimer !== null) {
      window.clearInterval(this.adSkipTimer);
      this.adSkipTimer = null;
    }
  }

  private performYouTubeAdSkip(): void {
    if (!this.settings.autoSkipAds) return;
    const { clickedSkip } = tryClickYouTubeAdSkip();
    if (clickedSkip) {
      this.notifyAdSkipped();
      return;
    }
    void this.rpc
      .call<{ clickedSkip?: boolean }>('player.skipAd')
      .then((res) => {
        if (res?.clickedSkip) this.notifyAdSkipped();
      })
      .catch(() => {});

    const video = this.video ?? this.player.getVideo();
    if (!video || !isYouTubeAdShowing()) return;

    if (!this.preAdPlayback) {
      this.preAdPlayback = {
        muted: video.muted,
        playbackRate: video.playbackRate,
      };
    }

    try {
      video.muted = true;
      if (video.playbackRate < 8) {
        video.playbackRate = 16;
      }
    } catch {
      try {
        video.playbackRate = 4;
      } catch {
        // ignore
      }
    }

    const now = Date.now();
    if (
      Number.isFinite(video.duration) &&
      video.duration > 0.6 &&
      video.currentTime < video.duration - 0.15 &&
      now - this.lastAdJumpAt > 900
    ) {
      this.lastAdJumpAt = now;
      try {
        video.currentTime = Math.max(video.currentTime, video.duration - 0.1);
        this.notifyAdSkipped();
      } catch {
        // ignore
      }
    }
  }

  private restorePreAdPlayback(): void {
    if (!this.preAdPlayback) return;
    const saved = this.preAdPlayback;
    this.preAdPlayback = null;
    const video = this.video ?? this.player.getVideo();
    if (!video) return;
    try {
      video.muted = saved.muted;
      video.playbackRate = saved.playbackRate;
      this.set({ playbackRate: video.playbackRate });
    } catch {
      // ignore
    }
  }

  private notifyAdSkipped(): void {
    const now = Date.now();
    if (now - this.lastAdSkipToastAt < 4000) return;
    this.lastAdSkipToastAt = now;
    this.showToast('已自动跳过广告（设置中可关闭）');
  }

  private enterYouTubeCaptionsOffState(): void {
    this.loadToken += 1;
    this.autoPause.reset();
    this.cancelLoop();
    this.stopTickLoop();
    this.set({
      phase: 'captions-off',
      cues: [],
      cueCount: 0,
      currentIndex: -1,
      activeWordIndex: -1,
      passedWordCount: 0,
      error: null,
    });
  }

  private restoreCachedYouTubeReady(): void {
    if (!this.index) return;
    const video = this.video ?? this.player.getVideo();
    const time = video?.currentTime ?? 0;
    const currentIndex = this.index.highlightIndexAt(time);
    const activeCue = currentIndex >= 0 ? this.index.at(currentIndex) : undefined;
    const wordProgress = wordProgressAt(activeCue, time);
    this.set({
      phase: 'ready',
      cues: this.index.cues,
      cueCount: this.index.length,
      tracks: this.manualSubtitle ? [] : this.youtubeTracksLoaded,
      trackId: this.manualSubtitle ? null : this.youtubeTrackIdLoaded,
      title: this.youtubeTitleLoaded || this.state.title,
      currentIndex,
      activeWordIndex: wordProgress.activeIndex,
      passedWordCount: wordProgress.passedCount,
      paused: video?.paused ?? true,
      playbackRate: video?.playbackRate ?? 1,
      error: null,
      loopCueId: null,
    });
    this.autoPause.setEnabled(this.settings.autoPauseEnabled);
    if (this.settings.autoPauseEnabled) this.autoPause.arm(this.index, time);
    this.syncTickLoop();
  }

  private syncYouTubePlayerState(): void {
    if (this.disposed || !this.context) return;

    const liveVideo = this.player.getVideo();
    if (liveVideo && liveVideo !== this.video) {
      this.bindVideo(liveVideo);
      this.syncTickLoop();
    }

    if (isYouTubeAdShowing()) {
      if (this.youtubeDeferredLoadTimer) {
        window.clearTimeout(this.youtubeDeferredLoadTimer);
        this.youtubeDeferredLoadTimer = null;
      }
      if (this.state.phase !== 'ad') {
        this.enterYouTubeAdState();
      } else if (this.settings.autoSkipAds) {
        this.performYouTubeAdSkip();
        this.startAdSkipLoop();
      }
      return;
    }

    this.stopAdSkipLoop();
    this.restorePreAdPlayback();
    if (this.settings.autoSkipAds) {
      tryCloseYouTubeOverlayAd();
    }

    if (this.manualSubtitle && this.index) {
      if (this.state.phase === 'ad') {
        this.restoreCachedYouTubeReady();
      }
      return;
    }

    const captionState = getYouTubeCaptionState();
    if (captionState !== 'on') {
      if (this.youtubeDeferredLoadTimer) {
        window.clearTimeout(this.youtubeDeferredLoadTimer);
        this.youtubeDeferredLoadTimer = null;
      }
      if (captionState === 'off' && this.state.phase !== 'captions-off') {
        this.enterYouTubeCaptionsOffState();
      } else if (this.state.phase === 'ad') {
        this.enterYouTubeCaptionsOffState();
      }
      return;
    }

    if (this.state.phase === 'ad' || this.state.phase === 'captions-off') {
      if (this.index && this.youtubeVideoIdLoaded === this.context.videoId) {
        this.restoreCachedYouTubeReady();
        return;
      }
      if (!this.youtubeDeferredLoadTimer) {
        const ctx = this.context;
        const token = this.loadToken;
        this.set({ phase: 'loading', error: null });
        this.youtubeDeferredLoadTimer = window.setTimeout(() => {
          this.youtubeDeferredLoadTimer = null;
          if (this.disposed || token !== this.loadToken) return;
          if (isYouTubeAdShowing()) {
            this.enterYouTubeAdState();
            return;
          }
          if (getYouTubeCaptionState() !== 'on') {
            this.enterYouTubeCaptionsOffState();
            return;
          }
          void this.fetchYouTubeCaptions(ctx, token);
        }, 320);
      }
    }
  }

  private applyCues(cues: Cue[], extras: Partial<SubjumpUiState> = {}): void {
    this.rawCues = cues;
    const merged = this.settings.mergeSentences ? mergeSentenceCues(cues) : cues;
    // 合并后兜底再清洗一次，覆盖滚动字幕与重复句（本地导入字幕保持原样）。
    const prepared = !this.manualSubtitle ? dedupeRollingCues(merged) : merged;
    const index = new CueIndex(prepared);
    if (index.length === 0) {
      throw new SubJumpError('NO_CAPTIONS', '字幕内容为空或格式无法识别');
    }

    const video = this.video ?? this.player.getVideo();
    if (video) {
      if (this.video !== video) this.bindVideo(video);
      this.video = video;
    }

    this.index = index;
    this.cueById.clear();
    index.cues.forEach((cue, i) => this.cueById.set(cue.id, i));
    this.loopCueId = null;
    this.pendingSeek = null;
    this.autoPaused = false;

    const time = video?.currentTime ?? 0;
    const currentIndex = index.highlightIndexAt(time);
    const activeCue = currentIndex >= 0 ? index.at(currentIndex) : undefined;
    const wordProgress = wordProgressAt(activeCue, time);
    const notice = extras.notice ?? this.provider.notice ?? null;
    this.set({
      ...extras,
      phase: 'ready',
      cues: index.cues,
      cueCount: index.length,
      translationRevision: 0,
      currentIndex,
      activeWordIndex: wordProgress.activeIndex,
      passedWordCount: wordProgress.passedCount,
      paused: video?.paused ?? true,
      playbackRate: video?.playbackRate ?? 1,
      error: null,
      loopCueId: null,
      notice,
    });

    this.autoPause.setEnabled(this.settings.autoPauseEnabled);
    if (this.settings.autoPauseEnabled) this.autoPause.arm(index, time);
    this.syncTickLoop();

    if (this.settings.translationEnabled) {
      if (this.isTargetLanguageTrack()) {
        this.set({ translationNotice: '当前字幕语言与目标语言相同，已跳过翻译。' });
      } else {
        this.clearSameLanguageNotice();
        this.prioritizeTranslations(currentIndex >= 0 ? currentIndex : 0);
      }
    }
  }

  private clearSameLanguageNotice(): void {
    if (this.state.translationNotice?.includes('已跳过翻译')) {
      this.set({ translationNotice: null });
    }
  }

  /** 当前字幕是否已经是目标语言（例如中文字幕 + 中文译文）。 */
  private isTargetLanguageTrack(): boolean {
    const track = this.state.tracks.find((item) => item.id === this.state.trackId);
    if (!track) return false;
    return languageBase(track.language) === languageBase(this.settings.targetLanguage);
  }

  private showError(error: unknown): void {
    const info = describeError(error);
    const titles: Record<string, string> = {
      NO_VIDEO: '未找到播放器',
      NO_CAPTIONS: '没有可用字幕',
      FETCH_FAILED: '字幕加载失败',
      RATE_LIMITED: '请求过于频繁',
      RISK_CONTROL: '被站点风控拦截',
      UNSUPPORTED: '暂不支持',
    };
    this.set({
      phase: 'error',
      error: {
        title: titles[info.code] ?? '字幕加载失败',
        message: info.message,
        ...(info.code === 'UNKNOWN' ? {} : { detail: `错误代码：${info.code}` }),
        retryable: info.retryable,
      },
    });
  }

  private bindVideo(video: HTMLVideoElement): void {
    if (this.video === video && this.videoCleanups.length > 0) return;
    this.disposeVideoListeners();
    this.video = video;

    const add = <K extends keyof HTMLMediaElementEventMap>(
      type: K,
      handler: (event: HTMLMediaElementEventMap[K]) => void,
    ): void => {
      const listener = handler as EventListener;
      video.addEventListener(type, listener);
      this.videoCleanups.push(() => video.removeEventListener(type, listener));
    };

    add('play', () => {
      if (!this.index || this.state.phase !== 'ready') return;
      if (this.expectingHoverResume) {
        this.expectingHoverResume = false;
      } else {
        this.hoverPausedVideo = false;
      }
      this.autoPaused = false;
      if (!this.loopCueId) this.autoPause.onPlay(this.index, video.currentTime);
      if (this.state.paused) this.set({ paused: false });
      this.syncTickLoop();
    });
    add('pause', () => {
      if (this.state.phase !== 'ready') return;
      const byAuto = this.autoPaused;
      this.autoPaused = false;
      this.autoPause.onPause(byAuto);
      if (!this.state.paused) this.set({ paused: true });
      this.stopTickLoop();
    });
    add('seeking', () => {
      if (!this.index || this.state.phase !== 'ready') return;
      const time = this.effectiveTime(video);
      if (this.pendingSeek && !video.seeking && Math.abs(video.currentTime - this.pendingSeek.cueStart) >= 0.15) {
        this.pendingSeek = null;
      }
      if (!this.loopCueId) this.autoPause.onSeek(this.index, time);
      this.runTick();
    });
    add('ratechange', () => {
      if (!this.index || this.state.phase !== 'ready') return;
      if (!this.loopCueId) this.autoPause.onRateChange(this.index, video.currentTime);
      if (this.state.playbackRate !== video.playbackRate) {
        this.set({ playbackRate: video.playbackRate });
      }
    });
    add('timeupdate', () => {
      if (this.state.phase !== 'ready') return;
      if (!video.paused && !this.rafId) this.syncTickLoop();
      this.runTick();
    });
    add('ended', () => {
      this.autoPause.reset();
      if (!this.state.paused) this.set({ paused: true });
      this.stopTickLoop();
    });
  }

  private disposeVideoListeners(): void {
    for (const cleanup of this.videoCleanups) cleanup();
    this.videoCleanups = [];
  }

  private syncTickLoop(): void {
    if (this.disposed || this.state.phase !== 'ready' || !this.index) {
      this.stopTickLoop();
      return;
    }
    const video = this.video ?? this.player.getVideo();
    if (!video || (video.paused && !this.pendingSeek)) {
      this.stopTickLoop();
      return;
    }
    if (!this.rafId) {
      this.rafId = window.requestAnimationFrame(this.tickLoop);
    }
  }

  private stopTickLoop(): void {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private tickLoop = (): void => {
    this.rafId = 0;
    if (this.disposed || this.state.phase !== 'ready' || !this.index) return;
    this.runTick();
    const video = this.video ?? this.player.getVideo();
    if (video && (!video.paused || this.pendingSeek) && !this.disposed && this.state.phase === 'ready') {
      this.rafId = window.requestAnimationFrame(this.tickLoop);
    }
  };

  private effectiveTime(video: HTMLVideoElement): number {
    if (!this.pendingSeek) return video.currentTime;
    const raw = video.currentTime;
    const nearTarget = Math.abs(raw - this.pendingSeek.cueStart) < 0.08;
    const withinWindow = performance.now() < this.pendingSeek.expiresAt;
    if (
      (video.seeking && withinWindow) ||
      (nearTarget && (video.paused || withinWindow))
    ) {
      return Math.max(raw, this.pendingSeek.cueStart + 0.01);
    }
    return raw;
  }

  private runTick(): void {
    if (this.disposed || !this.index || this.state.phase !== 'ready') return;
    const video = this.player.getVideo();
    if (!video || video.readyState < 1) return;
    if (video !== this.video) this.bindVideo(video);

    let time = video.currentTime;
    if (this.pendingSeek) {
      const nearTarget = Math.abs(time - this.pendingSeek.cueStart) < 0.08;
      const withinWindow = performance.now() < this.pendingSeek.expiresAt;
      if (time >= this.pendingSeek.cueStart && !video.seeking) {
        this.pendingSeek = null;
      } else if ((video.seeking && withinWindow) || (nearTarget && (video.paused || withinWindow))) {
        time = Math.max(time, this.pendingSeek.cueStart + 0.01);
      } else if (!video.seeking) {
        this.pendingSeek = null;
      }
    }

    const currentIndex = this.index.highlightIndexAt(time);
    const activeCue = currentIndex >= 0 ? this.index.at(currentIndex) : undefined;
    const wordProgress = wordProgressAt(activeCue, time);
    const indexChanged = currentIndex !== this.state.currentIndex;

    if (
      indexChanged ||
      wordProgress.activeIndex !== this.state.activeWordIndex ||
      wordProgress.passedCount !== this.state.passedWordCount ||
      video.paused !== this.state.paused ||
      video.playbackRate !== this.state.playbackRate
    ) {
      this.set({
        currentIndex,
        activeWordIndex: wordProgress.activeIndex,
        passedWordCount: wordProgress.passedCount,
        paused: video.paused,
        playbackRate: video.playbackRate,
      });
      if (indexChanged && currentIndex >= 0) this.prioritizeTranslations(currentIndex);
    }

    if (this.loopCueId) {
      const loopIndex = this.cueById.get(this.loopCueId);
      const loopCue = loopIndex === undefined ? undefined : this.index.at(loopIndex);
      if (loopCue && time >= loopCue.end - 0.03) {
        video.currentTime = loopCue.start + 0.01;
      }
      return;
    }

    if (this.settings.autoPauseEnabled && this.autoPause.tick(time)) {
      this.autoPaused = true;
      video.pause();
      this.showToast('已到句末，自动暂停（Q 关闭）');
    }
  }

  private syncFullscreen(): void {
    const webkitFs = (document as unknown as { webkitFullscreenElement?: Element | null })
      .webkitFullscreenElement;
    const isFullscreen = Boolean(document.fullscreenElement ?? webkitFs);

    if (this.state.fullscreen === isFullscreen) return;
    if (isFullscreen) {
      this.sidebarBeforeFullscreen = this.state.sidebarVisible;
      this.set({ fullscreen: true, sidebarVisible: false });
    } else {
      this.set({
        fullscreen: false,
        sidebarVisible: this.sidebarBeforeFullscreen ?? this.state.sidebarVisible,
      });
    }
  }

  private handleSettingsChanged(next: Settings): void {
    const previous = this.settings;
    this.settings = next;

    const patch: Partial<SubjumpUiState> = {};
    if (previous.overlayEnabled !== next.overlayEnabled) patch.overlayVisible = next.overlayEnabled;
    if (previous.sidebarEnabled !== next.sidebarEnabled) patch.sidebarVisible = next.sidebarEnabled;
    if (previous.sidebarFontSize !== next.sidebarFontSize) patch.sidebarFontSize = next.sidebarFontSize;
    if (previous.sidebarScrollEffect !== next.sidebarScrollEffect) {
      patch.sidebarScrollEffect = next.sidebarScrollEffect;
    }
    if (previous.overlayFontSize !== next.overlayFontSize) patch.overlayFontSize = next.overlayFontSize;
    if (previous.overlayBgMode !== next.overlayBgMode) patch.overlayBgMode = next.overlayBgMode;
    if (previous.overlayBgOpacity !== next.overlayBgOpacity) patch.overlayBgOpacity = next.overlayBgOpacity;
    if (previous.overlayWordHighlight !== next.overlayWordHighlight) {
      patch.overlayWordHighlight = next.overlayWordHighlight;
    }
    if (previous.overlayShowTranslation !== next.overlayShowTranslation) {
      patch.overlayShowTranslation = next.overlayShowTranslation;
    }
    if (previous.overlayTranslationFirst !== next.overlayTranslationFirst) {
      patch.overlayTranslationFirst = next.overlayTranslationFirst;
    }
    if (previous.overlayBlurTranslation !== next.overlayBlurTranslation) {
      patch.overlayBlurTranslation = next.overlayBlurTranslation;
    }
    if (previous.mergeSentences !== next.mergeSentences) {
      patch.mergeSentences = next.mergeSentences;
    }
    if (previous.autoPauseEnabled !== next.autoPauseEnabled) patch.autoPauseEnabled = next.autoPauseEnabled;
    if (previous.autoSkipAds !== next.autoSkipAds) patch.autoSkipAds = next.autoSkipAds;
    if (previous.translationEnabled !== next.translationEnabled) patch.translationEnabled = next.translationEnabled;
    if (previous.targetLanguage !== next.targetLanguage) patch.targetLanguage = next.targetLanguage;
    if (previous.sidebarWidth !== next.sidebarWidth) patch.sidebarWidth = next.sidebarWidth;
    if (previous.hoverDictEnabled !== next.hoverDictEnabled) {
      patch.hoverDictEnabled = next.hoverDictEnabled;
      if (!next.hoverDictEnabled) {
        this.hoverPausedVideo = false;
        stopSpeakingClient();
      }
    }
    if (previous.hoverDictAutoPause !== next.hoverDictAutoPause) {
      patch.hoverDictAutoPause = next.hoverDictAutoPause;
      if (!next.hoverDictAutoPause) this.hoverPausedVideo = false;
    }
    if (previous.hoverDictAutoPlay !== next.hoverDictAutoPlay) {
      patch.hoverDictAutoPlay = next.hoverDictAutoPlay;
    }
    if (previous.phraseUnderlineEnabled !== next.phraseUnderlineEnabled) {
      patch.phraseUnderlineEnabled = next.phraseUnderlineEnabled;
    }
    if (previous.downloadQuality !== next.downloadQuality) {
      patch.downloadQuality = next.downloadQuality;
    }
    if (previous.theme !== next.theme) patch.theme = next.theme;
    if (!shortcutsEqual(previous.shortcuts, next.shortcuts)) {
      patch.shortcuts = resolveShortcuts(next);
    }
    if (Object.keys(patch).length > 0) this.set(patch);

    if (previous.autoPauseEnabled !== next.autoPauseEnabled) {
      this.autoPause.setEnabled(next.autoPauseEnabled);
      if (next.autoPauseEnabled && this.index) {
        this.autoPause.arm(this.index, this.video?.currentTime ?? 0);
      }
    }

    if (previous.autoSkipAds !== next.autoSkipAds) {
      if (!next.autoSkipAds) {
        this.stopAdSkipLoop();
        this.restorePreAdPlayback();
      } else if (isYouTubeAdShowing()) {
        this.performYouTubeAdSkip();
        this.startAdSkipLoop();
      }
    }

    if (
      previous.mergeSentences !== next.mergeSentences &&
      this.rawCues.length > 0 &&
      this.state.phase === 'ready'
    ) {
      this.reapplyCuesForMergeToggle();
    }

    if (previous.translationEnabled && !next.translationEnabled) {
      this.queue?.clear();
      this.clearLoadingTranslations();
    }

    const translationConfigChanged =
      previous.engine !== next.engine ||
      previous.sourceLanguage !== next.sourceLanguage ||
      previous.targetLanguage !== next.targetLanguage;

    if (next.translationEnabled) {
      if (translationConfigChanged) {
        void this.prepareTranslator();
        this.resetTranslations();
      } else if (!previous.translationEnabled) {
        this.prioritizeTranslations(this.state.currentIndex >= 0 ? this.state.currentIndex : 0);
      }
    } else if (translationConfigChanged) {
      void this.prepareTranslator();
    }
  }

  private async prepareTranslator(): Promise<void> {
    const seq = (this.translatorSeq += 1);
    let notice: string | null = null;
    this.builtinStatus = 'unknown';

    if (this.settings.engine === 'chrome-builtin') {
      try {
        const availability = await this.rpc.call<PageBuiltinAvailability>('builtin.availability', {
          source: this.settings.sourceLanguage,
          target: this.settings.targetLanguage,
        });
        if (seq !== this.translatorSeq) return;
        this.builtinStatus = availability.status;
        if (availability.status !== 'ready') {
          notice = `${availability.detail ?? 'Chrome 内置翻译语言包未就绪'}；已临时回退 Google 翻译。可在设置页下载语言包。`;
        }
      } catch {
        if (seq !== this.translatorSeq) return;
        this.builtinStatus = 'unavailable';
        notice = 'Chrome 内置翻译不可用，已临时回退 Google 翻译。';
      }
    }

    const sameLanguage =
      this.settings.translationEnabled && this.isTargetLanguageTrack();
    this.set({
      translationNotice: sameLanguage
        ? '当前字幕语言与目标语言相同，已跳过翻译。'
        : notice,
      engineLabel: this.engineLabel(),
    });
  }

  private engineLabel(): string {
    if (this.settings.engine === 'chrome-builtin') {
      return this.builtinStatus === 'ready' ? 'Chrome 内置' : 'Google（回退）';
    }
    return SHORT_ENGINE_LABELS[this.settings.engine] ?? ENGINE_LABELS[this.settings.engine];
  }

  private effectiveEngine(): 'chrome-builtin' | RemoteEngineId {
    if (this.settings.engine === 'chrome-builtin') {
      return this.builtinStatus === 'ready' ? 'chrome-builtin' : 'google';
    }
    return this.settings.engine;
  }

  private async hydrateTranslationCache(): Promise<void> {
    let entries: Record<string, string> = {};
    try {
      const stored = await browser.storage.local.get(TRANSLATION_CACHE_KEY);
      const raw = stored[TRANSLATION_CACHE_KEY];
      if (raw && typeof raw === 'object') entries = raw as Record<string, string>;
    } catch {
      entries = {};
    }
    this.translationCache = new TranslationCache({
      maxEntries: 5000,
      onDirty: () => this.scheduleCachePersist(),
    });
    this.translationCache.hydrate(entries);
  }

  private scheduleCachePersist(): void {
    this.cacheDirty = true;
    if (this.cachePersistTimer) return;
    this.cachePersistTimer = window.setTimeout(() => {
      this.cachePersistTimer = null;
      this.flushTranslationCache();
    }, 1500);
  }

  private flushTranslationCache(): void {
    if (this.cachePersistTimer) {
      window.clearTimeout(this.cachePersistTimer);
      this.cachePersistTimer = null;
    }
    if (!this.cacheDirty || !this.translationCache) return;
    this.cacheDirty = false;
    const entries = this.translationCache.exportRecentEntries(2_000_000, 5000);
    void browser.storage.local
      .set({ [TRANSLATION_CACHE_KEY]: entries })
      .catch(() => {});
  }

  private createTranslationQueue(): TranslationQueue {
    const isHardFailure = (error: Error): boolean =>
      error instanceof TranslationRequestError &&
      (error.code === 'rate-limit' || error.code === 'config' || error.code === 'permission');

    return new TranslationQueue({
      concurrency: 1,
      batchSize: TRANSLATE_BATCH_SIZE,
      maxBatchChars: TRANSLATE_BATCH_MAX_CHARS,
      minIntervalMs: () => (this.effectiveEngine() === 'google' ? GOOGLE_PACE_MS : 0),
      maxRetries: 2,
      retryDelaysMs: [500, 2000],
      breakerThreshold: 3,
      breakerCooldownMs: 30_000,
      translateBatch: (texts) => this.translateBatch(texts),
      isRetryable: (error) => !isHardFailure(error),
      shouldTripBreakerImmediately: (error) => isHardFailure(error),
      onResult: (id, translated) => this.applyTranslation(id, translated),
      onError: (id, error) => {
        const index = this.cueById.get(id);
        const cue = index === undefined ? undefined : this.index?.at(index);
        if (cue) cue.translating = 'error';
        this.scheduleTranslationFlush({ translationNotice: `翻译失败：${error.message}` });
      },
      onBreaker: (_until, lastError) => {
        if (this.index) {
          for (const cue of this.index.cues) {
            if (cue.translating === 'loading') cue.translating = 'error';
          }
        }
        this.bumpTranslations({
          translationNotice: this.formatBreakerNotice(lastError),
        });
      },
    });
  }

  private formatBreakerNotice(lastError?: Error): string {
    if (lastError instanceof TranslationRequestError) {
      if (lastError.code === 'rate-limit') {
        if (this.effectiveEngine() === 'google') {
          return 'Google 翻译触发限流（302/429），已暂停 30 秒。可切换代理节点、点击失败译文重试，或在设置页改用 Chrome 内置翻译或其他引擎。';
        }
        return '翻译服务触发限流（429），已暂停 30 秒。点击失败的译文可重试。';
      }
      if (lastError.code === 'config' || lastError.code === 'permission') {
        return `${lastError.message}。点击失败的译文可重试。`;
      }
      return `翻译服务连续失败（${lastError.message}），已暂停 30 秒。点击失败的译文可重试。`;
    }
    return '翻译服务连续失败，已暂停 30 秒。点击失败的译文可重试。';
  }

  private isFailureNotice(notice: string | null): boolean {
    if (!notice) return false;
    return (
      !notice.includes('已跳过翻译') &&
      !notice.includes('回退 Google')
    );
  }

  private async translateBatch(texts: string[]): Promise<string[]> {
    if (texts.length === 0) return [];
    const engine = this.effectiveEngine();
    const results = new Array<string>(texts.length);
    const missingTexts: string[] = [];
    const missingMap = new Map<string, number[]>();

    for (let i = 0; i < texts.length; i += 1) {
      const text = texts[i] ?? '';
      const cached = this.translationCache?.get(
        engine,
        this.settings.sourceLanguage,
        this.settings.targetLanguage,
        text,
      );
      if (cached) {
        results[i] = cached;
        continue;
      }
      const indices = missingMap.get(text);
      if (indices) {
        indices.push(i);
      } else {
        missingMap.set(text, [i]);
        missingTexts.push(text);
      }
    }

    if (missingTexts.length === 0) return results;

    let translatedMissing: string[];
    if (engine === 'chrome-builtin') {
      try {
        translatedMissing = await this.rpc.call<string[]>('builtin.translate', {
          texts: missingTexts,
          source: this.settings.sourceLanguage,
          target: this.settings.targetLanguage,
        });
      } catch {
        this.builtinStatus = 'unavailable';
        this.set({
          translationNotice: 'Chrome 内置翻译调用失败，已回退 Google。',
          engineLabel: this.engineLabel(),
        });
        return this.translateBatch(texts);
      }
    } else {
      const request: BackgroundRequest = {
        type: 'subjump:translate',
        engine,
        texts: missingTexts,
        source: this.settings.sourceLanguage,
        target: this.settings.targetLanguage,
      };
      const response = (await browser.runtime.sendMessage(request)) as
        | BackgroundResponse
        | undefined;
      if (!response || !response.ok) {
        if (response?.code === 'permission' && !this.permissionNoticeShown) {
          this.permissionNoticeShown = true;
          this.showToast('翻译服务未授权，请到 SubJump 设置页完成授权');
        }
        throw new TranslationRequestError(
          response?.error || '翻译服务无响应',
          response?.code ?? 'network',
        );
      }
      translatedMissing = response.texts;
    }

    for (let i = 0; i < missingTexts.length; i += 1) {
      const sourceText = missingTexts[i]!;
      const translated = translatedMissing[i] ?? '';
      const targetIndices = missingMap.get(sourceText) ?? [];
      for (const idx of targetIndices) {
        results[idx] = translated;
      }
    }
    return results;
  }

  /**
   * 下载离线视频前补全所有缺失译文，保证离线字幕是完整双语。
   * 仅在开启翻译且字幕语言与目标语言不同时执行；失败句保留原文。
   */
  private async pretranslateCuesForDownload(
    cues: Cue[],
    signal: AbortSignal,
    onProgress: (done: number, total: number) => void,
  ): Promise<{ failed: number; error?: string }> {
    if (!this.settings.translationEnabled || cues.length === 0 || this.isTargetLanguageTrack()) {
      return { failed: 0 };
    }

    const engine = this.effectiveEngine();
    const pending: Cue[] = [];
    for (const cue of cues) {
      if (cue.translation?.trim()) continue;
      const cached = this.translationCache?.get(
        engine,
        this.settings.sourceLanguage,
        this.settings.targetLanguage,
        cue.text,
      );
      if (cached) {
        cue.translation = cached;
        delete cue.translating;
        continue;
      }
      if (cue.text.trim()) pending.push(cue);
    }

    const total = pending.length;
    if (total === 0) return { failed: 0 };

    const chunks: Cue[][] = [];
    let currentChunk: Cue[] = [];
    let currentChars = 0;
    for (const cue of pending) {
      const nextChars = currentChars + (currentChunk.length > 0 ? 1 : 0) + cue.text.length;
      if (
        currentChunk.length > 0 &&
        (currentChunk.length >= TRANSLATE_BATCH_SIZE || nextChars > TRANSLATE_BATCH_MAX_CHARS)
      ) {
        chunks.push(currentChunk);
        currentChunk = [];
        currentChars = 0;
      }
      currentChunk.push(cue);
      currentChars += (currentChunk.length > 1 ? 1 : 0) + cue.text.length;
    }
    if (currentChunk.length > 0) chunks.push(currentChunk);

    let done = 0;
    let failed = 0;
    let consecutiveFailures = 0;
    let breakerTripped = false;
    let lastErrorMessage = '';

    onProgress(0, total);

    const isHardFailure = (error: unknown): boolean =>
      error instanceof TranslationRequestError &&
      (error.code === 'rate-limit' || error.code === 'config' || error.code === 'permission');

    for (let c = 0; c < chunks.length && !breakerTripped; c += 1) {
      if (signal.aborted) throw new DOMException('已取消下载', 'AbortError');
      if (c > 0 && this.effectiveEngine() === 'google') {
        await abortableSleep(GOOGLE_PACE_MS, signal);
      }
      const chunk = chunks[c]!;
      let lastError: Error | null = null;
      let succeeded = false;

      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (signal.aborted) throw new DOMException('已取消下载', 'AbortError');
        try {
          const translatedList = await this.translateBatch(chunk.map((item) => item.text));
          if (signal.aborted) throw new DOMException('已取消下载', 'AbortError');
          const activeEngine = this.effectiveEngine();
          for (let i = 0; i < chunk.length; i += 1) {
            const cue = chunk[i]!;
            const translated = (translatedList[i] ?? '').trim();
            if (translated) {
              cue.translation = translated;
              delete cue.translating;
              this.translationCache?.set(
                activeEngine,
                this.settings.sourceLanguage,
                this.settings.targetLanguage,
                cue.text,
                translated,
              );
            } else {
              failed += 1;
            }
          }
          consecutiveFailures = 0;
          succeeded = true;
          break;
        } catch (error) {
          if ((error as Error).name === 'AbortError') throw error;
          lastError = error as Error;
          if (isHardFailure(error)) break;
          if (attempt === 0) {
            await abortableSleep(600, signal);
          }
        }
      }

      if (!succeeded) {
        failed += chunk.length;
        lastErrorMessage = lastError?.message ?? '翻译失败';
        consecutiveFailures += 1;
        if (isHardFailure(lastError) || consecutiveFailures >= 3) {
          breakerTripped = true;
        }
      }

      done += chunk.length;
      onProgress(done, total);
    }

    if (breakerTripped) {
      failed = pending.filter((cue) => !cue.translation?.trim()).length;
    }
    for (const cue of pending) {
      if (cue.translating === 'loading') delete cue.translating;
    }
    if (done > 0 || failed > 0) this.bumpTranslations();
    return { failed, ...(failed > 0 && lastErrorMessage ? { error: lastErrorMessage } : {}) };
  }

  private applyTranslation(cueId: string, translated: string): void {
    if (!this.index) return;
    const index = this.cueById.get(cueId);
    const cue = index === undefined ? undefined : this.index.at(index);
    if (!cue) return;
    cue.translation = translated;
    delete cue.translating;
    this.translationCache?.set(
      this.effectiveEngine(),
      this.settings.sourceLanguage,
      this.settings.targetLanguage,
      cue.text,
      translated,
    );
    if (this.isFailureNotice(this.state.translationNotice)) {
      this.scheduleTranslationFlush({ translationNotice: null });
    } else {
      this.scheduleTranslationFlush();
    }
  }

  private prioritizeTranslations(center: number): void {
    if (!this.settings.translationEnabled || !this.index || !this.queue) return;
    if (this.index.length === 0 || this.isTargetLanguageTrack()) return;

    const engine = this.effectiveEngine();
    const breakerActive = this.queue.breakerActive;
    const cues = this.index.cues;
    const start = Math.max(0, center - 20);
    const end = Math.min(cues.length - 1, center + 20);
    const items: Array<{ id: string; text: string; priority: number }> = [];
    let changed = false;

    for (let i = start; i <= end; i += 1) {
      const cue = cues[i];
      if (!cue || cue.translation || cue.translating === 'loading' || cue.translating === 'error') {
        continue;
      }
      const cached = this.translationCache?.get(
        engine,
        this.settings.sourceLanguage,
        this.settings.targetLanguage,
        cue.text,
      );
      if (cached) {
        cue.translation = cached;
        delete cue.translating;
        changed = true;
        continue;
      }
      if (breakerActive) continue;
      cue.translating = 'loading';
      items.push({ id: cue.id, text: cue.text, priority: Math.abs(i - center) });
      changed = true;
    }

    if (items.length > 0) this.queue.enqueue(items);
    if (changed) this.bumpTranslations();
  }

  private clearLoadingTranslations(): void {
    if (!this.index) return;
    let changed = false;
    for (const cue of this.index.cues) {
      if (cue.translating === 'loading') {
        delete cue.translating;
        changed = true;
      }
    }
    if (changed) this.bumpTranslations();
  }

  private resetTranslations(): void {
    this.queue?.clear();
    if (!this.index) return;
    for (const cue of this.index.cues) {
      delete cue.translation;
      delete cue.translating;
    }
    this.bumpTranslations();
    this.prioritizeTranslations(this.state.currentIndex >= 0 ? this.state.currentIndex : 0);
  }

  private reapplyCuesForMergeToggle(): void {
    if (this.rawCues.length === 0) return;
    this.queue?.clear();
    this.applyCues(this.rawCues);
  }

  private currentCue(): Cue | undefined {
    if (!this.index) return undefined;
    const video = this.video ?? this.player.getVideo();
    if (!video) return undefined;
    const index = this.index.indexAt(this.effectiveTime(video));
    return index >= 0 ? this.index.at(index) : undefined;
  }

  private seekToIndex(index: number, forcePlay = false, forLoop = false): void {
    if (!this.index) return;
    const cue = this.index.at(index);
    const video = this.video ?? this.player.getVideo();
    if (!cue || !video) return;
    this.hoverPausedVideo = false;
    this.cancelLoop();
    const wasPaused = video.paused;
    const cueSpan = Math.max(0, cue.end - cue.start);
    const offset = cueSpan > 0.12 ? 0.05 : Math.min(0.02, cueSpan * 0.25);
    const targetTime = cue.start + offset;
    this.pendingSeek = {
      index,
      cueStart: cue.start,
      expiresAt: performance.now() + 600,
    };
    video.currentTime = targetTime;
    if (forLoop) this.autoPause.reset();
    else this.autoPause.onSeek(this.index, cue.start);
    if (forcePlay || !wasPaused) void video.play().catch(() => {});
    const wordProgress = wordProgressAt(cue, targetTime);
    this.set({
      currentIndex: index,
      activeWordIndex: wordProgress.activeIndex,
      passedWordCount: wordProgress.passedCount,
    });
    this.syncTickLoop();
    this.prioritizeTranslations(index);
  }

  private cancelLoop(): void {
    if (!this.loopCueId) return;
    this.loopCueId = null;
    this.set({ loopCueId: null });
  }

  prev = (): void => {
    if (!this.index || this.state.phase !== 'ready') return;
    const video = this.video ?? this.player.getVideo();
    if (!video) return;
    const target = this.index.prevIndex(this.effectiveTime(video));
    if (target < 0) {
      this.showToast('已经是第一句');
      return;
    }
    this.seekToIndex(target);
  };

  next = (): void => {
    if (!this.index || this.state.phase !== 'ready') return;
    const video = this.video ?? this.player.getVideo();
    if (!video) return;
    const target = this.index.nextIndex(this.effectiveTime(video));
    if (target < 0) {
      this.showToast('已经是最后一句');
      return;
    }
    this.seekToIndex(target);
  };

  replay = (): void => {
    if (!this.index || this.state.phase !== 'ready') return;
    const video = this.video ?? this.player.getVideo();
    if (!video) return;
    const index = this.index.indexAt(this.effectiveTime(video));
    if (index < 0) return;
    this.seekToIndex(index, true);
  };

  jumpTo = (index: number): void => {
    if (this.state.phase !== 'ready') return;
    // 与方案一致：跳转保持当前播放/暂停状态
    this.seekToIndex(index, false);
  };

  togglePlay = (): void => {
    const video = this.video ?? this.player.getVideo();
    if (!video) return;
    this.hoverPausedVideo = false;
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  setRate = (rate: number): void => {
    this.player.setRate(rate);
    const actualRate = this.player.getRate();
    this.set({ playbackRate: actualRate });
    if (this.index && this.state.phase === 'ready') {
      this.autoPause.onRateChange(this.index, this.video?.currentTime ?? 0);
    }
    this.showToast(`播放速度 ${actualRate}x`);
  };

  toggleAutoPause = (): void => {
    const enabled = !this.autoPause.isEnabled;
    const time = this.video?.currentTime ?? 0;
    this.autoPause.setEnabled(enabled);
    if (enabled && this.index && !this.loopCueId) this.autoPause.arm(this.index, time);
    this.applySettingPatch({ autoPauseEnabled: enabled });
    this.showToast(enabled ? '句末自动暂停：开' : '句末自动暂停：关');
  };

  toggleLoopCurrent = (): void => {
    if (this.state.phase !== 'ready') return;
    const cue = this.currentCue();
    if (!cue || !this.index) return;
    const index = this.cueById.get(cue.id);
    if (index === undefined) return;
    this.toggleLoopAt(index);
  };

  toggleLoopAt = (index: number): void => {
    if (!this.index) return;
    const cue = this.index.at(index);
    if (!cue) return;
    if (this.loopCueId === cue.id) {
      this.cancelLoop();
      const video = this.video ?? this.player.getVideo();
      if (this.settings.autoPauseEnabled && video) {
        this.autoPause.arm(this.index, video.currentTime);
      }
      this.showToast('已关闭单句循环');
      return;
    }
    this.seekToIndex(index, true, true);
    this.loopCueId = cue.id;
    this.set({ loopCueId: cue.id });
    this.showToast('单句循环：按 R 关闭');
  };

  toggleOverlay = (): void => {
    const visible = !this.state.overlayVisible;
    this.applySettingPatch({ overlayEnabled: visible }, { overlayVisible: visible });
  };

  toggleSidebar = (): void => {
    const visible = !this.state.sidebarVisible;
    if (this.state.fullscreen) {
      this.set({ sidebarVisible: visible });
    } else {
      this.applySettingPatch({ sidebarEnabled: visible }, { sidebarVisible: visible });
    }
  };

  setTheme = (theme: Settings['theme']): void => {
    this.applySettingPatch({ theme });
  };

  setSidebarFontSize = (size: number): void => {
    this.applySettingPatch({ sidebarFontSize: Math.min(24, Math.max(12, Math.round(size))) });
  };

  setSidebarScrollEffect = (effect: SidebarScrollEffect): void => {
    this.applySettingPatch({ sidebarScrollEffect: normalizeScrollEffect(effect) });
  };

  getPlaybackTime = (): number | null => {
    const video = this.video ?? this.player.getVideo();
    if (!video || !Number.isFinite(video.currentTime)) return null;
    return video.currentTime;
  };

  setOverlayFontSize = (size: number): void => {
    this.applySettingPatch({ overlayFontSize: Math.min(36, Math.max(14, Math.round(size))) });
  };

  setOverlayBgMode = (mode: OverlayBgMode): void => {
    this.applySettingPatch({ overlayBgMode: mode });
  };

  setOverlayBgOpacity = (opacity: number): void => {
    this.applySettingPatch({ overlayBgOpacity: Math.min(85, Math.max(0, Math.round(opacity))) });
  };

  setOverlayWordHighlight = (style: WordHighlightStyle): void => {
    this.applySettingPatch({ overlayWordHighlight: style });
  };

  setOverlayShowTranslation = (value: boolean): void => {
    this.applySettingPatch({ overlayShowTranslation: value });
  };

  setOverlayTranslationFirst = (value: boolean): void => {
    this.applySettingPatch({ overlayTranslationFirst: value });
  };

  setOverlayBlurTranslation = (value: boolean): void => {
    this.applySettingPatch({ overlayBlurTranslation: value });
  };

  setMergeSentences = (value: boolean): void => {
    this.applySettingPatch({ mergeSentences: value });
    if (this.rawCues.length > 0 && this.state.phase === 'ready') {
      this.reapplyCuesForMergeToggle();
    }
    this.showToast(value ? '智能合并断句：开' : '智能合并断句：关');
  };

  toggleTranslation = (): void => {
    const enabled = !this.settings.translationEnabled;
    this.applySettingPatch({ translationEnabled: enabled });
    if (enabled) {
      if (this.isTargetLanguageTrack()) {
        this.set({ translationNotice: '当前字幕语言与目标语言相同，已跳过翻译。' });
      } else {
        this.clearSameLanguageNotice();
        this.prioritizeTranslations(this.state.currentIndex >= 0 ? this.state.currentIndex : 0);
      }
    } else {
      this.queue?.clear();
      this.clearLoadingTranslations();
    }
    this.showToast(enabled ? '译文：开' : '译文：关');
  };

  retryTranslation = (index: number): void => {
    if (!this.index) return;
    const cue = this.index.at(index);
    if (!cue) return;
    this.queue?.resetBreaker();
    const cues = this.index.cues;
    const start = Math.max(0, index - 20);
    const end = Math.min(cues.length - 1, index + 20);
    for (let i = start; i <= end; i += 1) {
      const target = cues[i];
      if (target && target.translating === 'error') {
        delete target.translating;
      }
    }
    delete cue.translation;
    delete cue.translating;
    if (this.isFailureNotice(this.state.translationNotice)) {
      this.set({ translationNotice: null });
    }
    this.prioritizeTranslations(index);
    this.showToast('正在重试翻译');
  };

  retry = (): void => {
    void this.loadVideo();
  };

  dismissError = (): void => {
    this.set({ phase: 'idle', error: null });
  };

  loadSubtitleFile = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const cues = parseSubtitleFile(text);
      this.loadToken += 1;
      this.queue?.clear();
      this.manualSubtitle = true;
      this.youtubeVideoIdLoaded = this.context?.videoId ?? null;
      this.applyCues(cues, {
        tracks: [],
        trackId: null,
        title: this.state.title || document.title,
        notice: `已加载本地字幕：${file.name}`,
      });
      this.showToast(`已加载 ${this.index?.length ?? cues.length} 句本地字幕`);
    } catch (error) {
      this.showToast(`字幕文件加载失败：${(error as Error).message}`);
    }
  };

  setTrack = async (trackId: string): Promise<void> => {
    const track = this.state.tracks.find((item) => item.id === trackId);
    const context = this.context;
    if (!track || !context) return;

    const token = (this.loadToken += 1);
    this.queue?.clear();
    this.rawCues = [];
    this.pendingSeek = null;
    this.set({
      phase: 'loading',
      trackId,
      cues: [],
      cueCount: 0,
      translationRevision: 0,
      currentIndex: -1,
      activeWordIndex: -1,
      passedWordCount: 0,
      loopCueId: null,
      error: null,
    });
    try {
      const cues = await this.provider.fetchCues(context, track);
      if (token !== this.loadToken) return;
      this.youtubeVideoIdLoaded = context.videoId;
      this.youtubeTrackIdLoaded = trackId;
      this.applyCues(cues, { trackId });
    } catch (error) {
      if (token !== this.loadToken) return;
      if (isYouTubeAdShowing()) {
        this.enterYouTubeAdState();
        return;
      }
      if (getYouTubeCaptionState() !== 'on' && !this.manualSubtitle) {
        this.enterYouTubeCaptionsOffState();
        return;
      }
      this.showError(error);
    }
  };

  setSidebarWidth = (width: number): void => {
    this.applySettingPatch({ sidebarWidth: Math.min(600, Math.max(280, Math.round(width))) });
  };

  setDownloadQuality = (quality: DownloadQuality): void => {
    this.applySettingPatch({ downloadQuality: quality });
  };

  setHoverDictEnabled = (value: boolean): void => {
    this.applySettingPatch({ hoverDictEnabled: value });
    if (!value) {
      this.hoverPausedVideo = false;
      stopSpeakingClient();
    }
  };

  setHoverDictAutoPause = (value: boolean): void => {
    this.applySettingPatch({ hoverDictAutoPause: value });
    if (!value) this.hoverPausedVideo = false;
  };

  setPhraseUnderlineEnabled = (value: boolean): void => {
    this.applySettingPatch({ phraseUnderlineEnabled: value });
  };

  setHoverDictAutoPlay = (value: boolean): void => {
    this.applySettingPatch({ hoverDictAutoPlay: value });
  };

  pauseForHover = (): boolean => {
    if (!this.settings.hoverDictEnabled || !this.settings.hoverDictAutoPause) return false;
    const video = this.video ?? this.player.getVideo();
    if (!video) return false;
    if (!video.paused) {
      this.hoverPausedVideo = true;
      this.player.pause();
      return true;
    }
    return this.hoverPausedVideo;
  };

  resumeFromHover = (): void => {
    if (!this.hoverPausedVideo) return;
    this.hoverPausedVideo = false;
    const video = this.video ?? this.player.getVideo();
    if (!video || !video.paused) return;
    this.expectingHoverResume = true;
    void video
      .play()
      .catch(() => {
        this.expectingHoverResume = false;
      });
    window.setTimeout(() => {
      this.expectingHoverResume = false;
    }, 150);
  };

  toggleAutoSkipAds = (): void => {
    const enabled = !this.settings.autoSkipAds;
    this.applySettingPatch({ autoSkipAds: enabled });
    if (!enabled) {
      this.stopAdSkipLoop();
      this.restorePreAdPlayback();
    } else if (isYouTubeAdShowing()) {
      this.performYouTubeAdSkip();
      this.startAdSkipLoop();
    }
    this.showToast(enabled ? '自动跳过广告：开' : '自动跳过广告：关');
  };

  downloadSubtitles = (format: 'srt' | 'vtt' = 'srt', includeTranslation = true): void => {
    if (!this.index || this.index.length === 0) {
      this.showToast('当前没有可下载的字幕');
      return;
    }
    const cues = this.index.cues;
    const content =
      format === 'vtt'
        ? cuesToVtt(cues, { includeTranslation })
        : cuesToSrt(cues, { includeTranslation });
    const baseName = sanitizeDownloadFilename(
      this.state.title || this.context?.videoId || 'subjump-subtitles',
    );
    const filename = `${baseName}.${format}`;
    downloadText(filename, content);
    this.showToast(`已下载字幕：${filename}`);
  };

  downloadVideo = async (): Promise<void> => {
    if (this.state.videoDownload) {
      this.cancelVideoDownload();
      return;
    }
    const ctx = this.context;
    if (!ctx) {
      this.showToast('当前页面没有可下载的视频');
      return;
    }
    if (isYouTubeAdShowing()) {
      this.showToast('正在播放广告，请等待广告结束后再下载视频');
      return;
    }

    const controller = new AbortController();
    this.videoDownloadAbort = controller;
    this.set({
      videoDownload: { progress: 0, statusText: '准备下载…' },
    });

    try {
      const video = this.video ?? this.player.getVideo();
      const activeTrack = this.state.tracks.find((item) => item.id === this.state.trackId);
      const cues = this.index ? [...this.index.cues] : [];

      let translationWarning = '';
      if (this.settings.translationEnabled && !this.isTargetLanguageTrack() && cues.length > 0) {
        this.queue?.clear();
        this.clearLoadingTranslations();
        const translationResult = await this.pretranslateCuesForDownload(
          cues,
          controller.signal,
          (done, total) => {
            if (this.videoDownloadAbort !== controller) return;
            this.set({
              videoDownload: {
                progress: 0,
                statusText: `补全译文 ${done}/${total}…`,
              },
            });
          },
        );
        if (translationResult.failed > 0) {
          translationWarning = `；${translationResult.failed} 句译文补全失败${
            translationResult.error ? `（${translationResult.error}）` : ''
          }`;
        }
      }

      const result = await downloadVideoToOffline({
        site: this.site,
        videoId: ctx.videoId,
        url: ctx.url,
        title: this.state.title || document.title.replace(/\s*-\s*YouTube\s*$/, '') || ctx.videoId,
        duration: video && Number.isFinite(video.duration) ? video.duration : this.index?.totalDuration() ?? 0,
        ...(activeTrack?.label ? { trackLabel: activeTrack.label } : {}),
        ...(activeTrack?.language ? { language: activeTrack.language } : {}),
        cues: cues.map((cue) => {
          const clean = { ...cue };
          delete clean.translating;
          return clean;
        }),
        videoElement: video,
        rpc: this.rpc,
        quality: this.settings.downloadQuality,
        signal: controller.signal,
        onProgress: (info) => {
          if (this.videoDownloadAbort !== controller) return;
          this.set({
            videoDownload: {
              progress: info.progress,
              statusText: info.statusText,
            },
          });
        },
      });
      this.set({ offlineSaved: true, videoDownload: null });
      const qualityLabel = result.videoHeight ? `${result.videoHeight}p · ` : '';
      this.showToast(
        `已离线保存 ${qualityLabel}（${formatBytes(result.totalBytes)}），无网也能在插件中浏览跳句${translationWarning}`,
        translationWarning ? 5200 : TOAST_MS,
      );
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        this.showToast('已取消视频下载');
      } else {
        this.showToast(`视频下载失败：${(error as Error).message}`, 5200);
      }
    } finally {
      if (this.videoDownloadAbort === controller) {
        this.videoDownloadAbort = null;
        this.set({ videoDownload: null });
      }
    }
  };

  cancelVideoDownload = (): void => {
    this.videoDownloadAbort?.abort();
  };

  openOfflineLibrary = (): void => {
    const id = this.context ? offlineVideoId(this.site, this.context.videoId) : undefined;
    void browser.runtime
      .sendMessage({
        type: 'subjump:open-library',
        ...(this.state.offlineSaved && id ? { videoId: id } : {}),
      } satisfies BackgroundRequest)
      .catch(() => {});
  };

  private async refreshOfflineSaved(ctx: VideoContext): Promise<void> {
    const id = offlineVideoId(ctx.site, ctx.videoId);
    try {
      const response = (await browser.runtime.sendMessage({
        type: 'subjump:offline-check',
        id,
      } satisfies BackgroundRequest)) as BackgroundResponse | undefined;
      if (this.context?.videoId === ctx.videoId && response?.ok) {
        this.set({ offlineSaved: Boolean(response.exists) });
      }
    } catch {
      // ignore
    }
  }

  openOptions = (): void => {
    void browser.runtime
      .sendMessage({ type: 'subjump:open-options' } satisfies BackgroundRequest)
      .catch(() => browser.runtime.openOptionsPage());
  };

  private showToast(text: string, durationMs = TOAST_MS): void {
    const id = (this.toastId += 1);
    this.set({ toast: { id, text } });
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      if (this.state.toast?.id === id) this.set({ toast: null });
    }, durationMs);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopTickLoop();
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    if (this.reloadTimer) window.clearTimeout(this.reloadTimer);
    if (this.youtubeDeferredLoadTimer) window.clearTimeout(this.youtubeDeferredLoadTimer);
    this.stopAdSkipLoop();
    this.restorePreAdPlayback();
    this.stopYouTubeWatcher();
    this.videoDownloadAbort?.abort();
    this.hoverPausedVideo = false;
    this.expectingHoverResume = false;
    stopSpeakingClient();
    this.queue?.dispose();
    this.flushTranslationCache();
    this.disposeVideoListeners();
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
  }
}
