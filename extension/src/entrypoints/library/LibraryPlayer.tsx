import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { AutoPause, CueIndex, wordProgressAt, type Cue } from '@subjump/core';
import { bindShortcuts } from '@/content/shortcuts';
import { formatTime, nextPlaybackRate, siteLabel } from '@/shared/format';
import {
  clearPlaybackProgress,
  formatBytes,
  savePlaybackProgress,
  type OfflineVideoRecord,
} from '@/storage/offline-videos';
import {
  SIDEBAR_SCROLL_EFFECTS,
  patchSettings,
  resolveShortcuts,
  shortcutToLabel,
  type Settings,
  type SidebarScrollEffect,
} from '@/storage/settings';
import { CueText, GlassSwitch, renderSearchHighlighted } from '@/ui/controls';
import { rangePctStyle } from '@/ui/glass';
import { useSubtitleScrollMotion } from '@/ui/scroll-motion';
import {
  CaptionsIcon,
  CheckIcon,
  CopyIcon,
  LanguagesIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  RepeatIcon,
  ReplayIcon,
  SlidersIcon,
} from '@/ui/icons';

export interface ActiveOfflineMedia {
  record: OfflineVideoRecord;
  videoUrl: string;
  audioUrl?: string;
}

const LIB_WORD_CLASS_NAMES = {
  active: 'lib-word-active',
  past: 'lib-word-past',
  upcoming: 'lib-word-upcoming',
} as const;

interface LibCueRowProps {
  cue: Cue;
  virtualIndex: number;
  originalIndex: number;
  isCurrent: boolean;
  isPast: boolean;
  isLoop: boolean;
  activeWordIndex: number;
  passedWordCount: number;
  showTeleprompterBar: boolean;
  showTranslation: boolean;
  hoverDictEnabled: boolean;
  phraseUnderlineEnabled: boolean;
  searchQuery: string;
  measureElement: (node: HTMLElement | null) => void;
  onSeek: (index: number) => void;
  onToggleLoop: (index: number, cueId: string) => void;
  onWordEnter: (word: string, rect: DOMRect, fallbackWord?: string) => void;
  onWordLeave: () => void;
}

