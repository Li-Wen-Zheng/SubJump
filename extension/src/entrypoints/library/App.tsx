import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AutoPause,
  CueIndex,
  cuesToSrt,
  cuesToVtt,
  parseSubtitleFile,
  sanitizeDownloadFilename,
  wordProgressAt,
  type Cue,
} from '@subjump/core';
import { browser } from 'wxt/browser';
import { bindShortcuts } from '@/content/shortcuts';
import { downloadText } from '@/shared/download';
import {
  commitOfflineVideo,
  deleteOfflineVideo,
  formatBytes,
  listOfflineVideos,
  loadOfflineVideoMedia,
  saveLocalMediaToOffline,
  type OfflineVideoRecord,
} from '@/storage/offline-videos';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  resolveShortcuts,
  shortcutToLabel,
  watchSettings,
  type Settings,
} from '@/storage/settings';
import { PAGE_STYLES } from '@/ui/page-styles';
import { DictHoverCard, InteractiveCueWords, useHoverDict } from '@/ui/DictHoverCard';
import { handleGlassPointerMove } from '@/ui/glass';
import { useDocumentThemeSync } from '@/ui/theme';
import {
  DownloadIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  RepeatIcon,
  ReplayIcon,
  UploadIcon,
} from '@/ui/icons';

const LIBRARY_STYLES = `
${PAGE_STYLES}
.lib-page { max-width: 1220px; margin: 0 auto; padding: 20px 20px 40px; }
.lib-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 16px; }
.lib-search {
  flex: 1 1 240px;
  min-width: 180px;
  background: var(--pg-card);
  color: var(--pg-text);
  border: 1px solid var(--pg-border);
  border-radius: 9px;
  padding: 8px 12px;
  font-size: 13px;
}
.lib-search:focus { outline: 2px solid var(--pg-accent-soft); border-color: var(--pg-accent); }
.lib-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 14px;
}
.lib-card {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 13px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: border-color 140ms ease, transform 140ms ease;
}
.lib-card:hover { border-color: var(--pg-border-strong); }
.lib-thumb {
  position: relative;
  aspect-ratio: 16 / 9;
  background: #111827;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  overflow: hidden;
}
.lib-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.lib-thumb-empty { color: rgba(255,255,255,0.65); font-size: 13px; }
.lib-site-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(0, 0, 0, 0.72);
  color: #fff;
}
.lib-dur-badge {
  position: absolute;
  bottom: 8px;
  right: 8px;
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  background: rgba(0, 0, 0, 0.75);
  color: #fff;
}
.lib-card-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
.lib-card-title {
  font-weight: 600;
  font-size: 14px;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  cursor: pointer;
}
.lib-card-meta { font-size: 12px; color: var(--pg-dim); }
.lib-card-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 4px; }

.lib-player-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(320px, 420px);
  gap: 16px;
  align-items: start;
}
@media (max-width: 960px) {
  .lib-player-layout { grid-template-columns: 1fr; }
}
.lib-stage {
  background: #000;
  border-radius: 14px;
  overflow: hidden;
  position: relative;
  border: 1px solid var(--pg-border);
}
.lib-video {
  width: 100%;
  max-height: 70vh;
  display: block;
  background: #000;
}
.lib-overlay {
  position: absolute;
  left: 50%;
  bottom: 58px;
  transform: translateX(-50%);
  width: max-content;
  max-width: 88%;
  text-align: center;
  pointer-events: none;
  padding: 5px 12px;
  border-radius: 8px;
}
.lib-overlay[data-bg="frosted"] {
  background: rgba(18, 20, 24, 0.45);
  backdrop-filter: blur(8px);
}
.lib-overlay[data-bg="soft-pill"] {
  background: rgba(0, 0, 0, 0.55);
}
.lib-overlay-orig {
  color: #fff;
  font-weight: 600;
  line-height: 1.38;
  text-shadow: 0 1px 4px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.95);
}
.lib-overlay-trans {
  color: rgba(241, 245, 249, 0.92);
  margin-top: 2px;
  text-shadow: 0 1px 4px rgba(0,0,0,0.95);
}
.lib-word-active {
  background: rgba(59, 130, 246, 0.45);
  border-radius: 4px;
  padding: 0 2px;
}
.lib-word-past { color: rgba(255, 255, 255, 0.95); }
.lib-word-upcoming { color: rgba(255, 255, 255, 0.6); }

.lib-video-info {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 13px;
  padding: 14px 16px;
  margin-top: 12px;
}
.lib-video-title { margin: 0 0 6px; font-size: 16px; font-weight: 700; }

.lib-sidebar {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  height: min(78vh, 720px);
  overflow: hidden;
}
.lib-sb-head {
  padding: 10px 12px;
  border-bottom: 1px solid var(--pg-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lib-sb-head-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.lib-sb-list { flex: 1; overflow-y: auto; }
.lib-cue-row {
  padding: 9px 12px;
  border-bottom: 1px solid var(--pg-border);
  border-left: 3px solid transparent;
  cursor: pointer;
  transition: background 120ms ease;
}
.lib-cue-row:hover { background: var(--pg-elevated); }
.lib-cue-row.is-current {
  background: var(--pg-accent-soft);
  border-left-color: var(--pg-accent);
}
.lib-cue-row.is-loop { box-shadow: inset 0 0 0 1px var(--pg-accent); }
.lib-cue-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--pg-dim);
  margin-bottom: 2px;
}
.lib-cue-text { font-size: 14px; line-height: 1.48; }
.lib-cue-trans { font-size: 12.5px; color: var(--pg-dim); margin-top: 2px; }
.lib-sb-dock {
  padding: 8px 10px;
  border-top: 1px solid var(--pg-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  flex-wrap: wrap;
}
.lib-dock-btn {
  position: relative;
  overflow: hidden;
  appearance: none;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-glass-bg);
  color: var(--pg-text);
  border-radius: 999px;
  height: 31px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--pg-glass-highlight), 0 1px 4px rgba(0, 0, 0, 0.1);
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms ease, box-shadow 160ms ease, color 160ms ease;
}
.lib-dock-btn::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at var(--sj-mx, 50%) var(--sj-my, 50%), var(--pg-glass-sheen), transparent 65%);
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.lib-dock-btn:hover::after { opacity: 1; }
.lib-dock-btn:hover {
  border-color: var(--pg-accent);
  color: var(--pg-accent);
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 var(--pg-glass-highlight);
}
.lib-dock-btn:active { transform: scale(0.93); }
.lib-dock-btn.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.28), rgba(96, 165, 250, 0.14));
  border-color: rgba(96, 165, 250, 0.45);
  color: var(--pg-accent);
  font-weight: 600;
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.25);
}
.lib-import-panel {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 13px;
  padding: 14px 16px;
  margin-bottom: 16px;
}
`;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function siteLabel(site: OfflineVideoRecord['site']): string {
  if (site === 'youtube') return 'YouTube';
  if (site === 'bilibili') return 'B 站';
  return '本地文件';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function readQueryId(): string | null {
  try {
    return new URL(location.href).searchParams.get('id');
  } catch {
    return null;
  }
}

export function LibraryApp() {
  useDocumentThemeSync();
  const [records, setRecords] = useState<OfflineVideoRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(() => readQueryId());
  const [searchQuery, setSearchQuery] = useState('');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [statusMessage, setStatusMessage] = useState('');

  // 本地视频导入表单
  const [importOpen, setImportOpen] = useState(false);
  const [importVideoFile, setImportVideoFile] = useState<File | null>(null);
  const [importSubFile, setImportSubFile] = useState<File | null>(null);
  const [importTitle, setImportTitle] = useState('');
  const [importing, setImporting] = useState(false);

  // 播放器状态
  const [activeMedia, setActiveMedia] = useState<{
    record: OfflineVideoRecord;
    videoUrl: string;
    audioUrl?: string;
  } | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [cueSearch, setCueSearch] = useState('');
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [activeWordIndex, setActiveWordIndex] = useState(-1);
  const [passedWordCount, setPassedWordCount] = useState(0);
  const [paused, setPaused] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [autoPauseEnabled, setAutoPauseEnabled] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);
  const [loopCueId, setLoopCueId] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cueRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const subUploadRef = useRef<HTMLInputElement | null>(null);
  const autoPauseRef = useRef(new AutoPause());
  const autoPausedRef = useRef(false);
  const hoverPausedRef = useRef(false);

  const pauseForHover = useCallback((): boolean => {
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
  }, [settings.hoverDictEnabled, settings.hoverDictAutoPause]);

  const resumeFromHover = useCallback(() => {
    if (!hoverPausedRef.current) return;
    hoverPausedRef.current = false;
    const video = videoRef.current;
    if (!video || !video.paused) return;
    void video.play().catch(() => {});
    if (audioRef.current) void audioRef.current.play().catch(() => {});
  }, []);

  const hoverDict = useHoverDict({
    enabled: Boolean(activeMedia) && settings.hoverDictEnabled,
    autoPlay: settings.hoverDictAutoPlay,
    onPauseForHover: pauseForHover,
    onResumeFromHover: resumeFromHover,
  });

  const refreshList = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listOfflineVideos();
      setRecords(list);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void refreshList();
    void loadSettings().then((loaded) => {
      setSettings(loaded);
      setAutoPauseEnabled(loaded.autoPauseEnabled);
      autoPauseRef.current.setEnabled(loaded.autoPauseEnabled);
    });
    const unwatch = watchSettings((next) => setSettings(next));
    const onPop = (): void => {
      setSelectedId(readQueryId());
    };
    window.addEventListener('popstate', onPop);
    return () => {
      unwatch();
      window.removeEventListener('popstate', onPop);
    };
  }, [refreshList]);

  const navigateTo = (id: string | null): void => {
    const url = new URL(location.href);
    if (id) url.searchParams.set('id', id);
    else url.searchParams.delete('id');
    window.history.pushState({}, '', url.toString());
    setSelectedId(id);
    setCueSearch('');
    setLoopCueId(null);
    setCurrentIndex(-1);
  };

  useEffect(() => {
    let revoked = false;
    let vUrl = '';
    let aUrl = '';

    if (!selectedId) {
      setActiveMedia(null);
      return;
    }

    setLoadingMedia(true);
    void loadOfflineVideoMedia(selectedId)
      .then((loaded) => {
        if (revoked) return;
        if (!loaded) {
          setActiveMedia(null);
          setStatusMessage('未找到该离线视频，可能已被删除。');
          return;
        }
        vUrl = URL.createObjectURL(loaded.videoBlob);
        if (loaded.audioBlob) aUrl = URL.createObjectURL(loaded.audioBlob);
        setActiveMedia({
          record: loaded.record,
          videoUrl: vUrl,
          ...(aUrl ? { audioUrl: aUrl } : {}),
        });
        autoPauseRef.current.reset();
        autoPauseRef.current.setEnabled(autoPauseEnabled);
      })
      .finally(() => {
        if (!revoked) setLoadingMedia(false);
      });

    return () => {
      revoked = true;
      if (vUrl) URL.revokeObjectURL(vUrl);
      if (aUrl) URL.revokeObjectURL(aUrl);
    };
  }, [selectedId]);

  const cueIndex = useMemo(() => {
    if (!activeMedia) return null;
    return new CueIndex(activeMedia.record.cues);
  }, [activeMedia]);

  const visibleCues = useMemo(() => {
    if (!cueIndex) return [];
    const q = cueSearch.trim().toLowerCase();
    const list = cueIndex.cues.map((cue, index) => ({ cue, index }));
    if (!q) return list;
    return list.filter(
      ({ cue }) =>
        cue.text.toLowerCase().includes(q) ||
        Boolean(cue.translation && cue.translation.toLowerCase().includes(q)),
    );
  }, [cueIndex, cueSearch]);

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
    (index: number, forcePlay = false) => {
      const video = videoRef.current;
      if (!video || !cueIndex) return;
      const cue = cueIndex.at(index);
      if (!cue) return;
      hoverPausedRef.current = false;
      setLoopCueId(null);
      const wasPaused = video.paused;
      const targetTime = cue.start + Math.min(0.05, Math.max(0, (cue.end - cue.start) * 0.25));
      video.currentTime = targetTime;
      if (audioRef.current) audioRef.current.currentTime = targetTime;
      autoPauseRef.current.onSeek(cueIndex, cue.start);
      if (forcePlay || !wasPaused) {
        void video.play().catch(() => {});
        if (audioRef.current) void audioRef.current.play().catch(() => {});
      }
      const wp = wordProgressAt(cue, targetTime);
      setCurrentIndex(index);
      setActiveWordIndex(wp.activeIndex);
      setPassedWordCount(wp.passedCount);
      cueRowRefs.current.get(index)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
    [cueIndex],
  );

  const prevCue = useCallback(() => {
    const video = videoRef.current;
    if (!video || !cueIndex) return;
    const target = cueIndex.prevIndex(video.currentTime);
    if (target >= 0) seekToIndex(target);
  }, [cueIndex, seekToIndex]);

  const nextCue = useCallback(() => {
    const video = videoRef.current;
    if (!video || !cueIndex) return;
    const target = cueIndex.nextIndex(video.currentTime);
    if (target >= 0) seekToIndex(target);
  }, [cueIndex, seekToIndex]);

  const replayCue = useCallback(() => {
    const video = videoRef.current;
    if (!video || !cueIndex) return;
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
    const next = !autoPauseEnabled;
    setAutoPauseEnabled(next);
    autoPauseRef.current.setEnabled(next);
    if (next && cueIndex && videoRef.current) {
      autoPauseRef.current.arm(cueIndex, videoRef.current.currentTime);
    }
  }, [autoPauseEnabled, cueIndex]);

  const toggleLoopCurrent = useCallback(() => {
    const video = videoRef.current;
    if (!video || !cueIndex) return;
    const idx = cueIndex.indexAt(video.currentTime);
    const cue = idx >= 0 ? cueIndex.at(idx) : undefined;
    if (!cue) return;
    if (loopCueId === cue.id) {
      setLoopCueId(null);
      autoPauseRef.current.arm(cueIndex, video.currentTime);
    } else {
      autoPauseRef.current.reset();
      seekToIndex(idx, true);
      setLoopCueId(cue.id);
    }
  }, [cueIndex, loopCueId, seekToIndex]);

  // 播放进度与词级同步循环
  useEffect(() => {
    if (!activeMedia || !cueIndex) return;
    let raf = 0;
    const tick = (): void => {
      const video = videoRef.current;
      if (video && video.readyState >= 1) {
        const time = video.currentTime;
        const idx = cueIndex.highlightIndexAt(time);
        const cue = idx >= 0 ? cueIndex.at(idx) : undefined;
        const wp = wordProgressAt(cue, time);

        setCurrentIndex((prev) => (prev === idx ? prev : idx));
        setActiveWordIndex((prev) => (prev === wp.activeIndex ? prev : wp.activeIndex));
        setPassedWordCount((prev) => (prev === wp.passedCount ? prev : wp.passedCount));
        setPaused(video.paused);
        setPlaybackRate(video.playbackRate);

        syncAudioToVideo(false);

        if (loopCueId) {
          const looping = cueIndex.cues.find((c) => c.id === loopCueId);
          if (looping && time >= looping.end - 0.03) {
            video.currentTime = looping.start + 0.01;
            if (audioRef.current) audioRef.current.currentTime = looping.start + 0.01;
          }
        } else if (autoPauseEnabled && autoPauseRef.current.tick(time)) {
          autoPausedRef.current = true;
          video.pause();
          audioRef.current?.pause();
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [activeMedia, cueIndex, loopCueId, autoPauseEnabled, syncAudioToVideo]);

  // 自动滚动跟随当前句
  useEffect(() => {
    if (currentIndex < 0 || cueSearch.trim()) return;
    cueRowRefs.current.get(currentIndex)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [currentIndex, cueSearch]);

  // 绑定离线快捷键
  useEffect(() => {
    if (!activeMedia) return;
    return bindShortcuts({
      site: activeMedia.record.site === 'bilibili' ? 'bilibili' : 'youtube',
      getMap: () =>
        resolveShortcuts(
          settings,
          activeMedia.record.site === 'bilibili' ? 'bilibili' : 'youtube',
        ),
      handlers: {
        prev: prevCue,
        replay: replayCue,
        next: nextCue,
        autoPause: toggleAutoPause,
        loop: toggleLoopCurrent,
        rate05: () => setRate(0.5),
        rate1: () => setRate(1),
        rate15: () => setRate(1.5),
        toggleOverlay: () => {},
        toggleSidebar: () => {},
      },
    });
  }, [activeMedia, settings, prevCue, replayCue, nextCue, toggleAutoPause, toggleLoopCurrent, setRate]);

  const handleDownloadSubtitles = (record: OfflineVideoRecord, format: 'srt' | 'vtt' = 'srt'): void => {
    if (record.cues.length === 0) {
      setStatusMessage('该离线视频没有字幕数据。');
      return;
    }
    const content = format === 'vtt' ? cuesToVtt(record.cues) : cuesToSrt(record.cues);
    const filename = `${sanitizeDownloadFilename(record.title || record.videoId)}.${format}`;
    downloadText(filename, content);
    setStatusMessage(`已下载字幕：${filename}`);
  };

  const handleExportVideo = async (id: string): Promise<void> => {
    const loaded = await loadOfflineVideoMedia(id);
    if (!loaded) return;
    const base = sanitizeDownloadFilename(loaded.record.title || loaded.record.videoId);
    const vExt = loaded.record.videoMime.includes('webm') ? 'webm' : 'mp4';
    triggerBlobDownload(loaded.videoBlob, `${base}.${vExt}`);
    if (loaded.audioBlob) {
      const aExt = loaded.record.audioMime?.includes('webm') ? 'webm' : 'm4a';
      triggerBlobDownload(loaded.audioBlob, `${base}.audio.${aExt}`);
      setStatusMessage('已导出视频与音频轨道文件。');
    } else {
      setStatusMessage(`已导出视频文件：${base}.${vExt}`);
    }
  };

  const handleDelete = async (record: OfflineVideoRecord): Promise<void> => {
    if (!window.confirm(`确认从本地离线库删除「${record.title}」？`)) return;
    await deleteOfflineVideo(record.id);
    if (selectedId === record.id) navigateTo(null);
    await refreshList();
    setStatusMessage('已删除离线视频。');
  };

  const handleReplaceSubtitles = async (file: File): Promise<void> => {
    if (!activeMedia) return;
    try {
      const text = await file.text();
      const cues = parseSubtitleFile(text);
      const updated: OfflineVideoRecord = {
        ...activeMedia.record,
        cues,
        updatedAt: Date.now(),
      };
      await commitOfflineVideo(updated);
      setActiveMedia({ ...activeMedia, record: updated });
      await refreshList();
      setStatusMessage(`已更新离线字幕（${cues.length} 句）。`);
    } catch (err) {
      setStatusMessage(`导入字幕失败：${(err as Error).message}`);
    }
  };

  const handleImportLocal = async (): Promise<void> => {
    if (!importVideoFile) return;
    setImporting(true);
    try {
      let cues: Cue[] = [];
      if (importSubFile) {
        const text = await importSubFile.text();
        cues = parseSubtitleFile(text);
      }
      const title =
        importTitle.trim() || importVideoFile.name.replace(/\.[^.]+$/, '') || '本地视频';
      const id = `local:${Date.now().toString(36)}`;
      const saved = await saveLocalMediaToOffline({
        id,
        title,
        duration: 0,
        cues,
        videoFile: importVideoFile,
      });
      setImportOpen(false);
      setImportVideoFile(null);
      setImportSubFile(null);
      setImportTitle('');
      await refreshList();
      navigateTo(saved.id);
    } catch (err) {
      setStatusMessage(`导入失败：${(err as Error).message}`);
    } finally {
      setImporting(false);
    }
  };

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (rec) =>
        rec.title.toLowerCase().includes(q) ||
        rec.videoId.toLowerCase().includes(q) ||
        rec.cues.some((cue) => cue.text.toLowerCase().includes(q)),
    );
  }, [records, searchQuery]);

  const totalStorageBytes = useMemo(
    () => records.reduce((sum, item) => sum + (item.totalBytes || 0), 0),
    [records],
  );

  const currentCue =
    cueIndex && currentIndex >= 0 ? cueIndex.at(currentIndex) : undefined;

  return (
    <div
      className="pg"
      onPointerMove={(event) => handleGlassPointerMove(event, '.pg-btn, .lib-dock-btn')}
    >
      <style>{LIBRARY_STYLES}</style>
      <main className="lib-page">
        <header className="pg-header-bar">
          <div className="pg-brand">
            <div className="pg-logo">SJ</div>
            <div>
              <h1 className="pg-title">SubJump 离线视频库</h1>
              <div className="pg-subtitle">
                纯本地存储（IndexedDB）· 无网络也可浏览并逐句跳转 · 已存 {records.length} 个视频（
                {formatBytes(totalStorageBytes)}）
              </div>
            </div>
          </div>
          <div className="pg-row">
            {selectedId ? (
              <button className="pg-btn" onClick={() => navigateTo(null)}>
                ← 返回视频列表
              </button>
            ) : (
              <button className="pg-btn" onClick={() => setImportOpen((v) => !v)}>
                + 导入本地视频
              </button>
            )}
            <button className="pg-btn" onClick={() => void browser.runtime.openOptionsPage()}>
              插件设置
            </button>
          </div>
        </header>

        {statusMessage ? (
          <div className="pg-card" style={{ padding: '10px 14px', marginBottom: 14 }}>
            <span>{statusMessage}</span>
          </div>
        ) : null}

        {selectedId ? (
          loadingMedia ? (
            <div className="pg-card">正在从本地存储加载视频与字幕…</div>
          ) : !activeMedia ? (
            <div className="pg-card">
              <p style={{ marginTop: 0 }}>未找到指定的离线视频。</p>
              <button className="pg-btn primary" onClick={() => navigateTo(null)}>
                返回视频列表
              </button>
            </div>
          ) : (
            <div className="lib-player-layout">
              <div>
                <div className="lib-stage">
                  <video
                    ref={videoRef}
                    className="lib-video"
                    src={activeMedia.videoUrl}
                    controls
                    playsInline
                    onPlay={() => {
                      autoPausedRef.current = false;
                      if (cueIndex && videoRef.current) {
                        autoPauseRef.current.onPlay(cueIndex, videoRef.current.currentTime);
                      }
                      syncAudioToVideo(true);
                    }}
                    onPause={() => {
                      const byAuto = autoPausedRef.current;
                      autoPausedRef.current = false;
                      autoPauseRef.current.onPause(byAuto);
                      audioRef.current?.pause();
                    }}
                    onSeeking={() => {
                      if (cueIndex && videoRef.current) {
                        autoPauseRef.current.onSeek(cueIndex, videoRef.current.currentTime);
                      }
                      syncAudioToVideo(true);
                    }}
                    onRateChange={() => {
                      if (cueIndex && videoRef.current) {
                        autoPauseRef.current.onRateChange(cueIndex, videoRef.current.currentTime);
                      }
                      syncAudioToVideo(false);
                    }}
                    onVolumeChange={() => syncAudioToVideo(false)}
                  />
                  {activeMedia.audioUrl ? (
                    <audio ref={audioRef} src={activeMedia.audioUrl} preload="auto" />
                  ) : null}

                  {currentCue ? (
                    <div
                      className="lib-overlay"
                      data-bg={
                        settings.overlayBgMode === 'transparent'
                          ? 'soft-pill'
                          : settings.overlayBgMode
                      }
                      style={{ fontSize: `${settings.overlayFontSize}px` }}
                    >
                      <div className="lib-overlay-orig">
                        <InteractiveCueWords
                          text={currentCue.text}
                          words={currentCue.words}
                          isCurrent
                          activeWordIndex={activeWordIndex}
                          passedWordCount={passedWordCount}
                          hoverEnabled={settings.hoverDictEnabled}
                          onWordEnter={hoverDict.handleWordEnter}
                          onWordLeave={hoverDict.handleWordLeave}
                          wordClassNames={{
                            active: 'lib-word-active',
                            past: 'lib-word-past',
                            upcoming: 'lib-word-upcoming',
                          }}
                        />
                      </div>
                      {showTranslation && currentCue.translation ? (
                        <div
                          className="lib-overlay-trans"
                          style={{ fontSize: `${Math.round(settings.overlayFontSize * 0.78)}px` }}
                        >
                          {currentCue.translation}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="lib-video-info">
                  <h2 className="lib-video-title">{activeMedia.record.title}</h2>
                  <div className="pg-note" style={{ marginTop: 0 }}>
                    {siteLabel(activeMedia.record.site)} ·{' '}
                    {formatBytes(activeMedia.record.totalBytes)} ·{' '}
                    {activeMedia.record.cues.length} 句字幕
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
                  <div className="pg-actions">
                    <button
                      className="pg-btn"
                      onClick={() => handleDownloadSubtitles(activeMedia.record, 'srt')}
                      disabled={activeMedia.record.cues.length === 0}
                    >
                      下载字幕 (.srt)
                    </button>
                    <button
                      className="pg-btn"
                      onClick={() => handleDownloadSubtitles(activeMedia.record, 'vtt')}
                      disabled={activeMedia.record.cues.length === 0}
                    >
                      下载字幕 (.vtt)
                    </button>
                    <button
                      className="pg-btn"
                      onClick={() => void handleExportVideo(activeMedia.record.id)}
                    >
                      导出视频文件
                    </button>
                    <button className="pg-btn" onClick={() => subUploadRef.current?.click()}>
                      导入 / 替换字幕
                    </button>
                    <button
                      className="pg-btn danger"
                      onClick={() => void handleDelete(activeMedia.record)}
                      style={{ marginLeft: 'auto' }}
                    >
                      删除离线缓存
                    </button>
                  </div>
                  <input
                    ref={subUploadRef}
                    type="file"
                    accept=".srt,.vtt,.txt,.xml"
                    style={{ display: 'none' }}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void handleReplaceSubtitles(file);
                      event.target.value = '';
                    }}
                  />
                </div>
              </div>

              <aside className="lib-sidebar" aria-label="离线字幕跳句栏">
                <div className="lib-sb-head">
                  <div className="lib-sb-head-top">
                    <strong>
                      字幕跳句（
                      {currentIndex >= 0
                        ? `${currentIndex + 1}/${activeMedia.record.cues.length}`
                        : `${activeMedia.record.cues.length} 句`}
                      ）
                    </strong>
                    <button
                      className={`lib-dock-btn${showTranslation ? ' is-active' : ''}`}
                      onClick={() => setShowTranslation((v) => !v)}
                    >
                      译文
                    </button>
                  </div>
                  <input
                    className="lib-search"
                    style={{ flex: 'none', padding: '5px 9px' }}
                    type="text"
                    value={cueSearch}
                    placeholder="搜索离线字幕关键字并点击跳转…"
                    onChange={(event) => setCueSearch(event.target.value)}
                  />
                </div>

                <div className="lib-sb-list">
                  {visibleCues.length === 0 ? (
                    <div className="pg-note" style={{ padding: 16, textAlign: 'center' }}>
                      {activeMedia.record.cues.length === 0
                        ? '暂无字幕，可点击下方「导入 / 替换字幕」加载 .srt/.vtt 文件。'
                        : '未找到匹配的字幕。'}
                    </div>
                  ) : (
                    visibleCues.map(({ cue, index }) => {
                      const isCurrent = index === currentIndex;
                      const isLoop = loopCueId === cue.id;
                      return (
                        <div
                          key={cue.id}
                          ref={(el) => {
                            if (el) cueRowRefs.current.set(index, el);
                            else cueRowRefs.current.delete(index);
                          }}
                          className={`lib-cue-row${isCurrent ? ' is-current' : ''}${isLoop ? ' is-loop' : ''}`}
                          onClick={() => seekToIndex(index)}
                          onDoubleClick={() => {
                            if (isLoop) setLoopCueId(null);
                            else {
                              seekToIndex(index, true);
                              setLoopCueId(cue.id);
                            }
                          }}
                        >
                          <div className="lib-cue-meta">
                            <span>{formatTime(cue.start)}</span>
                            <span>{isLoop ? '循环中' : `#${index + 1}`}</span>
                          </div>
                          <div className="lib-cue-text">
                            <InteractiveCueWords
                              text={cue.text}
                              words={cue.words}
                              isCurrent={isCurrent}
                              activeWordIndex={activeWordIndex}
                              passedWordCount={passedWordCount}
                              hoverEnabled={settings.hoverDictEnabled}
                              onWordEnter={hoverDict.handleWordEnter}
                              onWordLeave={hoverDict.handleWordLeave}
                            />
                          </div>
                          {showTranslation && cue.translation ? (
                            <div className="lib-cue-trans">{cue.translation}</div>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="lib-sb-dock">
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      className="lib-dock-btn"
                      onClick={prevCue}
                      title={`上一句 (${shortcutToLabel(settings.shortcuts.prev)})`}
                    >
                      <PrevIcon size={13} />
                    </button>
                    <button className="lib-dock-btn is-active" onClick={togglePlay} title="播放 / 暂停">
                      {paused ? <PlayIcon size={13} /> : <PauseIcon size={13} />}
                    </button>
                    <button
                      className="lib-dock-btn"
                      onClick={replayCue}
                      title={`重播本句 (${shortcutToLabel(settings.shortcuts.replay)})`}
                    >
                      <ReplayIcon size={13} />
                    </button>
                    <button
                      className="lib-dock-btn"
                      onClick={nextCue}
                      title={`下一句 (${shortcutToLabel(settings.shortcuts.next)})`}
                    >
                      <NextIcon size={13} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      className={`lib-dock-btn${autoPauseEnabled ? ' is-active' : ''}`}
                      onClick={toggleAutoPause}
                      title="句末自动暂停"
                    >
                      停
                    </button>
                    <button
                      className={`lib-dock-btn${loopCueId ? ' is-active' : ''}`}
                      onClick={toggleLoopCurrent}
                      title="单句循环"
                    >
                      <RepeatIcon size={13} />
                    </button>
                    <button
                      className="lib-dock-btn"
                      onClick={() => {
                        const rates = [0.5, 1, 1.5];
                        const idx = rates.findIndex((r) => Math.abs(playbackRate - r) < 0.05);
                        setRate(rates[(idx + 1) % rates.length]!);
                      }}
                    >
                      {playbackRate.toFixed(1)}x
                    </button>
                  </div>
                </div>
              </aside>
            </div>
          )
        ) : (
          <>
            {importOpen ? (
              <section className="lib-import-panel">
                <h2 style={{ margin: '0 0 8px', fontSize: 15 }}>导入本地视频到离线库</h2>
                <div className="pg-grid">
                  <label className="pg-field">
                    <span>视频标题</span>
                    <input
                      type="text"
                      value={importTitle}
                      placeholder="留空则使用文件名"
                      onChange={(e) => setImportTitle(e.target.value)}
                    />
                  </label>
                  <label className="pg-field">
                    <span>视频文件（.mp4 / .webm）</span>
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => setImportVideoFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <label className="pg-field">
                    <span>字幕文件（可选 .srt / .vtt / .xml）</span>
                    <input
                      type="file"
                      accept=".srt,.vtt,.txt,.xml"
                      onChange={(e) => setImportSubFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
                <div className="pg-actions">
                  <button
                    className="pg-btn primary"
                    disabled={!importVideoFile || importing}
                    onClick={() => void handleImportLocal()}
                  >
                    <UploadIcon size={13} />
                    {importing ? '保存中…' : '保存到本地离线库'}
                  </button>
                  <button className="pg-btn" onClick={() => setImportOpen(false)}>
                    取消
                  </button>
                </div>
              </section>
            ) : null}

            <div className="lib-toolbar">
              <input
                className="lib-search"
                type="text"
                value={searchQuery}
                placeholder="搜索已下载的视频标题或字幕文本…"
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {loadingList ? (
              <div className="pg-card">正在读取本地离线视频…</div>
            ) : filteredRecords.length === 0 ? (
              <div className="pg-card">
                <p style={{ margin: '0 0 8px' }}>
                  {records.length === 0
                    ? '离线视频库为空。在 YouTube 或 B 站视频页点击「下载视频」即可将视频与字幕保存到本地，断网也能浏览与跳句。'
                    : '未找到匹配的离线视频。'}
                </p>
              </div>
            ) : (
              <div className="lib-grid">
                {filteredRecords.map((item) => (
                  <article key={item.id} className="lib-card">
                    <div className="lib-thumb" onClick={() => navigateTo(item.id)}>
                      {item.thumbDataUrl ? (
                        <img src={item.thumbDataUrl} alt={item.title} />
                      ) : (
                        <div className="lib-thumb-empty">{siteLabel(item.site)} 离线视频</div>
                      )}
                      <span className="lib-site-badge">{siteLabel(item.site)}</span>
                      {item.duration > 0 ? (
                        <span className="lib-dur-badge">{formatTime(item.duration)}</span>
                      ) : null}
                    </div>
                    <div className="lib-card-body">
                      <div
                        className="lib-card-title"
                        title={item.title}
                        onClick={() => navigateTo(item.id)}
                      >
                        {item.title}
                      </div>
                      <div className="lib-card-meta">
                        {item.cues.length} 句字幕 · {formatBytes(item.totalBytes)} ·{' '}
                        {new Date(item.updatedAt).toLocaleDateString()}
                      </div>
                      <div className="lib-card-actions">
                        <button className="pg-btn primary" onClick={() => navigateTo(item.id)}>
                          <PlayIcon size={12} /> 播放与跳句
                        </button>
                        <button
                          className="pg-btn"
                          disabled={item.cues.length === 0}
                          onClick={() => handleDownloadSubtitles(item, 'srt')}
                          title="下载 SRT 字幕"
                        >
                          <DownloadIcon size={12} /> 字幕
                        </button>
                        <button
                          className="pg-btn"
                          onClick={() => void handleExportVideo(item.id)}
                          title="导出视频文件到本地磁盘"
                        >
                          导出
                        </button>
                        <button
                          className="pg-btn danger"
                          onClick={() => void handleDelete(item)}
                          style={{ marginLeft: 'auto' }}
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </main>
      {hoverDict.session ? (
        <DictHoverCard
          session={hoverDict.session}
          onCardEnter={hoverDict.handleCardEnter}
          onCardLeave={hoverDict.handleCardLeave}
          onReplayAudio={hoverDict.replayAudio}
          onClose={hoverDict.close}
        />
      ) : null}
    </div>
  );
}
