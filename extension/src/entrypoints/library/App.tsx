import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import {
  cuesToSrt,
  cuesToVtt,
  parseSubtitleFile,
  sanitizeDownloadFilename,
  type Cue,
} from '@subjump/core';
import { browser } from 'wxt/browser';
import { exportOfflineVideoToFolder } from '@/media/folder-export';
import { downloadBlob, downloadText } from '@/shared/download';
import { formatTime, siteLabel } from '@/shared/format';
import {
  pickExportFolder,
  requestDirectoryPermission,
  supportsDirectoryPicker,
} from '@/shared/fs-access';
import {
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
  type OfflineVideoRecord,
} from '@/storage/offline-videos';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  watchSettings,
  type Settings,
} from '@/storage/settings';
import { DictHoverCard, useHoverDict } from '@/ui/DictHoverCard';
import { handleGlassPointerMove } from '@/ui/glass';
import { CloseIcon, DownloadIcon, PlayIcon, UploadIcon } from '@/ui/icons';
import { useDocumentThemeSync } from '@/ui/theme';
import { LibraryPlayer, type ActiveOfflineMedia } from './LibraryPlayer';
import { LIBRARY_STYLES } from './styles';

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
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  // 本地导入表单
  const [importOpen, setImportOpen] = useState(false);
  const [importVideoFile, setImportVideoFile] = useState<File | null>(null);
  const [importSubFile, setImportSubFile] = useState<File | null>(null);
  const [importTitle, setImportTitle] = useState('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');
  const [exportFolderHandle, setExportFolderHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [exportProgress, setExportProgress] = useState<{
    id: string;
    percent: number;
    text: string;
  } | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // 当前播放媒体
  const [activeMedia, setActiveMedia] = useState<ActiveOfflineMedia | null>(null);
  const [resumeProgress, setResumeProgress] = useState<{ position: number; duration: number } | null>(
    null,
  );
  const [loadingMedia, setLoadingMedia] = useState(false);

  const hoverControlsRef = useRef<{ pause: () => boolean; resume: () => void }>({
    pause: () => false,
    resume: () => {},
  });

  const registerHoverControls = useCallback(
    (controls: { pause: () => boolean; resume: () => void }) => {
      hoverControlsRef.current = controls;
    },
    [],
  );

  const hoverDict = useHoverDict({
    enabled: Boolean(activeMedia) && settings.hoverDictEnabled,
    autoPlay: settings.hoverDictAutoPlay,
    onPauseForHover: useCallback(() => hoverControlsRef.current.pause(), []),
    onResumeFromHover: useCallback(() => hoverControlsRef.current.resume(), []),
  });

  const refreshList = useCallback(async () => {
    setLoadingList(true);
    try {
      setRecords(await listOfflineVideos());
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void refreshList();
    void getExportFolderHandle()
      .then((handle) => setExportFolderHandle(handle))
      .catch(() => setExportFolderHandle(null));
    void loadSettings().then((loaded) => {
      setSettings(loaded);
      setSettingsLoaded(true);
    });
    const unwatch = watchSettings((next) => setSettings(next));
    const onPop = (): void => setSelectedId(readQueryId());
    window.addEventListener('popstate', onPop);
    return () => {
      unwatch();
      window.removeEventListener('popstate', onPop);
    };
  }, [refreshList]);

  const navigateTo = useCallback((id: string | null): void => {
    const url = new URL(location.href);
    if (id) url.searchParams.set('id', id);
    else url.searchParams.delete('id');
    window.history.pushState({}, '', url.toString());
    setSelectedId(id);
  }, []);

  useEffect(() => {
    let revoked = false;
    let vUrl = '';
    let aUrl = '';

    if (!selectedId) {
      setActiveMedia(null);
      setResumeProgress(null);
      return;
    }

    setLoadingMedia(true);
    setResumeProgress(null);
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
        setResumeProgress(progress);
        setActiveMedia({
          record: loaded.record,
          videoUrl: vUrl,
          ...(aUrl ? { audioUrl: aUrl } : {}),
        });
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

  const handleDownloadSubtitles = useCallback(
    (record: OfflineVideoRecord, format: 'srt' | 'vtt' = 'srt'): void => {
      if (record.cues.length === 0) {
        setStatusMessage('该离线视频没有字幕数据。');
        return;
      }
      const content = format === 'vtt' ? cuesToVtt(record.cues) : cuesToSrt(record.cues);
      const filename = `${sanitizeDownloadFilename(record.title || record.videoId)}.${format}`;
      downloadText(filename, content, 'text/plain;charset=utf-8');
      setStatusMessage(`已下载字幕：${filename}`);
    },
    [],
  );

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
          '已取消选择。提示：Chrome 不允许直接选择「下载」「桌面」「文档」根目录，请先新建子文件夹。',
        );
        return;
      }
      setStatusMessage(`选择导出文件夹失败：${(error as Error).message}`);
    }
  };

  const handleExportVideo = useCallback(
    async (id: string): Promise<void> => {
      if (exportProgress) return;

      if (exportFolderHandle) {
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
          setStatusMessage('导出文件夹未授权，已改用浏览器默认下载目录；可在设置页重新授权。');
        }
      }

      const loaded = await loadOfflineVideoMedia(id);
      if (!loaded) return;
      const base = sanitizeDownloadFilename(loaded.record.title || loaded.record.videoId);
      const vExt = loaded.record.videoMime.includes('webm') ? 'webm' : 'mp4';
      downloadBlob(`${base}.${vExt}`, loaded.videoBlob);
      if (loaded.audioBlob) {
        const aExt = loaded.record.audioMime?.includes('webm') ? 'webm' : 'm4a';
        downloadBlob(`${base}.audio.${aExt}`, loaded.audioBlob);
        setStatusMessage('已导出视频与音频轨道文件。');
      } else {
        setStatusMessage(`已导出视频文件：${base}.${vExt}`);
      }
    },
    [exportFolderHandle, exportProgress, records],
  );

  const handleDelete = useCallback(
    async (record: OfflineVideoRecord): Promise<void> => {
      if (!window.confirm(`确认从本地离线库删除「${record.title}」？`)) return;
      if (selectedId === record.id) navigateTo(null);
      await deleteOfflineVideo(record.id);
      await refreshList();
      setStatusMessage('已删除离线视频。');
    },
    [navigateTo, refreshList, selectedId],
  );

  const handleReplaceSubtitles = useCallback(
    async (file: File): Promise<void> => {
      if (!activeMedia) return;
      try {
        const cues = parseSubtitleFile(await file.text());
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
    },
    [activeMedia, refreshList],
  );

  const handleImportLocal = async (): Promise<void> => {
    if (!importVideoFile) return;
    setImporting(true);
    setImportProgress('正在读取视频信息…');
    try {
      let cues: Cue[] = [];
      if (importSubFile) {
        cues = parseSubtitleFile(await importSubFile.text());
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

  const handlePatchSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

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
                纯本地 IndexedDB 存储 · 已存 {records.length} 个视频（{formatBytes(totalStorageBytes)}）
              </div>
            </div>
          </div>
          <div className="pg-row">
            {selectedId ? (
              <button type="button" className="pg-btn" onClick={() => navigateTo(null)}>
                ← 返回视频列表
              </button>
            ) : null}
            <button
              type="button"
              className="pg-btn"
              onClick={() => {
                if (selectedId) navigateTo(null);
                setImportOpen((v) => !v);
              }}
            >
              + 导入本地视频
            </button>
            <button
              type="button"
              className="pg-btn"
              disabled={!supportsDirectoryPicker()}
              onClick={() => void handlePickExportFolder()}
              title="设置后，导出视频将直接写入该文件夹"
            >
              {exportFolderHandle ? `导出到：${exportFolderHandle.name}` : '设置导出文件夹'}
            </button>
            <button
              type="button"
              className="pg-btn"
              onClick={() => void browser.runtime.openOptionsPage()}
            >
              插件设置
            </button>
          </div>
        </header>

        {statusMessage ? (
          <div className="pg-card lib-banner">
            <span>{statusMessage}</span>
            <button
              type="button"
              className="lib-banner-close"
              onClick={() => setStatusMessage('')}
              aria-label="关闭提示"
            >
              <CloseIcon size={13} />
            </button>
          </div>
        ) : null}

        {exportProgress ? (
          <div className="pg-card lib-banner">
            <span>{exportProgress.text}</span>
          </div>
        ) : null}

        {selectedId ? (
          loadingMedia || !settingsLoaded ? (
            <div className="pg-card">正在从本地存储加载视频与字幕…</div>
          ) : !activeMedia ? (
            <div className="pg-card">
              <p style={{ marginTop: 0 }}>未找到指定的离线视频。</p>
              <button type="button" className="pg-btn primary" onClick={() => navigateTo(null)}>
                返回视频列表
              </button>
            </div>
          ) : (
            <LibraryPlayer
              activeMedia={activeMedia}
              resumeProgress={resumeProgress}
              settings={settings}
              onPatchSettings={handlePatchSettings}
              exportFolderName={exportFolderHandle?.name ?? null}
              exportBusy={Boolean(exportProgress)}
              onDownloadSubtitles={handleDownloadSubtitles}
              onExportVideo={(id) => void handleExportVideo(id)}
              onReplaceSubtitles={(file) => void handleReplaceSubtitles(file)}
              onDelete={(rec) => void handleDelete(rec)}
              onStatusMessage={setStatusMessage}
              onRegisterHoverControls={registerHoverControls}
              onWordEnter={hoverDict.handleWordEnter}
              onWordLeave={hoverDict.handleWordLeave}
            />
          )
        ) : (
          <>
            {importOpen ? (
              <section className="lib-import-panel">
                <h2 style={{ margin: '0 0 8px', fontSize: 15 }}>导入本地视频到离线库</h2>
                <p className="pg-note" style={{ marginTop: 0 }}>
                  选择视频和字幕后会复制进浏览器离线库，之后可逐句跳转、悬停查词；也可以直接拖入本页任意位置。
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
                    type="button"
                    className="pg-btn primary"
                    disabled={!importVideoFile || importing}
                    onClick={() => void handleImportLocal()}
                  >
                    <UploadIcon size={13} />
                    {importing ? '保存中…' : '保存到本地离线库'}
                  </button>
                  <button type="button" className="pg-btn" onClick={() => setImportOpen(false)}>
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
                <p style={{ margin: 0 }}>
                  {records.length === 0
                    ? '离线视频库为空。在 YouTube 视频页点击「下载视频」即可将视频与字幕保存到本地，断网也能浏览与跳句。'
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
                        <button
                          type="button"
                          className="pg-btn primary"
                          onClick={() => navigateTo(item.id)}
                        >
                          <PlayIcon size={12} /> 播放与跳句
                        </button>
                        <button
                          type="button"
                          className="pg-btn"
                          disabled={item.cues.length === 0}
                          onClick={() => handleDownloadSubtitles(item, 'srt')}
                          title="下载 SRT 字幕"
                        >
                          <DownloadIcon size={12} /> 字幕
                        </button>
                        <button
                          type="button"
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
                          type="button"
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
          onSwitchFallback={hoverDict.switchToFallback}
          onClose={hoverDict.close}
        />
      ) : null}
    </div>
  );
}
