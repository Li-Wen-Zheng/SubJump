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
  pickBilibiliTrack,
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
  patchSettings,
  resolveShortcuts,
  watchSettings,
  type OverlayBgMode,
  type Settings,
  type WordHighlightStyle,
} from '@/storage/settings';
import { Store, createInitialState, type SubjumpUiState } from '@/ui/state';
import type { SubjumpActions } from '@/ui/actions';
import { stopSpeakingClient } from '@/dict/client';
import { bindShortcuts } from '@/content/shortcuts';
import {
  getYouTubeCaptionState,
  isYouTubeAdShowing,
  tryClickBilibiliAdSkip,
  tryClickYouTubeAdSkip,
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
  getCid?: () => string | undefined;
}

interface ControllerOptions {
  site: Site;
  provider: CaptionProvider;
  player: DomPlayerAdapter;
  rpc: PageRpcClient;
}

type BuiltinStatus = 'unknown' | 'ready' | 'needs-setup' | 'unavailable';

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
  private pendingCacheEntries: Record<string, string> | null = null;

  private toastId = 0;
  private toastTimer: number | null = null;
  private rafId = 0;
  private loadToken = 0;
  private started = false;
  private disposed = false;
  private lastLocationKey = '';
  private reloadTimer: number | null = null;
  private sidebarBeforeFullscreen: boolean | null = null;
  private bilibiliHintShown = false;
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
        downloadQuality: DEFAULT_SETTINGS.downloadQuality,
        theme: DEFAULT_SETTINGS.theme,
        shortcuts: resolveShortcuts(DEFAULT_SETTINGS, this.site),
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

  private bump(): void {
    this.store.setState((state) => ({ version: state.version + 1 }));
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

    this.rafId = window.requestAnimationFrame(this.tickLoop);
  }

  private applySettingsSnapshot(): void {
    this.set({
      overlayVisible: this.settings.overlayEnabled,
      sidebarVisible: this.settings.sidebarEnabled,
      sidebarFontSize: this.settings.sidebarFontSize,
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
      downloadQuality: this.settings.downloadQuality,
      theme: this.settings.theme,
      shortcuts: resolveShortcuts(this.settings, this.site),
    });
  }

  private bindGlobalEvents(): void {
    this.unbindShortcuts = bindShortcuts({
      site: this.site,
      getMap: () => resolveShortcuts(this.settings, this.site),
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
    this.cleanups.push(() => document.removeEventListener('fullscreenchange', fullscreenHandler));

    const navHandler = (): void => this.maybeReloadForNavigation();
    window.addEventListener('popstate', navHandler);
    window.addEventListener('yt-navigate-finish', navHandler);
    this.cleanups.push(() => {
      window.removeEventListener('popstate', navHandler);
      window.removeEventListener('yt-navigate-finish', navHandler);
    });

    this.lastLocationKey = this.locationKey();
    const navInterval = window.setInterval(navHandler, 1200);
    this.cleanups.push(() => window.clearInterval(navInterval));

    const fullscreenInterval = window.setInterval(() => this.syncFullscreen(), 800);
    this.cleanups.push(() => window.clearInterval(fullscreenInterval));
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
    return true;
  };

  private locationKey(): string {
    const url = new URL(location.href);
    if (this.site === 'youtube') return `yt:${url.searchParams.get('v') ?? ''}`;
    return `bi:${url.pathname}:${url.searchParams.get('p') ?? '1'}`;
  }

  private maybeReloadForNavigation(): void {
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
    if (this.site === 'youtube') {
      const videoId = url.searchParams.get('v');
      if (!videoId || url.pathname !== '/watch') return null;
      return { site: 'youtube', videoId, url: url.toString() };
    }
    const match = /^\/video\/(BV[0-9A-Za-z]+)/.exec(url.pathname);
    if (!match) return null;
    return { site: 'bilibili', videoId: match[1]!, url: url.toString() };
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
    const picked =
      this.site === 'youtube' ? pickTrack(tracks, preferred) : pickBilibiliTrack(tracks, preferred);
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
    this.set({
      phase: 'loading',
      cues: [],
      cueCount: 0,
      hasWordTimestamps: false,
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

    if (this.site === 'youtube') {
      await this.loadYouTubeVideo(ctx, token);
      return;
    }

    try {
      const [video, tracks] = await Promise.all([
        waitForVideo(this.site, 15_000),
        this.provider.listTracks(ctx),
      ]);
      if (token !== this.loadToken) return;
      if (!video) {
        throw new SubJumpError('NO_VIDEO', '未找到视频播放器，请确认页面已加载完成');
      }
      this.bindVideo(video);
      if (this.settings.autoSkipAds) tryClickBilibiliAdSkip();

      const cid = this.provider.getCid?.();
      if (cid) {
        this.context.cid = cid;
        ctx.cid = cid;
        void this.refreshOfflineSaved(ctx);
      }

      const track = this.chooseTrack(tracks);
      if (!track) throw new SubJumpError('NO_CAPTIONS', '没有可用的字幕轨');

      const title = this.provider.title || document.title;
      this.set({ tracks, trackId: track.id, title, videoUrl: location.href });

      const cues = await this.provider.fetchCues(ctx, track);
      if (token !== this.loadToken) return;
      this.applyCues(cues, { tracks, trackId: track.id, title });
    } catch (error) {
      if (token !== this.loadToken) return;
      this.showError(error);
    }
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
    if (this.site !== 'youtube') return;

    let debounceTimer: number | null = null;
    const scheduleSync = (): void => {
      if (debounceTimer !== null) return;
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        this.syncYouTubePlayerState();
      }, 80);
    };

    const player = document.getElementById('movie_player');
    let observer: MutationObserver | null = null;
    if (player) {
      observer = new MutationObserver(scheduleSync);
      observer.observe(player, {
        attributes: true,
        attributeFilter: ['class', 'aria-pressed', 'disabled', 'aria-disabled', 'style'],
        subtree: true,
        childList: true,
      });
    }

    const interval = window.setInterval(() => {
      if (!observer) {
        const currentPlayer = document.getElementById('movie_player');
        if (currentPlayer) {
          observer = new MutationObserver(scheduleSync);
          observer.observe(currentPlayer, {
            attributes: true,
            attributeFilter: ['class', 'aria-pressed', 'disabled', 'aria-disabled', 'style'],
            subtree: true,
            childList: true,
          });
        }
      }
      this.syncYouTubePlayerState();
    }, 600);

    this.youtubeWatchCleanup = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      observer?.disconnect();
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
    const hasWordTimestamps = this.index.cues.some((cue) => Boolean(cue.words && cue.words.length > 0));
    this.set({
      phase: 'ready',
      cues: this.index.cues,
      cueCount: this.index.length,
      hasWordTimestamps,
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
  }

  private syncYouTubePlayerState(): void {
    if (this.disposed || this.site !== 'youtube' || !this.context) return;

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
      tryClickYouTubeAdSkip();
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
    const prepared =
      this.site === 'youtube' && !this.manualSubtitle ? dedupeRollingCues(merged) : merged;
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
    const hasWordTimestamps = index.cues.some((cue) => Boolean(cue.words && cue.words.length > 0));
    const notice = extras.notice ?? this.provider.notice ?? null;
    this.set({
      ...extras,
      phase: 'ready',
      cues: index.cues,
      cueCount: index.length,
      hasWordTimestamps,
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

    if (this.settings.translationEnabled) {
      if (this.isTargetLanguageTrack()) {
        this.set({ translationNotice: '当前字幕语言与目标语言相同，已跳过翻译。' });
      } else {
        this.clearSameLanguageNotice();
        this.prioritizeTranslations(currentIndex >= 0 ? currentIndex : 0);
      }
    }
    this.maybeShowBilibiliHint();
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

  private maybeShowBilibiliHint(): void {
    if (this.bilibiliHintShown || this.site !== 'bilibili') return;
    if (this.settings.shortcutPreset !== 'bilibili-safe') return;
    this.bilibiliHintShown = true;
    window.setTimeout(
      () =>
        this.showToast(
          'B 站默认用 Alt+→ 下一句（避免占用 D 弹幕键），可在设置中切回 LR 预设。',
        ),
      900,
    );
  }

  private showError(error: unknown): void {
    const info = describeError(error);
    const titles: Record<string, string> = {
      NO_VIDEO: '未找到播放器',
      NO_CAPTIONS: '没有可用字幕',
      FETCH_FAILED: '字幕加载失败',
      LOGIN_REQUIRED: '需要登录 B 站',
      RATE_LIMITED: '请求过于频繁',
      SIGN_FAILED: '接口签名失败',
      RISK_CONTROL: '被站点风控拦截',
      OWNERSHIP_MISMATCH: '字幕归属校验失败',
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
      this.autoPause.onPlay(this.index, video.currentTime);
      if (this.state.paused) this.set({ paused: false });
    });
    add('pause', () => {
      if (this.state.phase !== 'ready') return;
      const byAuto = this.autoPaused;
      this.autoPaused = false;
      this.autoPause.onPause(byAuto);
      if (!this.state.paused) this.set({ paused: true });
    });
    add('seeking', () => {
      if (!this.index || this.state.phase !== 'ready') return;
      const time = this.effectiveTime(video);
      if (this.pendingSeek && !video.seeking && Math.abs(video.currentTime - this.pendingSeek.cueStart) >= 0.15) {
        this.pendingSeek = null;
      }
      this.autoPause.onSeek(this.index, time);
      this.runTick();
    });
    add('ratechange', () => {
      if (!this.index || this.state.phase !== 'ready') return;
      this.autoPause.onRateChange(this.index, video.currentTime);
      if (this.state.playbackRate !== video.playbackRate) {
        this.set({ playbackRate: video.playbackRate });
      }
    });
    add('timeupdate', () => {
      if (this.state.phase === 'ready') this.runTick();
    });
    add('ended', () => {
      this.autoPause.reset();
      if (!this.state.paused) this.set({ paused: true });
    });
  }

  private disposeVideoListeners(): void {
    for (const cleanup of this.videoCleanups) cleanup();
    this.videoCleanups = [];
  }

  private tickLoop = (): void => {
    if (this.disposed) return;
    this.runTick();
    this.rafId = window.requestAnimationFrame(this.tickLoop);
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
        this.autoPause.onSeek(this.index, loopCue.start);
        return;
      }
    }

    if (this.settings.autoPauseEnabled && this.autoPause.tick(time)) {
      this.autoPaused = true;
      video.pause();
      this.showToast('已到句末，自动暂停（Q 关闭）');
    }
  }

  private syncFullscreen(): void {
    const nativeFullscreen = document.fullscreenElement;
    const webFullscreen = document.querySelector('[data-screen="full"]') !== null;
    const isFullscreen = Boolean(nativeFullscreen) || webFullscreen;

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
    if (previous.downloadQuality !== next.downloadQuality) {
      patch.downloadQuality = next.downloadQuality;
    }
    if (previous.theme !== next.theme) patch.theme = next.theme;
    if (
      previous.shortcutPreset !== next.shortcutPreset ||
      JSON.stringify(previous.shortcuts) !== JSON.stringify(next.shortcuts)
    ) {
      patch.shortcuts = resolveShortcuts(next, this.site);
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
      } else if (this.site === 'youtube' && isYouTubeAdShowing()) {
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
      onPersist: (next) => this.scheduleCachePersist(next),
    });
    this.translationCache.hydrate(entries);
  }

  private scheduleCachePersist(entries: Record<string, string>): void {
    this.pendingCacheEntries = this.trimCacheEntries(entries);
    if (this.cachePersistTimer) return;
    this.cachePersistTimer = window.setTimeout(() => {
      this.cachePersistTimer = null;
      this.flushTranslationCache();
    }, 1500);
  }

  private trimCacheEntries(entries: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = {};
    let size = 0;
    let count = 0;
    for (const [key, value] of Object.entries(entries)) {
      size += key.length + value.length + 6;
      if (size > 2_000_000 || count >= 5000) break;
      out[key] = value;
      count += 1;
    }
    return out;
  }

  private flushTranslationCache(): void {
    if (this.cachePersistTimer) {
      window.clearTimeout(this.cachePersistTimer);
      this.cachePersistTimer = null;
    }
    const entries = this.pendingCacheEntries;
    this.pendingCacheEntries = null;
    if (!entries) return;
    void browser.storage.local
      .set({ [TRANSLATION_CACHE_KEY]: entries })
      .catch(() => {});
  }

  private createTranslationQueue(): TranslationQueue {
    return new TranslationQueue({
      concurrency: 3,
      maxRetries: 2,
      retryDelaysMs: [500, 2000],
      breakerThreshold: 5,
      breakerCooldownMs: 30_000,
      translate: (text) => this.translateText(text),
      onResult: (id, translated) => this.applyTranslation(id, translated),
      onError: (id, error) => {
        const index = this.cueById.get(id);
        const cue = index === undefined ? undefined : this.index?.at(index);
        if (cue) cue.translating = 'error';
        this.set({ translationNotice: `翻译失败：${error.message}` });
      },
      onBreaker: () => {
        if (this.index) {
          for (const cue of this.index.cues) {
            if (cue.translating === 'loading') cue.translating = 'error';
          }
        }
        this.set({
          translationNotice: '翻译服务连续失败，已暂停 30 秒。点击失败的译文可重试。',
        });
      },
    });
  }

  private async translateText(text: string): Promise<string> {
    const engine = this.effectiveEngine();
    const cache = this.translationCache?.get(
      engine,
      this.settings.sourceLanguage,
      this.settings.targetLanguage,
      text,
    );
    if (cache) return cache;

    if (engine === 'chrome-builtin') {
      try {
        const result = await this.rpc.call<string[]>('builtin.translate', {
          texts: [text],
          source: this.settings.sourceLanguage,
          target: this.settings.targetLanguage,
        });
        return result[0] ?? '';
      } catch {
        this.builtinStatus = 'unavailable';
        this.set({
          translationNotice: 'Chrome 内置翻译调用失败，已回退 Google。',
          engineLabel: this.engineLabel(),
        });
        return this.translateText(text);
      }
    }

    const request: BackgroundRequest = {
      type: 'subjump:translate',
      engine,
      texts: [text],
      source: this.settings.sourceLanguage,
      target: this.settings.targetLanguage,
    };
    const response = (await browser.runtime.sendMessage(request)) as BackgroundResponse | undefined;
    if (!response || !response.ok) {
      if (response?.code === 'permission' && !this.permissionNoticeShown) {
        this.permissionNoticeShown = true;
        this.showToast('翻译服务未授权，请到 SubJump 设置页完成授权');
      }
      throw new Error(response?.error || '翻译服务无响应');
    }
    return response.texts[0] ?? '';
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

    const concurrency = 3;
    let cursor = 0;
    let done = 0;
    let failed = 0;
    let consecutiveFailures = 0;
    let breakerTripped = false;
    let lastErrorMessage = '';

    onProgress(0, total);

    const translateCue = async (cue: Cue): Promise<void> => {
      let lastError: Error | null = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (signal.aborted) throw new DOMException('已取消下载', 'AbortError');
        try {
          const translated = await this.translateText(cue.text);
          if (signal.aborted) throw new DOMException('已取消下载', 'AbortError');
          if (!translated.trim()) throw new Error('翻译服务返回空结果');
          cue.translation = translated;
          delete cue.translating;
          this.translationCache?.set(
            this.effectiveEngine(),
            this.settings.sourceLanguage,
            this.settings.targetLanguage,
            cue.text,
            translated,
          );
          consecutiveFailures = 0;
          return;
        } catch (error) {
          if ((error as Error).name === 'AbortError') throw error;
          lastError = error as Error;
          if (attempt === 0) {
            await new Promise<void>((resolve) => window.setTimeout(resolve, 600));
          }
        }
      }
      failed += 1;
      lastErrorMessage = lastError?.message ?? '翻译失败';
      consecutiveFailures += 1;
      if (consecutiveFailures >= 3) breakerTripped = true;
    };

    const worker = async (): Promise<void> => {
      while (!breakerTripped) {
        if (signal.aborted) throw new DOMException('已取消下载', 'AbortError');
        const cue = pending[cursor];
        cursor += 1;
        if (!cue) return;
        await translateCue(cue);
        done += 1;
        onProgress(done, total);
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, total) }, () => worker()),
    );

    if (breakerTripped) {
      failed = pending.filter((cue) => !cue.translation?.trim()).length;
    }
    for (const cue of pending) {
      if (cue.translating === 'loading') delete cue.translating;
    }
    if (done > 0 || failed > 0) this.bump();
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
    this.bump();
  }

  private prioritizeTranslations(center: number): void {
    if (!this.settings.translationEnabled || !this.index || !this.queue) return;
    if (this.index.length === 0 || this.isTargetLanguageTrack()) return;

    const engine = this.effectiveEngine();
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
      cue.translating = 'loading';
      items.push({ id: cue.id, text: cue.text, priority: Math.abs(i - center) });
      changed = true;
    }

    this.queue.enqueue(items);
    if (changed) this.bump();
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
    if (changed) this.bump();
  }

  private resetTranslations(): void {
    this.queue?.clear();
    if (!this.index) return;
    for (const cue of this.index.cues) {
      delete cue.translation;
      delete cue.translating;
    }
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

  private seekToIndex(index: number, forcePlay = false): void {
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
    this.autoPause.onSeek(this.index, cue.start);
    if (forcePlay || !wasPaused) void video.play().catch(() => {});
    const wordProgress = wordProgressAt(cue, targetTime);
    this.set({
      currentIndex: index,
      activeWordIndex: wordProgress.activeIndex,
      passedWordCount: wordProgress.passedCount,
    });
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
    if (enabled && this.index) this.autoPause.arm(this.index, time);
    this.set({ autoPauseEnabled: enabled });
    void patchSettings({ autoPauseEnabled: enabled });
    this.showToast(enabled ? '句末自动暂停：开' : '句末自动暂停：关');
  };

  toggleLoopCurrent = (): void => {
    if (this.state.phase !== 'ready') return;
    const video = this.video ?? this.player.getVideo();
    const cue = this.currentCue();
    if (!cue || !this.index || !video) return;
    const index = this.cueById.get(cue.id);
    if (index === undefined) return;
    if (this.loopCueId === cue.id) {
      this.cancelLoop();
      this.autoPause.arm(this.index, video.currentTime);
      this.showToast('已关闭单句循环');
      return;
    }
    this.cancelLoop();
    this.autoPause.reset();
    this.seekToIndex(index, true);
    this.loopCueId = cue.id;
    this.set({ loopCueId: cue.id });
    this.showToast('单句循环：按 R 关闭');
  };

  toggleLoopAt = (index: number): void => {
    if (!this.index) return;
    const cue = this.index.at(index);
    if (!cue) return;
    if (this.loopCueId === cue.id) {
      this.cancelLoop();
      this.showToast('已关闭单句循环');
      return;
    }
    this.cancelLoop();
    this.autoPause.reset();
    this.seekToIndex(index, true);
    this.loopCueId = cue.id;
    this.set({ loopCueId: cue.id });
    this.showToast('单句循环：按 R 关闭');
  };

  toggleOverlay = (): void => {
    const visible = !this.state.overlayVisible;
    this.set({ overlayVisible: visible });
    void patchSettings({ overlayEnabled: visible });
  };

  toggleSidebar = (): void => {
    const visible = !this.state.sidebarVisible;
    this.set({ sidebarVisible: visible });
    if (!this.state.fullscreen) void patchSettings({ sidebarEnabled: visible });
  };

  setTheme = (theme: Settings['theme']): void => {
    this.settings = { ...this.settings, theme };
    this.set({ theme });
    void patchSettings({ theme });
  };

  setSidebarFontSize = (size: number): void => {
    const value = Math.min(24, Math.max(12, Math.round(size)));
    this.settings = { ...this.settings, sidebarFontSize: value };
    this.set({ sidebarFontSize: value });
    void patchSettings({ sidebarFontSize: value });
  };

  setOverlayFontSize = (size: number): void => {
    const value = Math.min(36, Math.max(14, Math.round(size)));
    this.settings = { ...this.settings, overlayFontSize: value };
    this.set({ overlayFontSize: value });
    void patchSettings({ overlayFontSize: value });
  };

  setOverlayBgMode = (mode: OverlayBgMode): void => {
    this.settings = { ...this.settings, overlayBgMode: mode };
    this.set({ overlayBgMode: mode });
    void patchSettings({ overlayBgMode: mode });
  };

  setOverlayBgOpacity = (opacity: number): void => {
    const value = Math.min(85, Math.max(0, Math.round(opacity)));
    this.settings = { ...this.settings, overlayBgOpacity: value };
    this.set({ overlayBgOpacity: value });
    void patchSettings({ overlayBgOpacity: value });
  };

  setOverlayWordHighlight = (style: WordHighlightStyle): void => {
    this.settings = { ...this.settings, overlayWordHighlight: style };
    this.set({ overlayWordHighlight: style });
    void patchSettings({ overlayWordHighlight: style });
  };

  setOverlayShowTranslation = (value: boolean): void => {
    this.settings = { ...this.settings, overlayShowTranslation: value };
    this.set({ overlayShowTranslation: value });
    void patchSettings({ overlayShowTranslation: value });
  };

  setOverlayTranslationFirst = (value: boolean): void => {
    this.settings = { ...this.settings, overlayTranslationFirst: value };
    this.set({ overlayTranslationFirst: value });
    void patchSettings({ overlayTranslationFirst: value });
  };

  setOverlayBlurTranslation = (value: boolean): void => {
    this.settings = { ...this.settings, overlayBlurTranslation: value };
    this.set({ overlayBlurTranslation: value });
    void patchSettings({ overlayBlurTranslation: value });
  };

  setMergeSentences = (value: boolean): void => {
    this.settings = { ...this.settings, mergeSentences: value };
    this.set({ mergeSentences: value });
    void patchSettings({ mergeSentences: value });
    if (this.rawCues.length > 0 && this.state.phase === 'ready') {
      this.reapplyCuesForMergeToggle();
    }
    this.showToast(value ? '智能合并断句：开' : '智能合并断句：关');
  };

  toggleTranslation = (): void => {
    const enabled = !this.settings.translationEnabled;
    this.set({ translationEnabled: enabled });
    void patchSettings({ translationEnabled: enabled });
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
    delete cue.translation;
    delete cue.translating;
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
      hasWordTimestamps: false,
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
      if (this.site === 'youtube') {
        if (isYouTubeAdShowing()) {
          this.enterYouTubeAdState();
          return;
        }
        if (getYouTubeCaptionState() !== 'on' && !this.manualSubtitle) {
          this.enterYouTubeCaptionsOffState();
          return;
        }
      }
      this.showError(error);
    }
  };

  setSidebarWidth = (width: number): void => {
    const clamped = Math.min(600, Math.max(280, Math.round(width)));
    this.set({ sidebarWidth: clamped });
    void patchSettings({ sidebarWidth: clamped });
  };

  setDownloadQuality = (quality: DownloadQuality): void => {
    this.settings = { ...this.settings, downloadQuality: quality };
    this.set({ downloadQuality: quality });
    void patchSettings({ downloadQuality: quality });
  };

  setHoverDictEnabled = (value: boolean): void => {
    this.settings = { ...this.settings, hoverDictEnabled: value };
    this.set({ hoverDictEnabled: value });
    if (!value) {
      this.hoverPausedVideo = false;
      stopSpeakingClient();
    }
    void patchSettings({ hoverDictEnabled: value });
  };

  setHoverDictAutoPause = (value: boolean): void => {
    this.settings = { ...this.settings, hoverDictAutoPause: value };
    this.set({ hoverDictAutoPause: value });
    if (!value) this.hoverPausedVideo = false;
    void patchSettings({ hoverDictAutoPause: value });
  };

  setHoverDictAutoPlay = (value: boolean): void => {
    this.settings = { ...this.settings, hoverDictAutoPlay: value };
    this.set({ hoverDictAutoPlay: value });
    void patchSettings({ hoverDictAutoPlay: value });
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
    this.settings = { ...this.settings, autoSkipAds: enabled };
    this.set({ autoSkipAds: enabled });
    void patchSettings({ autoSkipAds: enabled });
    if (!enabled) {
      this.stopAdSkipLoop();
      this.restorePreAdPlayback();
    } else if (this.site === 'youtube' && isYouTubeAdShowing()) {
      this.performYouTubeAdSkip();
      this.startAdSkipLoop();
    } else if (this.site === 'bilibili') {
      tryClickBilibiliAdSkip();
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
    if (this.site === 'youtube' && isYouTubeAdShowing()) {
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
        ...(ctx.cid ? { cid: ctx.cid } : {}),
        url: ctx.url,
        title: this.state.title || document.title,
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
    const id = this.context
      ? offlineVideoId(this.site, this.context.videoId, this.context.cid)
      : undefined;
    void browser.runtime
      .sendMessage({
        type: 'subjump:open-library',
        ...(this.state.offlineSaved && id ? { videoId: id } : {}),
      } satisfies BackgroundRequest)
      .catch(() => {});
  };

  private async refreshOfflineSaved(ctx: VideoContext): Promise<void> {
    const id = offlineVideoId(ctx.site, ctx.videoId, ctx.cid);
    try {
      const response = (await browser.runtime.sendMessage({
        type: 'subjump:offline-check',
        id,
      } satisfies BackgroundRequest)) as BackgroundResponse | undefined;
      if (
        this.context?.videoId === ctx.videoId &&
        this.context?.cid === ctx.cid &&
        response?.ok
      ) {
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
    window.cancelAnimationFrame(this.rafId);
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
