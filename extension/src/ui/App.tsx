import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import { DOWNLOAD_QUALITY_OPTIONS, type Cue, type DownloadQuality } from '@subjump/core';
import type { WordHighlightStyle } from '@/storage/settings';
import { compactShortcut, formatTime, nextPlaybackRate } from '@/shared/format';
import type { SubjumpActions } from './actions';
import { CueText, renderSearchHighlighted } from './controls';
import { DictHoverCard, useHoverDict } from './DictHoverCard';
import { handleGlassPointerMove, triggerButtonPulse } from './glass';
import {
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  KeyboardIcon,
  LanguagesIcon,
  LibraryIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  RepeatIcon,
  ReplayIcon,
  SearchIcon,
  SlidersIcon,
  VideoDownloadIcon,
} from './icons';
import { Overlay } from './Overlay';
import { SettingsPopover } from './SettingsPopover';
import type { Store, SubjumpUiState } from './state';
import { useResolvedTheme } from './theme';

interface CueRowProps {
  cue: Cue;
  virtualIndex: number;
  originalIndex: number;
  isCurrent: boolean;
  isPast: boolean;
  isLoop: boolean;
  activeWordIndex: number;
  passedWordCount: number;
  wordHighlight: WordHighlightStyle;
  translationEnabled: boolean;
  hoverDictEnabled: boolean;
  searchQuery: string;
  measureElement: (node: HTMLElement | null) => void;
  onJump: (index: number) => void;
  onToggleLoop: (index: number) => void;
  onRetryTranslation: (index: number) => void;
  onWordEnter: (word: string, rect: DOMRect) => void;
  onWordLeave: () => void;
}

