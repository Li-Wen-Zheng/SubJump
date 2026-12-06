import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent as ReactDragEvent } from 'react';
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
import { exportOfflineVideoToFolder } from '@/media/folder-export';
import {
  pickExportFolder,
  requestDirectoryPermission,
  supportsDirectoryPicker,
} from '@/shared/fs-access';
import {
  clearPlaybackProgress,
  commitOfflineVideo,
  deleteOfflineVideo,
  formatBytes,
  getExportFolderHandle,
  getOfflineVideo,
  getPlaybackProgress,
  listOfflineVideos,
  loadOfflineVideoMedia,
  saveExportFolderHandle,
  saveLocalMediaToOffline,
  savePlaybackProgress,
  type OfflineVideoRecord,
} from '@/storage/offline-videos';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  patchSettings,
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
  grid-template-columns: minmax(0, 1fr) clamp(340px, 30vw, 560px);
  gap: 16px;
  align-items: stretch;
}
.lib-player-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  min-height: 0;
}
@media (min-width: 961px) {
  .lib-page.is-player {
    max-width: none;
    margin: 0;
    height: 100vh;
    padding: 12px 16px 16px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .lib-page.is-player > .pg-card { flex: none; }
  .lib-page.is-player .pg-header-bar { flex: none; margin-bottom: 12px; padding: 8px 14px; }
  .lib-page.is-player .lib-player-layout { flex: 1; min-height: 0; }
  .lib-page.is-player .lib-stage { flex: 1; min-height: 0; }
  .lib-page.is-player .lib-video {
    width: 100%;
    height: 100%;
    max-height: none;
    object-fit: contain;
  }
  .lib-page.is-player .lib-video-info {
    margin-top: 0;
    flex: none;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
    padding: 10px 14px;
  }
  .lib-page.is-player .lib-video-head { flex: 1 1 240px; min-width: 0; }
  .lib-page.is-player .lib-video-title {
    margin: 0 0 2px;
    font-size: 14px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lib-page.is-player .lib-video-info .pg-note { margin: 0; }
  .lib-page.is-player .lib-video-info .pg-actions { margin: 0 0 0 auto; }
  .lib-page.is-player .lib-video-info .pg-btn { padding: 4px 11px; font-size: 12px; }
  .lib-page.is-player .lib-sidebar { height: auto; min-height: 0; }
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
  position: relative;
  padding: 10px 12px;
  border-bottom: 1px solid var(--pg-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lib-sb-head-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.lib-sb-tools { display: flex; align-items: center; gap: 6px; }
.lib-font-wrap { position: relative; display: inline-flex; }
.lib-font-pop {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 30;
  width: 232px;
  padding: 10px 12px;
  background: var(--pg-card);
  border: 1px solid var(--pg-border-strong);
  border-radius: 12px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.24), inset 0 1px 0 var(--pg-glass-highlight);
}
.lib-font-row { display: flex; align-items: center; gap: 8px; }
.lib-font-row + .lib-font-row { margin-top: 8px; }
.lib-font-name { flex: 1; font-size: 12px; color: var(--pg-dim); }
.lib-font-step {
  appearance: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--pg-glass-border);
  border-radius: 7px;
  background: var(--pg-glass-bg);
  color: var(--pg-text);
  font-size: 15px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease, transform 150ms ease;
}
.lib-font-step:hover:not(:disabled) { border-color: var(--pg-accent); color: var(--pg-accent); }
.lib-font-step:active:not(:disabled) { transform: scale(0.9); }
.lib-font-step:disabled { opacity: 0.35; cursor: default; }
.lib-font-value {
  min-width: 40px;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.lib-font-hint { margin-top: 9px; font-size: 11px; color: var(--pg-dim); }
.lib-sb-list { flex: 1; min-height: 0; overflow-y: auto; }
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
.lib-cue-text { font-size: var(--lib-sb-font-size, 14px); line-height: 1.48; }
.lib-cue-trans {
  font-size: calc(var(--lib-sb-font-size, 14px) * 0.86);
  color: var(--pg-dim);
  margin-top: 2px;
}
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
.lib-drop-hint {
  position: fixed;
  inset: 18px;
  z-index: 50;
  border: 2px dashed var(--pg-accent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--pg-bg) 78%, transparent);
  color: var(--pg-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 600;
  pointer-events: none;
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

/** 读取本地视频时长；失败时返回 0，不影响导入。 */
function probeVideoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let done = false;
    const finish = (duration: number): void => {
      if (done) return;
      done = true;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () =>
      finish(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0);
    video.onerror = () => finish(0);
    window.setTimeout(() => finish(0), 8000);
    video.src = url;
  });
}

function pickDroppedImportFiles(files: FileList): {
  video: File | null;
  subtitle: File | null;
} {
  let video: File | null = null;
  let subtitle: File | null = null;
  for (const file of files) {
    if (!video && file.type.startsWith('video/')) {
      video = file;
      continue;
    }
    if (!subtitle && /\.(srt|vtt|txt|xml)$/i.test(file.name)) {
      subtitle = file;
    }
  }
  return { video, subtitle };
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
  const [importProgress, setImportProgress] = useState<string>('');
  const [exportFolderHandle, setExportFolderHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [exportProgress, setExportProgress] = useState<{
    id: string;
    percent: number;
    text: string;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);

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
  const [fontMenuOpen, setFontMenuOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cueRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const subUploadRef = useRef<HTMLInputElement | null>(null);
  const fontMenuRef = useRef<HTMLDivElement | null>(null);
  const autoPauseRef = useRef(new AutoPause());
  const autoPausedRef = useRef(false);
  const hoverPausedRef = useRef(false);
  const resumeRef = useRef<{ position: number; duration: number } | null>(null);
  const lastProgressSaveRef = useRef(0);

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

  /** 记录当前播放位置，供下次进入断点续播。 */
  const saveProgress = useCallback((): void => {
    if (!activeMedia) return;
    const video = videoRef.current;
    if (!video || video.readyState < 1) return;
    const time = video.currentTime;
    const duration = video.duration;
    if (!Number.isFinite(time) || time < 1 || !Number.isFinite(duration) || duration <= 0) {
      return;
    }
    void savePlaybackProgress(activeMedia.record.id, time, duration).catch(() => {});
  }, [activeMedia]);

  useEffect(() => {
    void refreshList();
    void getExportFolderHandle()
      .then((handle) => setExportFolderHandle(handle))
      .catch(() => setExportFolderHandle(null));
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
    saveProgress();
    const url = new URL(location.href);
    if (id) url.searchParams.set('id', id);
    else url.searchParams.delete('id');
    window.history.pushState({}, '', url.toString());
    setSelectedId(id);
    setCueSearch('');
    setLoopCueId(null);
    setCurrentIndex(-1);
    setFontMenuOpen(false);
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
    resumeRef.current = null;
    lastProgressSaveRef.current = 0;
    void Promise.all([
      loadOfflineVideoMedia(selectedId),
      getPlaybackProgress(selectedId).catch(() => null),
    ])
      .then(([loaded, progress]) => {
        if (revoked) return;
        if (!loaded) {
          setActiveMedia(null);
          setStatusMessage('未找到该离线视频，可能已被删除。');
          return;
        }
        vUrl = URL.createObjectURL(loaded.videoBlob);
        if (loaded.audioBlob) aUrl = URL.createObjectURL(loaded.audioBlob);
        resumeRef.current = progress;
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

  /** 快捷调整视频内字幕 / 右侧字幕字号，并同步到全局设置。 */
  const adjustFontSize = useCallback(
    (target: 'overlay' | 'sidebar', delta: number): void => {
      const key = target === 'overlay' ? 'overlayFontSize' : 'sidebarFontSize';
      const min = target === 'overlay' ? 14 : 12;
      const max = target === 'overlay' ? 36 : 24;
      const current = settings[key];
      const next = Math.min(max, Math.max(min, current + delta));
      if (next === current) return;
      const patch = target === 'overlay' ? { overlayFontSize: next } : { sidebarFontSize: next };
      setSettings((prev) => ({ ...prev, ...patch }));
      void patchSettings(patch);
    },
    [settings],
  );

  useEffect(() => {
    if (!fontMenuOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!fontMenuRef.current?.contains(event.target as Node)) setFontMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setFontMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [fontMenuOpen]);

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

        if (!video.paused) {
          const now = performance.now();
          if (now - lastProgressSaveRef.current >= 4000) {
            lastProgressSaveRef.current = now;
            void savePlaybackProgress(activeMedia.record.id, time, video.duration).catch(() => {});
          }
        }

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

  // 页面隐藏或关闭时立即保存播放进度
  useEffect(() => {
    if (!activeMedia) return;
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
  }, [activeMedia, saveProgress]);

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

  const handlePickExportFolder = async (): Promise<void> => {
    try {
      const handle = await pickExportFolder();
      const permission = await requestDirectoryPermission(handle, 'readwrite');
      await saveExportFolderHandle(handle);
      setExportFolderHandle(handle);
      setStatusMessage(
        permission === 'granted'
          ? `导出文件夹已设为：${handle.name}`
          : '已选择文件夹，但未获得写入权限；请在设置页重新授权。',
      );
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        setStatusMessage(
          '已取消选择。提示：Chrome 不允许直接选择「下载」「桌面」「文档」根目录，请先新建一个子文件夹再选。',
        );
        return;
      }
      setStatusMessage(`选择导出文件夹失败：${(error as Error).message}`);
    }
  };

  const handleExportVideo = async (id: string): Promise<void> => {
    if (exportProgress) return;

    if (exportFolderHandle) {
      // 先申请权限，保证仍处于按钮点击的用户手势内
      const permission = await requestDirectoryPermission(exportFolderHandle, 'readwrite');
      if (permission === 'granted') {
        const record = records.find((item) => item.id === id) ?? (await getOfflineVideo(id));
        if (!record) {
          setStatusMessage('未找到该离线视频，可能已被删除。');
          return;
        }
        setExportProgress({ id, percent: 0, text: '准备写入导出文件夹…' });
        try {
          const result = await exportOfflineVideoToFolder(record, exportFolderHandle, (progress) => {
            const percent =
              progress.totalBytes > 0
                ? Math.min(99, Math.round((progress.loadedBytes / progress.totalBytes) * 100))
                : 0;
            setExportProgress({
              id,
              percent,
              text: `正在写入 ${progress.fileName}… ${percent}%`,
            });
          });
          setStatusMessage(
            `已导出到「${result.folderName}」：${result.files.join('、')}（${formatBytes(result.totalBytes)}）`,
          );
          return;
        } catch (error) {
          setStatusMessage(
            `写入导出文件夹失败：${(error as Error).message}，已回退到浏览器默认下载目录。`,
          );
        } finally {
          setExportProgress(null);
        }
      } else {
        setStatusMessage('导出文件夹未授权，已改用浏览器默认下载目录；可在设置页点击「重新授权」。');
      }
    }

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
    if (selectedId === record.id) navigateTo(null);
    await deleteOfflineVideo(record.id);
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
    setImportProgress('正在读取视频信息…');
    try {
      let cues: Cue[] = [];
      if (importSubFile) {
        const text = await importSubFile.text();
        cues = parseSubtitleFile(text);
      }
      const title =
        importTitle.trim() || importVideoFile.name.replace(/\.[^.]+$/, '') || '本地视频';
      const id = `local:${Date.now().toString(36)}`;
      const duration = await probeVideoDuration(importVideoFile);
      setImportProgress('正在写入离线库…');
      const saved = await saveLocalMediaToOffline({
        id,
        title,
        duration,
        cues,
        videoFile: importVideoFile,
        onProgress: (loadedBytes, totalBytes) => {
          const percent =
            totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 0;
          setImportProgress(`正在写入离线库 ${percent}%（${formatBytes(loadedBytes)}）`);
        },
      });
      setImportOpen(false);
      setImportVideoFile(null);
      setImportSubFile(null);
      setImportTitle('');
      setImportProgress('');
      await refreshList();
      navigateTo(saved.id);
    } catch (err) {
      setStatusMessage(`导入失败：${(err as Error).message}`);
    } finally {
      setImporting(false);
      setImportProgress('');
    }
  };

  const handleImportDrop = (event: ReactDragEvent<HTMLElement>): void => {
    event.preventDefault();
    setDragActive(false);
    const { video, subtitle } = pickDroppedImportFiles(event.dataTransfer.files);
    if (!video && !subtitle) {
      setStatusMessage('请拖入视频文件（.mp4 / .webm）和字幕文件（.srt / .vtt）。');
      return;
    }
    if (video) {
      setImportVideoFile(video);
      if (!importTitle.trim()) setImportTitle(video.name.replace(/\.[^.]+$/, ''));
    }
    if (subtitle) setImportSubFile(subtitle);
    navigateTo(null);
    setImportOpen(true);
    setStatusMessage('已载入拖入的文件，确认后点击「保存到本地离线库」。');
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
      <main
        className={`lib-page${selectedId && activeMedia ? ' is-player' : ''}`}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next)) return;
          setDragActive(false);
        }}
        onDrop={handleImportDrop}
      >
        {dragActive ? (
          <div className="lib-drop-hint">松开鼠标，把视频 / 字幕导入离线库</div>
        ) : null}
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
            ) : null}
            <button
              className="pg-btn"
              onClick={() => {
                if (selectedId) navigateTo(null);
                setImportOpen(true);
              }}
            >
              + 导入本地视频
            </button>
            <button
              className="pg-btn"
              disabled={!supportsDirectoryPicker()}
              onClick={() => void handlePickExportFolder()}
              title="选择后，离线库的「导出」会直接写入这个文件夹"
            >
              {exportFolderHandle ? `导出到：${exportFolderHandle.name}` : '设置导出文件夹'}
            </button>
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

        {exportProgress ? (
          <div className="pg-card" style={{ padding: '10px 14px', marginBottom: 14 }}>
            <span>{exportProgress.text}</span>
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
              <div className="lib-player-main">
                <div className="lib-stage">
                  <video
                    ref={videoRef}
                    className="lib-video"
                    src={activeMedia.videoUrl}
                    controls
                    playsInline
                    onLoadedMetadata={() => {
                      const saved = resumeRef.current;
                      resumeRef.current = null;
                      const video = videoRef.current;
                      if (!saved || !video || saved.position <= 3) return;
                      const duration =
                        Number.isFinite(video.duration) && video.duration > 0
                          ? video.duration
                          : saved.duration;
                      if (duration > 0 && saved.position >= duration - 5) {
                        void clearPlaybackProgress(activeMedia.record.id).catch(() => {});
                        return;
                      }
                      video.currentTime = saved.position;
                      const audio = audioRef.current;
                      if (audio && audio.readyState >= 1) audio.currentTime = saved.position;
                      setStatusMessage(`已从上次离开的 ${formatTime(saved.position)} 继续播放`);
                    }}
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
                      saveProgress();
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
                    onEnded={() => {
                      lastProgressSaveRef.current = 0;
                      void clearPlaybackProgress(activeMedia.record.id).catch(() => {});
                    }}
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
                  <div className="lib-video-head">
                    <h2 className="lib-video-title">{activeMedia.record.title}</h2>
                    <div className="pg-note" style={{ marginTop: 0 }}>
                      {siteLabel(activeMedia.record.site)}
                      {activeMedia.record.videoHeight
                        ? ` · ${activeMedia.record.videoHeight}p`
                        : ''}{' '}
                      · {formatBytes(activeMedia.record.totalBytes)} ·{' '}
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
                      disabled={Boolean(exportProgress)}
                      onClick={() => void handleExportVideo(activeMedia.record.id)}
                      title={
                        exportFolderHandle
                          ? `导出到「${exportFolderHandle.name}」`
                          : '导出视频文件到浏览器默认下载目录'
                      }
                    >
                      {exportProgress ? '导出中…' : '导出视频文件'}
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

              <aside
                className="lib-sidebar"
                aria-label="离线字幕跳句栏"
                style={{ '--lib-sb-font-size': `${settings.sidebarFontSize}px` } as CSSProperties}
              >
                <div className="lib-sb-head">
                  <div className="lib-sb-head-top">
                    <strong>
                      字幕跳句（
                      {currentIndex >= 0
                        ? `${currentIndex + 1}/${activeMedia.record.cues.length}`
                        : `${activeMedia.record.cues.length} 句`}
                      ）
                    </strong>
                    <div className="lib-sb-tools">
                      <div className="lib-font-wrap" ref={fontMenuRef}>
                        <button
                          className={`lib-dock-btn${fontMenuOpen ? ' is-active' : ''}`}
                          onClick={() => setFontMenuOpen((open) => !open)}
                          title="快捷调整视频内字幕与右侧字幕的字号"
                          aria-expanded={fontMenuOpen}
                        >
                          Aa
                        </button>
                        {fontMenuOpen ? (
                          <div className="lib-font-pop" role="dialog" aria-label="字幕字号设置">
                            <div className="lib-font-row">
                              <span className="lib-font-name">视频内字幕</span>
                              <button
                                className="lib-font-step"
                                disabled={settings.overlayFontSize <= 14}
                                onClick={() => adjustFontSize('overlay', -1)}
                                aria-label="减小视频内字幕"
                              >
                                −
                              </button>
                              <span className="lib-font-value">{settings.overlayFontSize}px</span>
                              <button
                                className="lib-font-step"
                                disabled={settings.overlayFontSize >= 36}
                                onClick={() => adjustFontSize('overlay', 1)}
                                aria-label="增大视频内字幕"
                              >
                                +
                              </button>
                            </div>
                            <div className="lib-font-row">
                              <span className="lib-font-name">右侧字幕</span>
                              <button
                                className="lib-font-step"
                                disabled={settings.sidebarFontSize <= 12}
                                onClick={() => adjustFontSize('sidebar', -1)}
                                aria-label="减小右侧字幕"
                              >
                                −
                              </button>
                              <span className="lib-font-value">{settings.sidebarFontSize}px</span>
                              <button
                                className="lib-font-step"
                                disabled={settings.sidebarFontSize >= 24}
                                onClick={() => adjustFontSize('sidebar', 1)}
                                aria-label="增大右侧字幕"
                              >
                                +
                              </button>
                            </div>
                            <div className="lib-font-hint">与网页内字幕面板共用字号设置</div>
                          </div>
                        ) : null}
                      </div>
                      <button
                        className={`lib-dock-btn${showTranslation ? ' is-active' : ''}`}
                        onClick={() => setShowTranslation((v) => !v)}
                      >
                        译文
                      </button>
                    </div>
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
                <p className="pg-note" style={{ marginTop: 0 }}>
                  选择视频和字幕后会复制进浏览器离线库，之后可逐句跳转、悬停查词，断网也能播放。
                  也可以直接把视频 / 字幕文件拖到本页任意位置。
                </p>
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
                  {importing && importProgress ? (
                    <span className="pg-note" style={{ marginTop: 0 }}>
                      {importProgress}
                    </span>
                  ) : null}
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
                        {item.videoHeight ? `${item.videoHeight}p · ` : ''}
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
                          disabled={Boolean(exportProgress)}
                          onClick={() => void handleExportVideo(item.id)}
                          title={
                            exportFolderHandle
                              ? `导出到「${exportFolderHandle.name}」`
                              : '导出视频文件到浏览器默认下载目录'
                          }
                        >
                          {exportProgress?.id === item.id ? '导出中…' : '导出'}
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
