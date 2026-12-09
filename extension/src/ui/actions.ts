import type { DownloadQuality } from '@subjump/core';
import type {
  OverlayBgMode,
  Settings,
  SidebarScrollEffect,
  WordHighlightStyle,
} from '@/storage/settings';

export interface SubjumpActions {
  prev(): void;
  next(): void;
  replay(): void;
  togglePlay(): void;
  setRate(rate: number): void;
  jumpTo(index: number): void;
  toggleLoopAt(index: number): void;
  toggleLoopCurrent(): void;
  toggleAutoPause(): void;
  toggleAutoSkipAds(): void;
  toggleOverlay(): void;
  toggleSidebar(): void;
  setTheme(theme: Settings['theme']): void;
  setSidebarFontSize(size: number): void;
  setSidebarScrollEffect(effect: SidebarScrollEffect): void;
  getPlaybackTime(): number | null;
  setOverlayFontSize(size: number): void;
  setOverlayBgMode(mode: OverlayBgMode): void;
  setOverlayBgOpacity(opacity: number): void;
  setOverlayWordHighlight(style: WordHighlightStyle): void;
  setOverlayShowTranslation(value: boolean): void;
  setOverlayTranslationFirst(value: boolean): void;
  setOverlayBlurTranslation(value: boolean): void;
  setMergeSentences(value: boolean): void;
  toggleTranslation(): void;
  retryTranslation(index: number): void;
  downloadSubtitles(format?: 'srt' | 'vtt', includeTranslation?: boolean): void;
  downloadVideo(): void;
  cancelVideoDownload(): void;
  openOfflineLibrary(): void;
  retry(): void;
  dismissError(): void;
  loadSubtitleFile(file: File): void;
  setTrack(trackId: string): void;
  setSidebarWidth(width: number): void;
  setHoverDictEnabled(value: boolean): void;
  setHoverDictAutoPause(value: boolean): void;
  setHoverDictAutoPlay(value: boolean): void;
  setPhraseUnderlineEnabled(value: boolean): void;
  setDownloadQuality(quality: DownloadQuality): void;
  pauseForHover(): boolean;
  resumeFromHover(): void;
  openOptions(): void;
}
