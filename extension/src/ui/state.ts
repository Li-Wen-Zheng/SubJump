import type { Cue, DownloadQuality, Site, Track } from '@subjump/core';
import type {
  OverlayBgMode,
  ShortcutMap,
  SidebarScrollEffect,
  WordHighlightStyle,
} from '@/storage/settings';

export type Phase = 'idle' | 'ad' | 'captions-off' | 'loading' | 'ready' | 'error';

export interface SubjumpUiState {
  phase: Phase;
  site: Site;
  title: string;
  videoUrl: string;
  cueCount: number;
  cues: readonly Cue[];
  translationRevision: number;
  currentIndex: number;
  activeWordIndex: number;
  passedWordCount: number;
  paused: boolean;
  playbackRate: number;
  tracks: readonly Track[];
  trackId: string | null;
  error: { title: string; message: string; detail?: string; retryable: boolean } | null;
  overlayVisible: boolean;
  sidebarVisible: boolean;
  sidebarFontSize: number;
  sidebarScrollEffect: SidebarScrollEffect;
  overlayFontSize: number;
  overlayBgMode: OverlayBgMode;
  overlayBgOpacity: number;
  overlayWordHighlight: WordHighlightStyle;
  overlayShowTranslation: boolean;
  overlayTranslationFirst: boolean;
  overlayBlurTranslation: boolean;
  mergeSentences: boolean;
  autoPauseEnabled: boolean;
  autoSkipAds: boolean;
  loopCueId: string | null;
  translationEnabled: boolean;
  translationNotice: string | null;
  targetLanguage: string;
  engineLabel: string;
  offlineSaved: boolean;
  videoDownload: { progress: number; statusText: string } | null;
  downloadQuality: DownloadQuality;
  toast: { id: number; text: string } | null;
  fullscreen: boolean;
  sidebarWidth: number;
  hoverDictEnabled: boolean;
  hoverDictAutoPause: boolean;
  hoverDictAutoPlay: boolean;
  phraseUnderlineEnabled: boolean;
  theme: 'auto' | 'dark' | 'light';
  shortcuts: ShortcutMap;
  notice: string | null;
  version: number;
}

export function createInitialState(
  overrides: Pick<
    SubjumpUiState,
    | 'site'
    | 'sidebarWidth'
    | 'sidebarFontSize'
    | 'sidebarScrollEffect'
    | 'overlayVisible'
    | 'sidebarVisible'
    | 'overlayFontSize'
    | 'overlayBgMode'
    | 'overlayBgOpacity'
    | 'overlayWordHighlight'
    | 'overlayShowTranslation'
    | 'overlayTranslationFirst'
    | 'overlayBlurTranslation'
    | 'mergeSentences'
    | 'autoPauseEnabled'
    | 'autoSkipAds'
    | 'translationEnabled'
    | 'targetLanguage'
    | 'engineLabel'
    | 'hoverDictEnabled'
    | 'hoverDictAutoPause'
    | 'hoverDictAutoPlay'
    | 'phraseUnderlineEnabled'
    | 'downloadQuality'
    | 'theme'
    | 'shortcuts'
  >,
): SubjumpUiState {
  return {
    phase: 'idle',
    site: overrides.site,
    title: '',
    videoUrl: location.href,
    cueCount: 0,
    cues: [],
    translationRevision: 0,
    currentIndex: -1,
    activeWordIndex: -1,
    passedWordCount: 0,
    paused: true,
    playbackRate: 1,
    tracks: [],
    trackId: null,
    error: null,
    overlayVisible: overrides.overlayVisible,
    sidebarVisible: overrides.sidebarVisible,
    sidebarFontSize: overrides.sidebarFontSize,
    sidebarScrollEffect: overrides.sidebarScrollEffect,
    overlayFontSize: overrides.overlayFontSize,
    overlayBgMode: overrides.overlayBgMode,
    overlayBgOpacity: overrides.overlayBgOpacity,
    overlayWordHighlight: overrides.overlayWordHighlight,
    overlayShowTranslation: overrides.overlayShowTranslation,
    overlayTranslationFirst: overrides.overlayTranslationFirst,
    overlayBlurTranslation: overrides.overlayBlurTranslation,
    mergeSentences: overrides.mergeSentences,
    autoPauseEnabled: overrides.autoPauseEnabled,
    autoSkipAds: overrides.autoSkipAds,
    loopCueId: null,
    translationEnabled: overrides.translationEnabled,
    translationNotice: null,
    targetLanguage: overrides.targetLanguage,
    engineLabel: overrides.engineLabel,
    offlineSaved: false,
    videoDownload: null,
    downloadQuality: overrides.downloadQuality,
    toast: null,
    fullscreen: false,
    sidebarWidth: overrides.sidebarWidth,
    hoverDictEnabled: overrides.hoverDictEnabled,
    hoverDictAutoPause: overrides.hoverDictAutoPause,
    hoverDictAutoPlay: overrides.hoverDictAutoPlay,
    phraseUnderlineEnabled: overrides.phraseUnderlineEnabled,
    theme: overrides.theme,
    shortcuts: overrides.shortcuts,
    notice: null,
    version: 0,
  };
}

export class Store<T> {
  private state: T;
  private readonly listeners = new Set<(state: T) => void>();

  constructor(initial: T) {
    this.state = initial;
  }

  getState = (): T => this.state;

  setState = (patch: Partial<T> | ((state: T) => Partial<T>)): void => {
    const next = typeof patch === 'function' ? patch(this.state) : patch;
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener(this.state);
  };

  subscribe = (listener: (state: T) => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}
