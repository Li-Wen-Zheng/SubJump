import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { PAGE_STYLES } from '@/ui/page-styles';
import { handleGlassPointerMove } from '@/ui/glass';
import { useDocumentThemeSync } from '@/ui/theme';
import type { ContentCommand, ContentCommandMessage, ContentStatus } from '@/shared/protocol';
import {
  formatBytes,
  listOfflineVideos,
  type OfflineVideoRecord,
} from '@/storage/offline-videos';
import { loadSettings, patchSettings } from '@/storage/settings';

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function PopupApp() {
  useDocumentThemeSync();
  const [tabId, setTabId] = useState<number | null>(null);
  const [status, setStatus] = useState<ContentStatus | null>(null);
  const [autoSkipAds, setAutoSkipAds] = useState(true);
  const [offlineVideos, setOfflineVideos] = useState<OfflineVideoRecord[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchStatus = async (id: number): Promise<void> => {
    try {
      const response = (await browser.tabs.sendMessage(id, {
        type: 'subjump:command',
        command: 'get-status',
      } satisfies ContentCommandMessage)) as ContentStatus | undefined;
      setStatus(response ?? null);
      if (response) setAutoSkipAds(response.autoSkipAds);
    } catch {
      setStatus(null);
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        const [tabs, settings, videos] = await Promise.all([
          browser.tabs.query({ active: true, currentWindow: true }),
          loadSettings(),
          listOfflineVideos().catch(() => [] as OfflineVideoRecord[]),
        ]);
        setAutoSkipAds(settings.autoSkipAds);
        setOfflineVideos(videos);
        const tab = tabs[0];
        if (!tab?.id) {
          setLoading(false);
          return;
        }
        setTabId(tab.id);
        await fetchStatus(tab.id);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const send = async (command: ContentCommand): Promise<void> => {
    if (tabId === null) return;
    try {
      const response = (await browser.tabs.sendMessage(tabId, {
        type: 'subjump:command',
        command,
      } satisfies ContentCommandMessage)) as ContentStatus | undefined;
      if (response) {
        setStatus(response);
        setAutoSkipAds(response.autoSkipAds);
      }
      if (command === 'toggle-overlay') {
        setMessage(response?.overlayVisible ? '视频内字幕层已开启。' : '视频内字幕层已隐藏。');
      } else if (command === 'toggle-sidebar') {
        setMessage(response?.sidebarVisible ? '右侧字幕栏已开启。' : '右侧字幕栏已隐藏。');
      } else if (command === 'toggle-autopause') {
        setMessage(response?.autoPauseEnabled ? '句末自动暂停已开启。' : '句末自动暂停已关闭。');
      } else if (command === 'toggle-autoskip-ads') {
        setMessage(response?.autoSkipAds ? '自动跳过广告已开启。' : '自动跳过广告已关闭。');
      } else if (command === 'toggle-translation') {
        setMessage(response?.translationEnabled ? '双语译文已开启。' : '双语译文已关闭。');
      } else if (command === 'download-subtitles') {
        setMessage('已触发下载字幕文件（.srt）。');
      } else if (command === 'download-video') {
        setMessage(
          response?.videoDownloading
            ? '已开始下载视频到本地离线库，可在页面字幕栏查看进度。'
            : '已切换视频下载任务。',
        );
      }
    } catch {
      setMessage('当前标签页没有 SubJump，请在视频页使用。');
    }
  };

  const toggleAdSkipGlobal = async (): Promise<void> => {
    if (ready) {
      await send('toggle-autoskip-ads');
      return;
    }
    const next = !autoSkipAds;
    await patchSettings({ autoSkipAds: next });
    setAutoSkipAds(next);
    setMessage(next ? '已全局开启自动跳过广告。' : '已全局关闭自动跳过广告。');
  };

  const openOptions = (): void => {
    void browser.runtime.openOptionsPage();
  };

  const openLibrary = (videoId?: string): void => {
    const base = browser.runtime.getURL('/library.html');
    const url = videoId ? `${base}?id=${encodeURIComponent(videoId)}` : base;
    void browser.tabs.create({ url });
  };

  const ready = Boolean(status?.ready);
  const supported = status?.site === 'youtube' || status?.site === 'bilibili';

  return (
    <div
      className="pg pp"
      onPointerMove={(event) => handleGlassPointerMove(event, '.pg-btn')}
    >
      <style>{PAGE_STYLES}</style>
      <div className="pp-card">
        <div className="pp-brand">
          <div className="pg-logo">SJ</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>SubJump</div>
            <div style={{ fontSize: 11, color: 'var(--pg-dim)' }}>字幕跳句 · 词级同步 · 离线视频库</div>
          </div>
        </div>

        {ready && status?.title ? (
          <div className="pp-video-title" title={status.title}>
            {status.title}
          </div>
        ) : null}

        <div className={`pp-status${ready ? ' ok' : ''}`}>
          {loading
            ? '正在检查当前页面…'
            : ready
              ? `${status?.site === 'youtube' ? 'YouTube' : 'B 站'} · ${status?.cueCount ?? 0} 句`
              : supported
                ? '当前页面尚未载入字幕（请打开视频等播放器就绪）'
                : '当前非在线视频页；无网络时可直接浏览下方离线视频库。'}
        </div>

        <div className="pp-grid">
          <button
            className={`pg-btn${ready && status?.overlayVisible ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('toggle-overlay')}
          >
            字幕层 {ready ? (status?.overlayVisible ? '开' : '关') : ''}
          </button>
          <button
            className={`pg-btn${ready && status?.sidebarVisible ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('toggle-sidebar')}
          >
            字幕栏 {ready ? (status?.sidebarVisible ? '开' : '关') : ''}
          </button>
          <button
            className={`pg-btn${ready && status?.autoPauseEnabled ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('toggle-autopause')}
          >
            自动暂停 {ready ? (status?.autoPauseEnabled ? '开' : '关') : ''}
          </button>
          <button
            className={`pg-btn${ready && status?.translationEnabled ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('toggle-translation')}
          >
            双语译文 {ready ? (status?.translationEnabled ? '开' : '关') : ''}
          </button>
          <button
            className="pg-btn"
            disabled={!ready}
            onClick={() => void send('download-subtitles')}
          >
            下载字幕
          </button>
          <button
            className={`pg-btn${ready && (status?.videoDownloading || status?.offlineSaved) ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('download-video')}
          >
            {status?.videoDownloading
              ? `下载 ${Math.round((status.videoDownloadProgress ?? 0) * 100)}%`
              : status?.offlineSaved
                ? '已存本地'
                : '下载视频'}
          </button>
          <button
            className={`pg-btn${autoSkipAds ? ' active' : ''}`}
            onClick={() => void toggleAdSkipGlobal()}
          >
            自动跳广告 {autoSkipAds ? '开' : '关'}
          </button>
        </div>

        <div className="pp-offline">
          <div className="pp-offline-head">
            <span>本地离线视频（{offlineVideos.length}）</span>
            <button className="pp-link" onClick={() => openLibrary()}>
              打开离线库 →
            </button>
          </div>
          {offlineVideos.length === 0 ? (
            <div className="pg-note" style={{ marginTop: 0 }}>
              暂无离线视频；在 YouTube / B 站点击「下载视频」即可离线浏览跳句。
            </div>
          ) : (
            <div className="pp-offline-list">
              {offlineVideos.slice(0, 6).map((item) => (
                <button
                  key={item.id}
                  className="pp-offline-item"
                  onClick={() => openLibrary(item.id)}
                  title="点击进入离线播放器并跳句"
                >
                  <div className="pp-offline-title">{item.title}</div>
                  <div className="pp-offline-meta">
                    {item.site === 'youtube' ? 'YouTube' : item.site === 'bilibili' ? 'B 站' : '本地'}
                    {' · '}
                    {formatDuration(item.duration)}
                    {' · '}
                    {item.cues.length} 句
                    {' · '}
                    {formatBytes(item.totalBytes)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {message ? <div className="pg-note">{message}</div> : null}

        <div className="pp-footer">
          <span>v{browser.runtime.getManifest().version}</span>
          <button className="pp-link" onClick={openOptions}>
            设置（翻译 / 快捷键 / 存储）
          </button>
        </div>
      </div>
    </div>
  );
}