const LibCueRow = memo(function LibCueRow({
  cue,
  virtualIndex,
  originalIndex,
  isCurrent,
  isPast,
  isLoop,
  activeWordIndex,
  passedWordCount,
  showTeleprompterBar,
  showTranslation,
  hoverDictEnabled,
  phraseUnderlineEnabled,
  searchQuery,
  measureElement,
  onSeek,
  onToggleLoop,
  onWordEnter,
  onWordLeave,
}: LibCueRowProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = (event: React.MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
    const text = showTranslation && cue.translation ? `${cue.text}\n${cue.translation}` : cue.text;
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div
      ref={measureElement}
      data-index={virtualIndex}
      className={`lib-cue-row${isCurrent ? ' is-current' : isPast ? ' is-past' : ''}${isLoop ? ' is-loop' : ''}`}
      onClick={() => onSeek(originalIndex)}
      onDoubleClick={() => onToggleLoop(originalIndex, cue.id)}
    >
      <div className="lib-cue-meta">
        <span>{formatTime(cue.start)}</span>
        <span className="lib-cue-actions">
          <button
            type="button"
            className={`lib-cue-act${copied ? ' is-copied' : ''}`}
            onClick={handleCopy}
            title={copied ? '已复制' : '复制本句'}
          >
            {copied ? <CheckIcon size={11} /> : <CopyIcon size={11} />}
          </button>
          <button
            type="button"
            className={`lib-cue-act${isLoop ? ' is-active' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              onToggleLoop(originalIndex, cue.id);
            }}
            title="单句循环"
          >
            <RepeatIcon size={11} />
          </button>
        </span>
      </div>
      <div className="lib-cue-text">
        <CueText
          cue={cue}
          isCurrent={isCurrent}
          activeWordIndex={activeWordIndex}
          passedWordCount={passedWordCount}
          searchQuery={searchQuery}
          hoverEnabled={hoverDictEnabled}
          phraseUnderlineEnabled={phraseUnderlineEnabled}
          onWordEnter={onWordEnter}
          onWordLeave={onWordLeave}
        />
      </div>
      {showTranslation && cue.translation ? (
        <div className="lib-cue-trans">
          {searchQuery.trim()
            ? renderSearchHighlighted(cue.translation, searchQuery)
            : cue.translation}
        </div>
      ) : null}
      {showTeleprompterBar ? <div className="lib-tp-bar" aria-hidden="true" /> : null}
    </div>
  );
});

export function LibraryPlayer({
  activeMedia,
  resumeProgress,
  settings,
  onPatchSettings,
  exportFolderName,
  exportBusy,
  onDownloadSubtitles,
  onExportVideo,
  onReplaceSubtitles,
  onDelete,
  onStatusMessage,
  onRegisterHoverControls,
  onWordEnter,
  onWordLeave,
}: {
  activeMedia: ActiveOfflineMedia;
  resumeProgress: { position: number; duration: number } | null;
  settings: Settings;
  onPatchSettings: (patch: Partial<Settings>) => void;
  exportFolderName: string | null;
  exportBusy: boolean;
  onDownloadSubtitles: (record: OfflineVideoRecord, format: 'srt' | 'vtt') => void;
  onExportVideo: (id: string) => void;
  onReplaceSubtitles: (file: File) => void;
  onDelete: (record: OfflineVideoRecord) => void;
  onStatusMessage: (text: string) => void;
  onRegisterHoverControls: (controls: { pause: () => boolean; resume: () => void }) => void;
  onWordEnter: (word: string, rect: DOMRect, fallbackWord?: string) => void;
  onWordLeave: () => void;
}) {
  const [cueSearch, setCueSearch] = useState('');
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const [passedWordCount, setPassedWordCount] = useState(0);
  const [paused, setPaused] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [autoPauseEnabled, setAutoPauseEnabled] = useState(settings.autoPauseEnabled);
  const [showOverlay, setShowOverlay] = useState(settings.overlayEnabled);
  const [showTranslation, setShowTranslation] = useState(settings.translationEnabled);
  const [loopCueId, setLoopCueId] = useState<string | null>(null);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const [follow, setFollow] = useState(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const subUploadRef = useRef<HTMLInputElement | null>(null);
  const displayMenuRef = useRef<HTMLDivElement | null>(null);
  const autoPauseRef = useRef(new AutoPause());
  const autoPausedRef = useRef(false);
  const hoverPausedRef = useRef(false);
  const resumeAppliedRef = useRef<string | null>(null);
  const lastProgressSaveRef = useRef(0);
  const loopCueIdRef = useRef<string | null>(null);
  loopCueIdRef.current = loopCueId;
  const autoPauseEnabledRef = useRef(autoPauseEnabled);
  autoPauseEnabledRef.current = autoPauseEnabled;
  const rafIdRef = useRef(0);

  const cueIndex = useMemo(() => new CueIndex(activeMedia.record.cues), [activeMedia]);
  const cueById = useMemo(() => {
    const map = new Map<string, Cue>();
    for (const cue of cueIndex.cues) map.set(cue.id, cue);
    return map;
  }, [cueIndex]);

  const visibleCues = useMemo(() => {
    const q = cueSearch.trim().toLowerCase();
    const list = cueIndex.cues.map((cue, index) => ({ cue, index }));
    if (!q) return list;
    return list.filter(
      ({ cue }) =>
        cue.text.toLowerCase().includes(q) ||
        Boolean(cue.translation && cue.translation.toLowerCase().includes(q)),
    );
  }, [cueIndex, cueSearch]);

  const virtualizer = useVirtualizer({
    count: visibleCues.length,
    getScrollElement: () => listRef.current,
    getItemKey: (index) => `${activeMedia.record.id}:${visibleCues[index]?.cue.id ?? index}`,
    estimateSize: () => Math.max(62, settings.sidebarFontSize * 4.3),
    overscan: 14,
    useFlushSync: false,
  });

  const virtualItems = virtualizer.getVirtualItems();
  const paddingTop = virtualItems[0]?.start ?? 0;
  const paddingBottom =
    virtualItems.length > 0
      ? Math.max(0, virtualizer.getTotalSize() - virtualItems[virtualItems.length - 1]!.end)
      : 0;

  const activeVisibleIndex = useMemo(() => {
    if (currentIndex < 0) return -1;
    if (!cueSearch.trim()) {
      return currentIndex < visibleCues.length ? currentIndex : -1;
    }
    return visibleCues.findIndex((row) => row.index === currentIndex);
  }, [currentIndex, cueSearch, visibleCues]);

  const activeRowMounted =
    activeVisibleIndex >= 0 && virtualItems.some((item) => item.index === activeVisibleIndex);
  const getPlaybackTime = useCallback((): number | null => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.currentTime)) return null;
    return video.currentTime;
  }, []);

  const scrollEffect: SidebarScrollEffect = settings.sidebarScrollEffect;
  const searching = Boolean(cueSearch.trim());
  const currentCue = currentIndex >= 0 ? cueIndex.at(currentIndex) : undefined;

  const { refs: motionRefs, absorbAndStop } = useSubtitleScrollMotion({
    effect: scrollEffect,
    listRef,
    innerRef,
    virtualizer,
    activeVisibleIndex,
    activeCue: currentCue,
    epochKey: activeMedia.record.id,
    activeRowMounted,
    rowCount: visibleCues.length,
    follow,
    paused,
    searching,
    rowSelector: '.lib-cue-row',
    progressBarSelector: '.lib-tp-bar',
    getPlaybackTime,
    layoutSignature: `${settings.sidebarFontSize}:${showTranslation ? 1 : 0}`,
  });

  const handleManualScrollIntent = useCallback((): void => {
    absorbAndStop();
    setFollow((prev) => (prev ? false : prev));
  }, [absorbAndStop]);

  const saveProgress = useCallback((): void => {
    const video = videoRef.current;
    if (!video || video.readyState < 1) return;
    const time = video.currentTime;
    const duration = video.duration;
    if (!Number.isFinite(time) || time < 1 || !Number.isFinite(duration) || duration <= 0) {
      return;
    }
    void savePlaybackProgress(activeMedia.record.id, time, duration).catch(() => {});
  }, [activeMedia.record.id]);

  // 暴露给外层词典悬停控制
  useEffect(() => {
    onRegisterHoverControls({
      pause: () => {
        if (!settings.hoverDictEnabled || !settings.hoverDictAutoPause) return false;
        const video = videoRef.current;
        if (!video) return false;
        if (!video.paused) {
          hoverPausedRef.current = true;
          video.pause();
          audioRef.current?.pause();
          return true;
        }
        return hoverPausedRef.current;
      },
      resume: () => {
        if (!hoverPausedRef.current) return;
        hoverPausedRef.current = false;
        const video = videoRef.current;
        if (!video || !video.paused) return;
        void video.play().catch(() => {});
        if (audioRef.current) void audioRef.current.play().catch(() => {});
      },
    });
  }, [onRegisterHoverControls, settings.hoverDictAutoPause, settings.hoverDictEnabled]);

  useEffect(() => {
    autoPauseRef.current.reset();
    autoPauseRef.current.setEnabled(autoPauseEnabledRef.current);
    setLoopCueId(null);
    setCurrentIndex(-1);
    setFollow(true);
    resumeAppliedRef.current = null;
    lastProgressSaveRef.current = 0;
  }, [activeMedia.record.id]);

  const syncAudioToVideo = useCallback((forceSeek = false) => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !audio) return;
    audio.volume = video.volume;
    audio.muted = video.muted;
    audio.playbackRate = video.playbackRate;
    if (forceSeek || Math.abs(audio.currentTime - video.currentTime) > 0.22) {
      audio.currentTime = video.currentTime;
    }
    if (video.paused && !audio.paused) audio.pause();
    else if (!video.paused && audio.paused) void audio.play().catch(() => {});
  }, []);

  const seekToIndex = useCallback(
    (index: number, forcePlay = false, forLoop = false) => {
      const video = videoRef.current;
      if (!video) return;
      const cue = cueIndex.at(index);
      if (!cue) return;
      hoverPausedRef.current = false;
      if (!forLoop) setLoopCueId(null);
      setFollow(true);
      const wasPaused = video.paused;
      const targetTime = cue.start + Math.min(0.05, Math.max(0, (cue.end - cue.start) * 0.25));
      video.currentTime = targetTime;
      if (audioRef.current) audioRef.current.currentTime = targetTime;
      if (forLoop) autoPauseRef.current.reset();
      else autoPauseRef.current.onSeek(cueIndex, cue.start);
      if (forcePlay || !wasPaused) {
        void video.play().catch(() => {});
        if (audioRef.current) void audioRef.current.play().catch(() => {});
      }
      const wp = wordProgressAt(cue, targetTime);
      setCurrentIndex(index);
      setActiveWordIndex(wp.activeIndex);
      setPassedWordCount(wp.passedCount);
    },
    [cueIndex],
  );

  const handleRowSeek = useCallback(
    (index: number) => seekToIndex(index),
    [seekToIndex],
  );

  const handleRowLoop = useCallback(
    (index: number, cueId: string) => {
      if (loopCueIdRef.current === cueId) {
        setLoopCueId(null);
        if (autoPauseEnabledRef.current && videoRef.current) {
          autoPauseRef.current.arm(cueIndex, videoRef.current.currentTime);
        }
        return;
      }
      setLoopCueId(cueId);
      seekToIndex(index, true, true);
    },
    [cueIndex, seekToIndex],
  );

  const prevCue = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const target = cueIndex.prevIndex(video.currentTime);
    if (target >= 0) seekToIndex(target);
  }, [cueIndex, seekToIndex]);

  const nextCue = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const target = cueIndex.nextIndex(video.currentTime);
    if (target >= 0) seekToIndex(target);
  }, [cueIndex, seekToIndex]);

  const replayCue = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const idx = cueIndex.indexAt(video.currentTime);
    if (idx >= 0) seekToIndex(idx, true);
  }, [cueIndex, seekToIndex]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    hoverPausedRef.current = false;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  }, []);

  const setRate = useCallback((rate: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = rate;
    if (audioRef.current) audioRef.current.playbackRate = rate;
    setPlaybackRate(rate);
  }, []);

  const toggleAutoPause = useCallback(() => {
    const next = !autoPauseEnabledRef.current;
    setAutoPauseEnabled(next);
    autoPauseRef.current.setEnabled(next);
    if (next && !loopCueIdRef.current && videoRef.current) {
      autoPauseRef.current.arm(cueIndex, videoRef.current.currentTime);
    }
  }, [cueIndex]);

  const toggleLoopCurrent = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const idx = cueIndex.indexAt(video.currentTime);
    const cue = idx >= 0 ? cueIndex.at(idx) : undefined;
    if (!cue) return;
    handleRowLoop(idx, cue.id);
  }, [cueIndex, handleRowLoop]);

  const runPlaybackTick = useCallback((): void => {
    const video = videoRef.current;
    if (!video || video.readyState < 1) return;
    const time = video.currentTime;
    const idx = cueIndex.highlightIndexAt(time);
    const cue = idx >= 0 ? cueIndex.at(idx) : undefined;
    const wp = wordProgressAt(cue, time);

    setCurrentIndex((prev) => (prev === idx ? prev : idx));
    setActiveWordIndex((prev) => (prev === wp.activeIndex ? prev : wp.activeIndex));
    setPassedWordCount((prev) => (prev === wp.passedCount ? prev : wp.passedCount));
    setPaused((prev) => (prev === video.paused ? prev : video.paused));
    setPlaybackRate((prev) => (prev === video.playbackRate ? prev : video.playbackRate));

    syncAudioToVideo(false);

    if (!video.paused) {
      const now = performance.now();
      if (now - lastProgressSaveRef.current >= 4000) {
        lastProgressSaveRef.current = now;
        void savePlaybackProgress(activeMedia.record.id, time, video.duration).catch(() => {});
      }
    }

    const activeLoopId = loopCueIdRef.current;
    if (activeLoopId) {
      const looping = cueById.get(activeLoopId);
      if (looping && time >= looping.end - 0.03) {
        video.currentTime = looping.start + 0.01;
        if (audioRef.current) audioRef.current.currentTime = looping.start + 0.01;
      }
    } else if (autoPauseEnabledRef.current && autoPauseRef.current.tick(time)) {
      autoPausedRef.current = true;
      video.pause();
      audioRef.current?.pause();
    }
  }, [activeMedia.record.id, cueById, cueIndex, syncAudioToVideo]);

  const stopPlaybackLoop = useCallback((): void => {
    if (rafIdRef.current) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = 0;
    }
  }, []);

  const ensurePlaybackLoop = useCallback((): void => {
    if (rafIdRef.current) return;
    const step = (): void => {
      rafIdRef.current = 0;
      runPlaybackTick();
      const video = videoRef.current;
      if (video && !video.paused) {
        rafIdRef.current = window.requestAnimationFrame(step);
      }
    };
    rafIdRef.current = window.requestAnimationFrame(step);
  }, [runPlaybackTick]);

  // 切换视频或卸载时清理 rAF，并在元数据加载后按需运行（暂停态零 CPU 占用）
  useEffect(() => {
    runPlaybackTick();
    if (videoRef.current && !videoRef.current.paused) ensurePlaybackLoop();
    return () => stopPlaybackLoop();
  }, [ensurePlaybackLoop, runPlaybackTick, stopPlaybackLoop]);

  // 页面隐藏或卸载时立即保存进度
  useEffect(() => {
    const flush = (): void => saveProgress();
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('popstate', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('popstate', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
    };
  }, [saveProgress]);

  // 快捷显示菜单点击外部/Esc 关闭
  useEffect(() => {
    if (!displayMenuOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!displayMenuRef.current?.contains(event.target as Node)) setDisplayMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setDisplayMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [displayMenuOpen]);

  // 离线快捷键
  useEffect(() => {
    return bindShortcuts({
      getMap: () => resolveShortcuts(settings),
      handlers: {
        prev: prevCue,
        replay: replayCue,
        next: nextCue,
        autoPause: toggleAutoPause,
        loop: toggleLoopCurrent,
        rate05: () => setRate(0.5),
        rate1: () => setRate(1),
        rate15: () => setRate(1.5),
        toggleOverlay: () => setShowOverlay((v) => !v),
        toggleSidebar: () => {},
      },
    });
  }, [
    settings,
    prevCue,
    replayCue,
    nextCue,
    toggleAutoPause,
    toggleLoopCurrent,
    setRate,
  ]);

  const updateGlobalSetting = (patch: Partial<Settings>): void => {
    onPatchSettings(patch);
    void patchSettings(patch);
  };

  const progressPercent =
    cueIndex.length > 0 && currentIndex >= 0
      ? Math.min(100, Math.round(((currentIndex + 1) / cueIndex.length) * 100))
      : 0;

  const overlayOriginalNode = currentCue ? (
    <div className="lib-overlay-orig">
      <CueText
        cue={currentCue}
        isCurrent
        activeWordIndex={activeWordIndex}
        passedWordCount={passedWordCount}
        hoverEnabled={settings.hoverDictEnabled}
        phraseUnderlineEnabled={settings.phraseUnderlineEnabled}
        onWordEnter={onWordEnter}
        onWordLeave={onWordLeave}
        wordClassNames={LIB_WORD_CLASS_NAMES}
      />
    </div>
  ) : null;

  const overlayTransNode =
    currentCue && showTranslation && currentCue.translation ? (
      <div
        className={`lib-overlay-trans${settings.overlayBlurTranslation ? ' is-blurred' : ''}`}
        style={{ fontSize: `${Math.round(settings.overlayFontSize * 0.78)}px` }}
      >
        {currentCue.translation}
      </div>
    ) : null;

  return (
    <div className="lib-player-layout">
      <div className="lib-player-main">
        <div className="lib-stage">
          <video
            ref={videoRef}
            className="lib-video"
            src={activeMedia.videoUrl}
            controls
            playsInline
            onLoadedMetadata={() => {
              if (resumeAppliedRef.current === activeMedia.record.id) return;
              resumeAppliedRef.current = activeMedia.record.id;
              const video = videoRef.current;
              if (!resumeProgress || !video || resumeProgress.position <= 3) {
                runPlaybackTick();
                return;
              }
              const duration =
                Number.isFinite(video.duration) && video.duration > 0
                  ? video.duration
                  : resumeProgress.duration;
              if (duration > 0 && resumeProgress.position >= duration - 5) {
                void clearPlaybackProgress(activeMedia.record.id).catch(() => {});
                runPlaybackTick();
                return;
              }
              video.currentTime = resumeProgress.position;
              const audio = audioRef.current;
              if (audio && audio.readyState >= 1) audio.currentTime = resumeProgress.position;
              onStatusMessage(`已从上次离开的 ${formatTime(resumeProgress.position)} 继续播放`);
              runPlaybackTick();
            }}
            onPlay={() => {
              autoPausedRef.current = false;
              if (videoRef.current && !loopCueIdRef.current) {
                autoPauseRef.current.onPlay(cueIndex, videoRef.current.currentTime);
              }
              syncAudioToVideo(true);
              setPaused(false);
              ensurePlaybackLoop();
            }}
            onPause={() => {
              const byAuto = autoPausedRef.current;
              autoPausedRef.current = false;
              autoPauseRef.current.onPause(byAuto);
              audioRef.current?.pause();
              setPaused(true);
              stopPlaybackLoop();
              saveProgress();
            }}
            onSeeking={() => {
              if (videoRef.current && !loopCueIdRef.current) {
                autoPauseRef.current.onSeek(cueIndex, videoRef.current.currentTime);
              }
              syncAudioToVideo(true);
              runPlaybackTick();
            }}
            onTimeUpdate={() => {
              runPlaybackTick();
              if (videoRef.current && !videoRef.current.paused) ensurePlaybackLoop();
            }}
            onRateChange={() => {
              if (videoRef.current) {
                if (!loopCueIdRef.current) {
                  autoPauseRef.current.onRateChange(cueIndex, videoRef.current.currentTime);
                }
                setPlaybackRate(videoRef.current.playbackRate);
              }
              syncAudioToVideo(false);
            }}
            onVolumeChange={() => syncAudioToVideo(false)}
            onEnded={() => {
              lastProgressSaveRef.current = 0;
              setPaused(true);
              stopPlaybackLoop();
              void clearPlaybackProgress(activeMedia.record.id).catch(() => {});
            }}
          />
          {activeMedia.audioUrl ? (
            <audio ref={audioRef} src={activeMedia.audioUrl} preload="auto" />
          ) : null}

          {showOverlay && currentCue ? (
            <div
              className="lib-overlay"
              data-bg={settings.overlayBgMode}
              data-hl={settings.overlayWordHighlight}
              style={
                {
                  fontSize: `${settings.overlayFontSize}px`,
                  '--lib-ov-opacity': (settings.overlayBgOpacity / 100).toFixed(2),
                } as CSSProperties
              }
            >
              {settings.overlayTranslationFirst ? (
                <>
                  {overlayTransNode}
                  {overlayOriginalNode}
                </>
              ) : (
                <>
                  {overlayOriginalNode}
                  {overlayTransNode}
                </>
              )}
            </div>
          ) : null}
        </div>

        <div className="lib-video-info">
          <div className="lib-video-head">
            <h2 className="lib-video-title" title={activeMedia.record.title}>
              {activeMedia.record.title}
            </h2>
            <div className="pg-note" style={{ marginTop: 0 }}>
              {siteLabel(activeMedia.record.site)}
              {activeMedia.record.videoHeight ? ` · ${activeMedia.record.videoHeight}p` : ''} ·{' '}
              {formatBytes(activeMedia.record.totalBytes)} · {activeMedia.record.cues.length} 句字幕
              {activeMedia.record.url ? (
                <>
                  {' · '}
                  <a
                    href={activeMedia.record.url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--pg-accent)' }}
                  >
                    原视频链接
                  </a>
                </>
              ) : null}
            </div>
          </div>
          <div className="pg-actions">
            <button
              type="button"
              className="pg-btn"
              onClick={() => onDownloadSubtitles(activeMedia.record, 'srt')}
              disabled={activeMedia.record.cues.length === 0}
            >
              字幕 .srt
            </button>
            <button
              type="button"
              className="pg-btn"
              onClick={() => onDownloadSubtitles(activeMedia.record, 'vtt')}
              disabled={activeMedia.record.cues.length === 0}
            >
              字幕 .vtt
            </button>
            <button
              type="button"
              className="pg-btn"
              disabled={exportBusy}
              onClick={() => onExportVideo(activeMedia.record.id)}
              title={
                exportFolderName
                  ? `导出到「${exportFolderName}」`
                  : '导出视频文件到浏览器默认下载目录'
              }
            >
              {exportBusy ? '导出中…' : '导出视频'}
            </button>
            <button
              type="button"
              className="pg-btn"
              onClick={() => subUploadRef.current?.click()}
            >
              替换字幕
            </button>
            <button
              type="button"
              className="pg-btn danger"
              onClick={() => onDelete(activeMedia.record)}
            >
              删除
            </button>
          </div>
          <input
            ref={subUploadRef}
            type="file"
            accept=".srt,.vtt,.txt,.xml"
            style={{ display: 'none' }}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onReplaceSubtitles(file);
              event.target.value = '';
            }}
          />
        </div>
      </div>

      <aside
        className="lib-sidebar"
        aria-label="离线字幕跳句栏"
        style={{ '--lib-sb-font-size': `${settings.sidebarFontSize}px` } as CSSProperties}
      >
        <div className="lib-sb-head">
          <div className="lib-sb-head-top">
            <span className="lib-sb-title">
              <span>字幕跳句</span>
              <span className="lib-pos-pill">
                {currentIndex >= 0
                  ? `${currentIndex + 1}/${cueIndex.length}`
                  : `${cueIndex.length} 句`}
              </span>
            </span>

            <div className="lib-sb-tools">
              <button
                type="button"
                className={`lib-dock-btn${showOverlay ? ' is-active' : ''}`}
                onClick={() => setShowOverlay((v) => !v)}
                title="视频内字幕开关"
              >
                <CaptionsIcon size={13} />
              </button>
              <button
                type="button"
                className={`lib-dock-btn${showTranslation ? ' is-active' : ''}`}
                onClick={() => setShowTranslation((v) => !v)}
                title="双语译文开关"
              >
                <LanguagesIcon size={13} />
              </button>
              <div className="lib-font-wrap" ref={displayMenuRef}>
                <button
                  type="button"
                  className={`lib-dock-btn${displayMenuOpen ? ' is-active' : ''}`}
                  onClick={() => setDisplayMenuOpen((open) => !open)}
                  title="字号与显示设置"
                  aria-expanded={displayMenuOpen}
                >
                  <SlidersIcon size={13} />
                </button>
                {displayMenuOpen ? (
                  <div className="lib-font-pop" role="dialog" aria-label="显示设置">
                    <div className="lib-font-row">
                      <span className="lib-font-name">视频字号</span>
                      <input
                        className="pg-range"
                        style={{ flex: 1, margin: 0, ...rangePctStyle(settings.overlayFontSize, 14, 36) }}
                        type="range"
                        min={14}
                        max={36}
                        step={1}
                        value={settings.overlayFontSize}
                        onChange={(event) =>
                          updateGlobalSetting({ overlayFontSize: Number(event.target.value) })
                        }
                      />
                      <span className="lib-font-value">{settings.overlayFontSize}px</span>
                    </div>
                    <div className="lib-font-row">
                      <span className="lib-font-name">侧栏字号</span>
                      <input
                        className="pg-range"
                        style={{ flex: 1, margin: 0, ...rangePctStyle(settings.sidebarFontSize, 12, 24) }}
                        type="range"
                        min={12}
                        max={24}
                        step={1}
                        value={settings.sidebarFontSize}
                        onChange={(event) =>
                          updateGlobalSetting({ sidebarFontSize: Number(event.target.value) })
                        }
                      />
                      <span className="lib-font-value">{settings.sidebarFontSize}px</span>
                    </div>
                    <div className="lib-font-row">
                      <span className="lib-font-name">滚动动效</span>
                      <select
                        className="lib-effect-select"
                        value={settings.sidebarScrollEffect}
                        onChange={(event) =>
                          updateGlobalSetting({
                            sidebarScrollEffect: event.target.value as SidebarScrollEffect,
                          })
                        }
                        aria-label="侧栏滚动动效"
                      >
                        {SIDEBAR_SCROLL_EFFECTS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="pg-toggle-list">
                      <GlassSwitch
                        variant="page"
                        label="译文悬停显示"
                        checked={settings.overlayBlurTranslation}
                        onChange={(checked) =>
                          updateGlobalSetting({ overlayBlurTranslation: checked })
                        }
                      />
                      <GlassSwitch
                        variant="page"
                        label="译文在原文上方"
                        checked={settings.overlayTranslationFirst}
                        onChange={(checked) =>
                          updateGlobalSetting({ overlayTranslationFirst: checked })
                        }
                      />
                    </div>
                    <div className="lib-font-hint">所有显示调整会与在线视频页同步</div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <input
            className="lib-search"
            style={{ flex: 'none', padding: '5px 9px' }}
            type="text"
            value={cueSearch}
            placeholder="搜索离线字幕原文或译文，点击直跳…"
            onChange={(event) => setCueSearch(event.target.value)}
          />

          <div className="lib-progress-track" aria-hidden="true">
            <div className="lib-progress-fill" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>

        <div
          className="lib-sb-stage"
          data-motion={scrollEffect}
          data-following={follow && !searching ? '1' : '0'}
        >
          {scrollEffect === 'stage' ? (
            <div ref={motionRefs.stageWrapRef} className="lib-stage-lens-wrap" aria-hidden="true">
              <div ref={motionRefs.stageBgRef} className="lib-stage-lens-bg" />
              <div ref={motionRefs.stageTopRef} className="lib-stage-rail" />
              <div ref={motionRefs.stageBotRef} className="lib-stage-rail" />
              <div ref={motionRefs.stagePinRef} className="lib-stage-pin" />
            </div>
          ) : null}

          {scrollEffect === 'deadzone' ? (
            <div ref={motionRefs.dzWrapRef} className="lib-dz-wrap" aria-hidden="true">
              <div ref={motionRefs.dzCapsuleRef} className="lib-dz-capsule" />
              <div ref={motionRefs.dzBarRef} className="lib-dz-bar" />
            </div>
          ) : null}

          <div
            ref={listRef}
            className="lib-sb-list"
            data-motion={scrollEffect}
            data-following={follow && !searching ? '1' : '0'}
            onWheel={handleManualScrollIntent}
            onTouchMove={handleManualScrollIntent}
            onPointerDown={(event) => {
              const el = event.currentTarget;
              if (event.clientX - el.getBoundingClientRect().left > el.clientWidth - 14) {
                handleManualScrollIntent();
              }
            }}
          >
            {visibleCues.length === 0 ? (
              <div className="pg-note" style={{ padding: 20, textAlign: 'center' }}>
                {activeMedia.record.cues.length === 0
                  ? '暂无字幕，可点击下方「替换字幕」加载 .srt / .vtt 文件。'
                  : '未找到匹配的字幕。'}
              </div>
            ) : (
              <div
                ref={innerRef}
                className="lib-sb-inner"
                style={{ paddingTop, paddingBottom, position: 'relative' }}
              >
                {scrollEffect === 'expo' ? (
                  <>
                    <div ref={motionRefs.expoFillRef} className="lib-gpu-fill" aria-hidden="true" />
                    <div ref={motionRefs.expoBarRef} className="lib-gpu-bar" aria-hidden="true" />
                    <div ref={motionRefs.expoTopRef} className="lib-gpu-hairline" aria-hidden="true" />
                    <div ref={motionRefs.expoBotRef} className="lib-gpu-hairline" aria-hidden="true" />
                  </>
                ) : null}
                {virtualItems.map((item) => {
                  const entry = visibleCues[item.index];
                  if (!entry) return null;
                  const { cue, index: originalIndex } = entry;
                  const isCurrent = originalIndex === currentIndex;
                  const isPast = currentIndex >= 0 && originalIndex < currentIndex;
                  return (
                    <LibCueRow
                      key={`${activeMedia.record.id}:${cue.id}`}
                      cue={cue}
                      virtualIndex={item.index}
                      originalIndex={originalIndex}
                      isCurrent={isCurrent}
                      isPast={isPast}
                      isLoop={loopCueId === cue.id}
                      activeWordIndex={isCurrent ? activeWordIndex : -1}
                      passedWordCount={isCurrent ? passedWordCount : 0}
                      showTeleprompterBar={isCurrent && scrollEffect === 'teleprompter'}
                      showTranslation={showTranslation}
                      hoverDictEnabled={settings.hoverDictEnabled}
                      phraseUnderlineEnabled={settings.phraseUnderlineEnabled}
                      searchQuery={cueSearch}
                      measureElement={virtualizer.measureElement}
                      onSeek={handleRowSeek}
                      onToggleLoop={handleRowLoop}
                      onWordEnter={onWordEnter}
                      onWordLeave={onWordLeave}
                    />
                  );
                })}
              </div>
            )}
          </div>
          {!follow && !searching && visibleCues.length > 0 ? (
            <button type="button" className="lib-follow" onClick={() => setFollow(true)}>
              回到当前句
            </button>
          ) : null}
        </div>

        <div className="lib-sb-dock">
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="lib-dock-btn"
              onClick={prevCue}
              title={`上一句 (${shortcutToLabel(settings.shortcuts.prev)})`}
            >
              <PrevIcon size={13} />
            </button>
            <button
              type="button"
              className="lib-dock-btn lib-dock-play"
              onClick={togglePlay}
              title="播放 / 暂停"
            >
              {paused ? <PlayIcon size={13} /> : <PauseIcon size={13} />}
            </button>
            <button
              type="button"
              className="lib-dock-btn"
              onClick={replayCue}
              title={`重播本句 (${shortcutToLabel(settings.shortcuts.replay)})`}
            >
              <ReplayIcon size={13} />
            </button>
            <button
              type="button"
              className="lib-dock-btn"
              onClick={nextCue}
              title={`下一句 (${shortcutToLabel(settings.shortcuts.next)})`}
            >
              <NextIcon size={13} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className={`lib-dock-btn${autoPauseEnabled ? ' is-active' : ''}`}
              onClick={toggleAutoPause}
              title="句末自动暂停"
            >
              停
            </button>
            <button
              type="button"
              className={`lib-dock-btn${loopCueId ? ' is-active' : ''}`}
              onClick={toggleLoopCurrent}
              title="单句循环"
            >
              <RepeatIcon size={13} />
            </button>
            <button
              type="button"
              className={`lib-dock-btn${Math.abs(playbackRate - 1) > 0.05 ? ' is-active' : ''}`}
              onClick={() => setRate(nextPlaybackRate(playbackRate))}
              title="切换倍速 (0.5x / 1x / 1.5x)"
            >
              {playbackRate.toFixed(1)}x
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
