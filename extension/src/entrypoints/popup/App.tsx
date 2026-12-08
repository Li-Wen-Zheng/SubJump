import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { formatTime, siteLabel } from '@/shared/format';
import type { ContentCommand, ContentCommandMessage, ContentStatus } from '@/shared/protocol';
import {
  formatBytes,
  listOfflineVideos,
  type OfflineVideoRecord,
} from '@/storage/offline-videos';
import { loadSettings, patchSettings } from '@/storage/settings';
import { GlassSwitch } from '@/ui/controls';
import { handleGlassPointerMove } from '@/ui/glass';
import { CheckIcon, DownloadIcon, SlidersIcon, VideoDownloadIcon } from '@/ui/icons';
import { PAGE_STYLES } from '@/ui/page-styles';
import { useDocumentThemeSync } from '@/ui/theme';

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
        setMessage('已触发下载双语字幕（.srt）。');
      } else if (command === 'download-video') {
        setMessage(
          response?.videoDownloading
            ? '已开始下载视频到离线库，可在字幕栏查看进度。'
            : '已切换视频下载任务。',
        );
      }
    } catch {
      setMessage('当前标签页没有 SubJump，请在视频页使用。');
    }
  };

  const toggleAdSkipGlobal = async (next: boolean): Promise<void> => {
    if (ready) {
      await send('toggle-autoskip-ads');
      return;
    }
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
        <div className="pp-head">
          <div className="pp-brand">
            <div className="pg-logo">SJ</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.25 }}>SubJump</div>
              <div style={{ fontSize: 11, color: 'var(--pg-dim)' }}>字幕跳句 · 词级同步 · 离线库</div>
            </div>
          </div>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={openOptions}
            title="打开完整设置"
            aria-label="打开完整设置"
          >
            <SlidersIcon size={14} />
          </button>
        </div>

        <div className={`pp-status-box${ready ? ' ok' : ''}`}>
          {ready && status?.title ? (
            <div className="pp-video-title" title={status.title}>
              {status.title}
            </div>
          ) : null}
          <div className="pp-status-meta">
            <span className="pp-dot" aria-hidden="true" />
            <span>
              {loading
                ? '正在检查当前页面…'
                : ready && status?.site
                  ? `${siteLabel(status.site)} · ${status.cueCount} 句字幕就绪`
                  : supported
                    ? '等待视频播放器加载字幕…'
                    : '非在线视频页 · 可直接浏览离线库'}
            </span>
          </div>
        </div>

        <div className="pp-toggles">
          <button
            type="button"
            className={`pp-tile${ready && status?.overlayVisible ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('toggle-overlay')}
          >
            <span>视频字幕层</span>
            <span className="pp-tile-state">{ready ? (status?.overlayVisible ? '开' : '关') : '—'}</span>
          </button>
          <button
            type="button"
            className={`pp-tile${ready && status?.sidebarVisible ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('toggle-sidebar')}
          >
            <span>右侧字幕栏</span>
            <span className="pp-tile-state">{ready ? (status?.sidebarVisible ? '开' : '关') : '—'}</span>
          </button>
          <button
            type="button"
            className={`pp-tile${ready && status?.autoPauseEnabled ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('toggle-autopause')}
          >
            <span>句末暂停</span>
            <span className="pp-tile-state">{ready ? (status?.autoPauseEnabled ? '开' : '关') : '—'}</span>
          </button>
          <button
            type="button"
            className={`pp-tile${ready && status?.translationEnabled ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('toggle-translation')}
          >
            <span>双语译文</span>
            <span className="pp-tile-state">{ready ? (status?.translationEnabled ? '开' : '关') : '—'}</span>
          </button>
        </div>

        <div className="pp-switch-bar">
          <GlassSwitch
            variant="page"
            label="自动跳过视频广告"
            checked={autoSkipAds}
            onChange={(checked) => void toggleAdSkipGlobal(checked)}
          />
        </div>

        <div className="pp-actions-row">
          <button
            type="button"
            className="pg-btn"
            disabled={!ready}
            onClick={() => void send('download-subtitles')}
          >
            <DownloadIcon size={13} />
            下载字幕
          </button>
          <button
            type="button"
            className={`pg-btn${ready && (status?.videoDownloading || status?.offlineSaved) ? ' active' : ''}`}
            disabled={!ready}
            onClick={() => void send('download-video')}
          >
            {status?.videoDownloading ? (
              <>
                <VideoDownloadIcon size={13} />
                下载 {Math.round((status.videoDownloadProgress ?? 0) * 100)}%
              </>
            ) : status?.offlineSaved ? (
              <>
                <CheckIcon size={13} />
                已存离线库
              </>
            ) : (
              <>
                <VideoDownloadIcon size={13} />
                下载视频
              </>
            )}
          </button>
        </div>

        <div className="pp-offline">
          <div className="pp-offline-head">
            <span>离线视频库（{offlineVideos.length}）</span>
            <button type="button" className="pp-link" onClick={() => openLibrary()}>
              全部视频 →
            </button>
          </div>
          {offlineVideos.length === 0 ? (
            <div className="pg-note" style={{ marginTop: 0 }}>
              暂无离线视频；在 YouTube / B 站点击「下载视频」即可断网跳句学习。
            </div>
          ) : (
            <div className="pp-offline-list">
              {offlineVideos.slice(0, 5).map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className="pp-offline-item"
                  onClick={() => openLibrary(item.id)}
                  title="点击进入离线播放器并跳句"
                >
                  <div className="pp-offline-title">{item.title}</div>
                  <div className="pp-offline-meta">
                    {siteLabel(item.site)} · {formatTime(item.duration)} · {item.cues.length} 句 ·{' '}
                    {formatBytes(item.totalBytes)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {message ? <div className="pg-note" style={{ marginTop: 0 }}>{message}</div> : null}

        <div className="pp-footer">
          <span>v{browser.runtime.getManifest().version}</span>
          <button type="button" className="pp-link" onClick={openOptions}>
            设置（翻译 / 快捷键 / 存储）
          </button>
        </div>
      </div>
    </div>
  );
}