/** 单条字幕行：使用 memo 隔离词级高亮更新，避免当前句跳词时重渲染整个可视列表。 */
const CueRow = memo(function CueRow({
  cue,
  virtualIndex,
  originalIndex,
  isCurrent,
  isPast,
  isLoop,
  activeWordIndex,
  passedWordCount,
  wordHighlight,
  translationEnabled,
  hoverDictEnabled,
  searchQuery,
  measureElement,
  onJump,
  onToggleLoop,
  onRetryTranslation,
  onWordEnter,
  onWordLeave,
}: CueRowProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = (event: React.MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation();
    const content =
      translationEnabled && cue.translation ? `${cue.text}\n${cue.translation}` : cue.text;
    void navigator.clipboard?.writeText(content).catch(() => {});
    setCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 1200);
  };

  const stateClass = isCurrent ? 'is-current' : isPast ? 'is-past' : 'is-upcoming';

  return (
    <div
      ref={measureElement}
      data-index={virtualIndex}
      data-hl={wordHighlight}
      className={`sj-row ${stateClass}${isLoop ? ' is-loop' : ''}`}
      onClick={() => onJump(originalIndex)}
      onDoubleClick={() => onToggleLoop(originalIndex)}
      role="option"
      aria-selected={isCurrent}
    >
      <div className="sj-row-meta">
        <span className="sj-row-time">{formatTime(cue.start, '--:--')}</span>
        <div className="sj-row-actions">
          <button
            type="button"
            className={`sj-row-action${copied ? ' is-copied' : ''}`}
            onClick={handleCopy}
            title={copied ? '已复制' : '复制本句'}
            aria-label="复制本句"
          >
            {copied ? <CheckIcon size={11} /> : <CopyIcon size={11} />}
          </button>
          <button
            type="button"
            className={`sj-row-action${isLoop ? ' is-active' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              triggerButtonPulse(event.currentTarget, 'sj-anim-cw');
              onToggleLoop(originalIndex);
            }}
            title="单句循环此句"
            aria-label="单句循环此句"
          >
            <RepeatIcon size={12} />
          </button>
        </div>
      </div>
      <div className="sj-row-text">
        <CueText
          cue={cue}
          isCurrent={isCurrent}
          activeWordIndex={activeWordIndex}
          passedWordCount={passedWordCount}
          searchQuery={searchQuery}
          hoverEnabled={hoverDictEnabled}
          onWordEnter={onWordEnter}
          onWordLeave={onWordLeave}
        />
      </div>
      {translationEnabled ? (
        <div
          className={`sj-row-translation${
            cue.translating === 'loading' ? ' is-loading' : ''
          }${cue.translating === 'error' ? ' is-error' : ''}`}
          onClick={(event) => {
            if (cue.translating !== 'error') return;
            event.stopPropagation();
            onRetryTranslation(originalIndex);
          }}
          title={cue.translating === 'error' ? '点击重试翻译' : undefined}
        >
          {cue.translation
            ? searchQuery.trim()
              ? renderSearchHighlighted(cue.translation, searchQuery)
              : cue.translation
            : cue.translating === 'loading'
              ? '翻译中…'
              : cue.translating === 'error'
                ? '翻译失败，点击重试'
                : ''}
        </div>
      ) : null}
    </div>
  );
});

function Sidebar({
  state,
  actions,
  onWordEnter,
  onWordLeave,
}: {
  state: SubjumpUiState;
  actions: SubjumpActions;
  onWordEnter: (word: string, rect: DOMRect) => void;
  onWordLeave: () => void;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const settingsBtnRef = useRef<HTMLButtonElement | null>(null);
  const [width, setWidth] = useState(state.sidebarWidth);
  const widthRef = useRef(state.sidebarWidth);
  const [follow, setFollow] = useState(true);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [shortcutsExpanded, setShortcutsExpanded] = useState(false);
  const dragRef = useRef<{ startX: number; startWidth: number; host: HTMLElement } | null>(null);

  useEffect(() => {
    widthRef.current = state.sidebarWidth;
    setWidth(state.sidebarWidth);
  }, [state.sidebarWidth]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const [cuesEpoch, setCuesEpoch] = useState(0);
  const [prevCuesRef, setPrevCuesRef] = useState(state.cues);
  if (prevCuesRef !== state.cues) {
    setPrevCuesRef(state.cues);
    setCuesEpoch((epoch) => epoch + 1);
  }

  const visibleRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return state.cues.map((cue, index) => ({ cue, index }));
    const matched: Array<{ cue: Cue; index: number }> = [];
    for (let i = 0; i < state.cues.length; i += 1) {
      const cue = state.cues[i]!;
      if (
        cue.text.toLowerCase().includes(query) ||
        Boolean(cue.translation && cue.translation.toLowerCase().includes(query))
      ) {
        matched.push({ cue, index: i });
      }
    }
    return matched;
  }, [state.cues, searchQuery]);

  const virtualizer = useVirtualizer({
    count: visibleRows.length,
    getScrollElement: () => listRef.current,
    getItemKey: (index) => `${cuesEpoch}:${visibleRows[index]?.cue.id ?? index}`,
    estimateSize: () => Math.max(64, state.sidebarFontSize * 4.3),
    overscan: 10,
    useFlushSync: false,
  });

  const translatedCount = useMemo(
    () =>
      state.cues.reduce(
        (count, cue) => (cue.translation || cue.translating === 'error' ? count + 1 : count),
        0,
      ),
    [state.cues],
  );

  const virtualItems = virtualizer.getVirtualItems();
  const firstVirtualItem = virtualItems[0];
  const lastVirtualItem = virtualItems[virtualItems.length - 1];
  const paddingTop = firstVirtualItem ? firstVirtualItem.start : 0;
  const paddingBottom = lastVirtualItem
    ? Math.max(0, virtualizer.getTotalSize() - lastVirtualItem.end)
    : 0;

  const [indicatorBox, setIndicatorBox] = useState<{ top: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const listEl = listRef.current;
    if (!listEl) {
      setIndicatorBox(null);
      return;
    }
    const rows = listEl.querySelectorAll<HTMLElement>('.sj-row');
    for (const row of rows) {
      const indexAttr = row.dataset.index;
      if (indexAttr === undefined) continue;
      const idx = Number(indexAttr);
      const height = row.offsetHeight;
      if (Number.isFinite(idx) && height > 0) {
        const cached = virtualizer.measurementsCache[idx]?.size;
        if (cached !== undefined && Math.abs(cached - height) >= 1) {
          virtualizer.resizeItem(idx, height);
        }
      }
    }

    const activeRow = listEl.querySelector<HTMLElement>('.sj-row.is-current');
    if (!activeRow) {
      setIndicatorBox((prev) => (prev === null ? prev : null));
      return;
    }
    const syncIndicator = (): void => {
      const nextTop = activeRow.offsetTop;
      const nextHeight = activeRow.offsetHeight;
      setIndicatorBox((prev) =>
        prev && prev.top === nextTop && prev.height === nextHeight
          ? prev
          : { top: nextTop, height: nextHeight },
      );
    };
    syncIndicator();

    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(syncIndicator);
    ro.observe(activeRow);
    return () => ro.disconnect();
  }, [
    state.currentIndex,
    state.cues,
    paddingTop,
    visibleRows,
    translatedCount,
    state.translationEnabled,
    state.sidebarFontSize,
    width,
    virtualizer,
  ]);

  const activeVisibleIndex = useMemo(() => {
    if (state.currentIndex < 0) return -1;
    if (!searchQuery.trim()) {
      return state.currentIndex < visibleRows.length ? state.currentIndex : -1;
    }
    return visibleRows.findIndex((row) => row.index === state.currentIndex);
  }, [state.currentIndex, searchQuery, visibleRows]);

  const [indicatorEpoch, setIndicatorEpoch] = useState(0);
  const [prevIndicatorTarget, setPrevIndicatorTarget] = useState<{
    cues: readonly Cue[];
    index: number;
  }>({ cues: state.cues, index: -1 });

  if (
    prevIndicatorTarget.cues !== state.cues ||
    prevIndicatorTarget.index !== activeVisibleIndex
  ) {
    const shouldReset =
      prevIndicatorTarget.cues !== state.cues ||
      prevIndicatorTarget.index < 0 ||
      activeVisibleIndex < 0 ||
      Math.abs(activeVisibleIndex - prevIndicatorTarget.index) > 15;
    setPrevIndicatorTarget({ cues: state.cues, index: activeVisibleIndex });
    if (shouldReset) {
      setIndicatorEpoch((epoch) => epoch + 1);
    }
  }

  const prevScrollRef = useRef<{ cues: readonly Cue[]; index: number }>({
    cues: state.cues,
    index: -1,
  });

  useEffect(() => {
    const prev = prevScrollRef.current;
    const sameCues = prev.cues === state.cues;
    const prevIndex = prev.index;
    prevScrollRef.current = { cues: state.cues, index: state.currentIndex };

    if (!follow || searchQuery.trim()) return;
    if (state.currentIndex < 0 || state.currentIndex >= visibleRows.length) return;

    const listEl = listRef.current;
    const offsetInfo = virtualizer.getOffsetForIndex(state.currentIndex, 'center');
    const distance =
      listEl && offsetInfo ? Math.abs(offsetInfo[0] - listEl.scrollTop) : Infinity;
    const shouldSmooth = sameCues && prevIndex >= 0 && distance <= 2400;

    virtualizer.scrollToIndex(state.currentIndex, {
      align: 'center',
      behavior: shouldSmooth ? 'smooth' : 'auto',
    });
  }, [state.currentIndex, state.cues, follow, searchQuery, visibleRows.length, virtualizer]);

  const pauseFollow = (): void => {
    if (follow) setFollow(false);
  };

  const handleJump = useCallback(
    (index: number) => {
      setFollow(true);
      actions.jumpTo(index);
    },
    [actions],
  );

  const handleToggleLoop = useCallback(
    (index: number) => {
      actions.toggleLoopAt(index);
    },
    [actions],
  );

  const handleRetryTranslation = useCallback(
    (index: number) => {
      actions.retryTranslation(index);
    },
    [actions],
  );

  const closePopover = useCallback(() => setPopoverOpen(false), []);

  const onResizeStart = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const root = event.currentTarget.getRootNode();
    if (!(root instanceof ShadowRoot) || !(root.host instanceof HTMLElement)) return;
    const host = root.host;
    host.dataset.resizing = '1';
    dragRef.current = { startX: event.clientX, startWidth: width, host };

    const onMove = (moveEvent: PointerEvent): void => {
      const drag = dragRef.current;
      if (!drag) return;
      const next = Math.min(600, Math.max(280, drag.startWidth + (drag.startX - moveEvent.clientX)));
      widthRef.current = next;
      setWidth(next);
      drag.host.style.width = `${next}px`;
    };
    const onUp = (): void => {
      const drag = dragRef.current;
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (drag) {
        delete drag.host.dataset.resizing;
        actions.setSidebarWidth(widthRef.current);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const currentCue = state.cues[state.currentIndex];
  const isLooping = Boolean(
    state.loopCueId && currentCue && state.loopCueId === currentCue.id,
  );
  const progressPercent =
    state.cueCount > 0 && state.currentIndex >= 0
      ? Math.min(100, Math.round(((state.currentIndex + 1) / state.cueCount) * 100))
      : 0;

  return (
    <aside
      className="sj-sidebar"
      onPointerMove={(event) =>
        handleGlassPointerMove(event, '.sj-pop-btn, .sj-media-btn, .sj-dock-btn, .sj-button')
      }
      style={
        {
          '--sj-width': `${width}px`,
          '--sj-sb-size': `${state.sidebarFontSize}px`,
        } as CSSProperties
      }
      aria-label="SubJump 字幕栏"
    >
      <div className="sj-resizer" onPointerDown={onResizeStart} title="拖动调整宽度" />

      <header className="sj-header">
        <div className="sj-head-row">
          <div className="sj-track-box" title={state.title}>
            {state.tracks.length > 0 && state.phase !== 'ad' && state.phase !== 'captions-off' ? (
              <select
                className="sj-select"
                value={state.trackId ?? ''}
                onChange={(event) => actions.setTrack(event.target.value)}
                title="切换字幕轨"
              >
                {state.tracks.map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.label}（{track.language}{track.kind === 'asr' ? ' · 自动' : ''}）
                  </option>
                ))}
              </select>
            ) : (
              <span className="sj-track-placeholder">
                {state.phase === 'ad'
                  ? '广告播放中'
                  : state.phase === 'captions-off'
                    ? '没有打开字幕'
                    : state.phase === 'loading'
                      ? '加载字幕中…'
                      : state.phase === 'error'
                        ? '字幕加载失败'
                        : '本地字幕'}
              </span>
            )}
          </div>

          <span className="sj-pos">
            {state.currentIndex >= 0 ? `${state.currentIndex + 1}/${state.cueCount}` : `${state.cueCount} 句`}
          </span>

          <button
            type="button"
            className={`sj-icon-btn${searchOpen || searchQuery ? ' is-active' : ''}`}
            onClick={() => {
              if (searchOpen) {
                setSearchQuery('');
                setSearchOpen(false);
              } else {
                setPopoverOpen(false);
                setSearchOpen(true);
              }
            }}
            title="搜索字幕"
            aria-label="搜索字幕"
          >
            <SearchIcon />
          </button>

          <button
            ref={settingsBtnRef}
            type="button"
            className={`sj-icon-btn${popoverOpen ? ' is-active' : ''}`}
            onClick={() => {
              setSearchOpen(false);
              setPopoverOpen((v) => !v);
            }}
            title="显示与学习设置"
            aria-label="显示与学习设置"
            aria-expanded={popoverOpen}
          >
            <SlidersIcon />
          </button>

          <button
            type="button"
            className="sj-icon-btn"
            onClick={actions.toggleSidebar}
            title={`收起字幕栏 (${compactShortcut(state.shortcuts.toggleSidebar)})`}
            aria-label="收起字幕栏"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="sj-media-bar">
          <div className="sj-media-split">
            <select
              className="sj-quality-select"
              value={state.downloadQuality}
              onChange={(event) =>
                actions.setDownloadQuality(event.target.value as DownloadQuality)
              }
              disabled={Boolean(state.videoDownload)}
              title="下载视频分辨率"
              aria-label="下载视频分辨率"
            >
              {DOWNLOAD_QUALITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === 'auto' ? '自动' : option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={`sj-media-btn sj-media-split-btn${state.videoDownload || state.offlineSaved ? ' is-active' : ''}`}
              onClick={state.videoDownload ? actions.cancelVideoDownload : actions.downloadVideo}
              disabled={state.phase === 'idle' || state.phase === 'ad'}
              title={
                state.videoDownload
                  ? '点击取消视频下载'
                  : state.offlineSaved
                    ? '已保存到本地离线库，点击重新缓存'
                    : '下载视频与字幕到本地，无网络也可浏览跳句'
              }
            >
              {state.videoDownload ? (
                <>
                  <VideoDownloadIcon size={12} />
                  <span>{state.videoDownload.statusText}</span>
                </>
              ) : state.offlineSaved ? (
                <>
                  <CheckIcon size={12} />
                  <span>已离线</span>
                </>
              ) : (
                <>
                  <VideoDownloadIcon size={12} />
                  <span>下载视频</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            className="sj-media-btn"
            onClick={() => actions.downloadSubtitles('srt', true)}
            disabled={state.cueCount === 0}
            title="下载双语字幕 (.srt)"
          >
            <DownloadIcon size={12} />
            <span>字幕</span>
          </button>

          <button
            type="button"
            className="sj-media-btn sj-media-lib"
            onClick={actions.openOfflineLibrary}
            title="打开本地离线视频库"
          >
            <LibraryIcon size={12} />
            <span>离线库</span>
          </button>
        </div>

        {searchOpen ? (
          <div className="sj-search-row">
            <input
              ref={searchInputRef}
              className="sj-search-input"
              type="text"
              value={searchQuery}
              placeholder="搜索原文或译文… (Esc 退出)"
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setSearchQuery('');
                  setSearchOpen(false);
                }
              }}
            />
            {searchQuery.trim() ? (
              <>
                <span className="sj-search-count">{visibleRows.length} 句</span>
                <button
                  type="button"
                  className="sj-icon-btn sj-search-clear"
                  onClick={() => setSearchQuery('')}
                  title="清空搜索"
                  aria-label="清空搜索"
                >
                  <CloseIcon size={12} />
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {state.notice ? <div className="sj-notice">{state.notice}</div> : null}
        {state.translationNotice ? <div className="sj-notice">{state.translationNotice}</div> : null}

        <div className="sj-progress-track" aria-hidden="true">
          <div className="sj-progress-fill" style={{ width: `${progressPercent}%` }} />
        </div>
      </header>

      {popoverOpen ? (
        <SettingsPopover
          state={state}
          actions={actions}
          triggerRef={settingsBtnRef}
          onPickSubtitleFile={() => fileRef.current?.click()}
          onClose={closePopover}
        />
      ) : null}

      <input
        ref={fileRef}
        className="sj-file-input"
        type="file"
        accept=".srt,.vtt,.txt,.xml"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) actions.loadSubtitleFile(file);
          event.target.value = '';
        }}
      />

      <div
        ref={listRef}
        className="sj-list"
        onWheel={pauseFollow}
        onTouchMove={pauseFollow}
        onPointerDown={(event) => {
          const el = event.currentTarget;
          if (event.clientX - el.getBoundingClientRect().left > el.clientWidth - 14) {
            pauseFollow();
          }
        }}
        role="listbox"
        aria-label="字幕列表"
      >
        {state.phase === 'ad' ? (
          <div className="sj-empty">
            <div>广告播放中</div>
            <div className="sj-empty-sub">
              {state.autoSkipAds
                ? '正在自动跳过广告，进入正片后将恢复字幕'
                : '进入正片后将自动检测字幕'}
            </div>
            <button type="button" className="sj-ad-toggle" onClick={actions.toggleAutoSkipAds}>
              自动跳过广告：{state.autoSkipAds ? '已开启（点击关闭）' : '已关闭（点击开启）'}
            </button>
          </div>
        ) : state.phase === 'captions-off' ? (
          <div className="sj-empty">
            <div>没有打开字幕</div>
            <div className="sj-empty-sub">按 C 键或点击播放器字幕按钮打开字幕</div>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="sj-empty">
            {searchQuery.trim()
              ? '未找到匹配的字幕'
              : state.phase === 'loading'
                ? '正在读取字幕…'
                : '暂无字幕'}
          </div>
        ) : (
          <div style={{ paddingTop, paddingBottom, position: 'relative' }}>
            {indicatorBox ? (
              <div
                key={indicatorEpoch}
                className="sj-active-indicator"
                style={{
                  height: `${indicatorBox.height}px`,
                  transform: `translateY(${indicatorBox.top}px)`,
                }}
                aria-hidden="true"
              />
            ) : null}
            {virtualItems.map((item) => {
              const entry = visibleRows[item.index];
              if (!entry) return null;
              const { cue, index: originalIndex } = entry;
              const isCurrent = originalIndex === state.currentIndex;
              const isPast = state.currentIndex >= 0 && originalIndex < state.currentIndex;
              return (
                <CueRow
                  key={`${cuesEpoch}:${cue.id}`}
                  cue={cue}
                  virtualIndex={item.index}
                  originalIndex={originalIndex}
                  isCurrent={isCurrent}
                  isPast={isPast}
                  isLoop={state.loopCueId === cue.id}
                  activeWordIndex={isCurrent ? state.activeWordIndex : -1}
                  passedWordCount={isCurrent ? state.passedWordCount : 0}
                  wordHighlight={state.overlayWordHighlight}
                  translationEnabled={state.translationEnabled}
                  hoverDictEnabled={state.hoverDictEnabled}
                  searchQuery={searchQuery}
                  measureElement={virtualizer.measureElement}
                  onJump={handleJump}
                  onToggleLoop={handleToggleLoop}
                  onRetryTranslation={handleRetryTranslation}
                  onWordEnter={onWordEnter}
                  onWordLeave={onWordLeave}
                />
              );
            })}
          </div>
        )}
        {!follow && !searchQuery.trim() ? (
          <button type="button" className="sj-follow" onClick={() => setFollow(true)}>
            回到当前句
          </button>
        ) : null}
      </div>

      <footer className="sj-dock">
        <div className="sj-dock-g">
          <button
            type="button"
            className="sj-dock-btn"
            onClick={() => {
              setFollow(true);
              actions.prev();
            }}
            title={`上一句 (${compactShortcut(state.shortcuts.prev)})`}
            aria-label="上一句"
          >
            <PrevIcon />
          </button>
          <button
            type="button"
            className={`sj-dock-btn sj-dock-play${!state.paused ? ' is-playing' : ''}`}
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-pop');
              actions.togglePlay();
            }}
            title="播放 / 暂停"
            aria-label={state.paused ? '播放' : '暂停'}
          >
            {state.paused ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button
            type="button"
            className="sj-dock-btn"
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-ccw');
              setFollow(true);
              actions.replay();
            }}
            title={`重播本句 (${compactShortcut(state.shortcuts.replay)})`}
            aria-label="重播本句"
          >
            <ReplayIcon />
          </button>
          <button
            type="button"
            className="sj-dock-btn"
            onClick={() => {
              setFollow(true);
              actions.next();
            }}
            title={`下一句 (${compactShortcut(state.shortcuts.next)})`}
            aria-label="下一句"
          >
            <NextIcon />
          </button>
        </div>

        <div className="sj-dock-g">
          <button
            type="button"
            className={`sj-dock-btn${state.translationEnabled ? ' is-active' : ''}`}
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-pop');
              actions.toggleTranslation();
            }}
            title="双语译文开关"
            aria-label="双语译文开关"
          >
            <LanguagesIcon />
          </button>
          <button
            type="button"
            className={`sj-dock-btn${state.autoPauseEnabled ? ' is-active' : ''}`}
            onClick={actions.toggleAutoPause}
            title={`句末自动暂停 (${compactShortcut(state.shortcuts.autoPause)})`}
          >
            停
          </button>
          <button
            type="button"
            className={`sj-dock-btn${isLooping ? ' is-active' : ''}`}
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-cw');
              actions.toggleLoopCurrent();
            }}
            title={`单句循环 (${compactShortcut(state.shortcuts.loop)})`}
            aria-label="单句循环"
          >
            <RepeatIcon />
          </button>
          <button
            type="button"
            className={`sj-dock-btn${Math.abs(state.playbackRate - 1) > 0.05 ? ' is-active' : ''}`}
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-pop', '');
              actions.setRate(nextPlaybackRate(state.playbackRate));
            }}
            title={`切换倍速 (${compactShortcut(state.shortcuts.rate05)} 0.5x / ${compactShortcut(state.shortcuts.rate1)} 1x / ${compactShortcut(state.shortcuts.rate15)} 1.5x)`}
          >
            {state.playbackRate.toFixed(1)}x
          </button>
        </div>
      </footer>

      <div className={`sj-shortcuts${shortcutsExpanded ? ' is-expanded' : ''}`} aria-label="快捷键">
        <div className="sj-shortcuts-summary">
          <span className="sj-sc-item">
            <kbd className="sj-kbd">{compactShortcut(state.shortcuts.prev)}</kbd>
            <span>上句</span>
          </span>
          <span className="sj-sc-item">
            <kbd className="sj-kbd">{compactShortcut(state.shortcuts.replay)}</kbd>
            <span>重播</span>
          </span>
          <span className="sj-sc-item">
            <kbd className="sj-kbd">{compactShortcut(state.shortcuts.next)}</kbd>
            <span>下句</span>
          </span>
          <span className="sj-sc-item">
            <kbd className="sj-kbd">{compactShortcut(state.shortcuts.loop)}</kbd>
            <span>循环</span>
          </span>
          <button
            type="button"
            className="sj-sc-toggle"
            onClick={() => setShortcutsExpanded((v) => !v)}
            aria-expanded={shortcutsExpanded}
            title={shortcutsExpanded ? '收起全部快捷键' : '查看全部快捷键'}
          >
            <KeyboardIcon size={11} />
            <ChevronDownIcon size={11} />
          </button>
        </div>
        {shortcutsExpanded ? (
          <div className="sj-shortcuts-extra">
            <span className="sj-sc-item">
              <kbd className="sj-kbd">{compactShortcut(state.shortcuts.autoPause)}</kbd>
              <span>自动停</span>
            </span>
            <span className="sj-sc-item">
              <kbd className="sj-kbd">
                {`${compactShortcut(state.shortcuts.rate05)}/${compactShortcut(state.shortcuts.rate1)}/${compactShortcut(state.shortcuts.rate15)}`}
              </kbd>
              <span>倍速</span>
            </span>
            <span className="sj-sc-item">
              <kbd className="sj-kbd">{compactShortcut(state.shortcuts.toggleOverlay)}</kbd>
              <span>字幕层</span>
            </span>
            <span className="sj-sc-item">
              <kbd className="sj-kbd">{compactShortcut(state.shortcuts.toggleSidebar)}</kbd>
              <span>侧栏</span>
            </span>
            {state.site === 'youtube' ? (
              <span className="sj-sc-item">
                <kbd className="sj-kbd">C</kbd>
                <span>原生字幕</span>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

function ErrorPanel({ state, actions }: { state: SubjumpUiState; actions: SubjumpActions }) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  if (!state.error) return null;
  return (
    <div
      className="sj-error"
      role="alert"
      onPointerMove={(event) => handleGlassPointerMove(event, '.sj-button, .sj-icon-btn')}
    >
      <div className="sj-error-head">
        <h2>{state.error.title}</h2>
        <button type="button" className="sj-icon-btn" onClick={actions.dismissError} title="关闭提示">
          <CloseIcon />
        </button>
      </div>
      <p>{state.error.message}</p>
      {state.error.detail ? <div className="sj-error-detail">{state.error.detail}</div> : null}
      <div className="sj-error-actions">
        {state.error.retryable ? (
          <button type="button" className="sj-button primary" onClick={actions.retry}>
            重试
          </button>
        ) : null}
        <button type="button" className="sj-button" onClick={() => fileRef.current?.click()}>
          手动加载字幕
        </button>
        <button type="button" className="sj-button" onClick={actions.openOptions}>
          打开设置
        </button>
        <input
          ref={fileRef}
          className="sj-file-input"
          type="file"
          accept=".srt,.vtt,.txt,.xml"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) actions.loadSubtitleFile(file);
            event.target.value = '';
          }}
        />
      </div>
    </div>
  );
}

export function SubjumpApp({
  store,
  actions,
  overlayTarget,
  sidebarTarget,
}: {
  store: Store<SubjumpUiState>;
  actions: SubjumpActions;
  overlayTarget: HTMLElement | null;
  sidebarTarget: HTMLElement | null;
}) {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const theme = useResolvedTheme(state.theme, state.site);
  const showSidebar = state.sidebarVisible && state.phase !== 'idle';
  const showOverlay = state.phase === 'ready';

  const hoverDict = useHoverDict({
    enabled: state.hoverDictEnabled && state.phase === 'ready',
    autoPlay: state.hoverDictAutoPlay,
    onPauseForHover: actions.pauseForHover,
    onResumeFromHover: actions.resumeFromHover,
  });

  return (
    <>
      {overlayTarget && showOverlay
        ? createPortal(
            <div className="sj-root" data-theme={theme}>
              <Overlay
                state={state}
                actions={actions}
                onWordEnter={hoverDict.handleWordEnter}
                onWordLeave={hoverDict.handleWordLeave}
              />
            </div>,
            overlayTarget,
          )
        : null}
      {sidebarTarget && showSidebar
        ? createPortal(
            <div className="sj-root" data-theme={theme}>
              <Sidebar
                state={state}
                actions={actions}
                onWordEnter={hoverDict.handleWordEnter}
                onWordLeave={hoverDict.handleWordLeave}
              />
            </div>,
            sidebarTarget,
          )
        : null}
      <div className="sj-root" data-theme={theme}>
        {state.phase === 'error' ? <ErrorPanel state={state} actions={actions} /> : null}
        {state.phase === 'loading' ? <div className="sj-loading">正在读取字幕…</div> : null}
        {state.fullscreen && !state.sidebarVisible ? (
          <button type="button" className="sj-fab" onClick={actions.toggleSidebar}>
            展开字幕栏
          </button>
        ) : null}
        {hoverDict.session ? (
          <DictHoverCard
            session={hoverDict.session}
            onCardEnter={hoverDict.handleCardEnter}
            onCardLeave={hoverDict.handleCardLeave}
            onReplayAudio={hoverDict.replayAudio}
            onClose={hoverDict.close}
          />
        ) : null}
        {state.toast ? <div className="sj-toast">{state.toast.text}</div> : null}
      </div>
    </>
  );
}
