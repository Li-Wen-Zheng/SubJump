import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { DOWNLOAD_QUALITY_OPTIONS } from '@subjump/core';
import type { Cue, DownloadQuality } from '@subjump/core';
import { shortcutToLabel } from '@/storage/settings';
import type { SubjumpActions } from './actions';
import { DictHoverCard, InteractiveCueWords, useHoverDict } from './DictHoverCard';
import { handleGlassPointerMove, rangePctStyle, triggerButtonPulse } from './glass';
import type { Store, SubjumpUiState } from './state';
import { useResolvedTheme } from './theme';
import {
  CaptionsIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  ExternalLinkIcon,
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
  UploadIcon,
  VideoDownloadIcon,
} from './icons';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '--:--';
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

function compactShortcut(binding: string): string {
  return shortcutToLabel(binding).replace(/\s*\+\s*/g, '+');
}

function renderSearchHighlighted(text: string, query: string): ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let matchIndex = lowerText.indexOf(lowerQuery, cursor);
  while (matchIndex !== -1) {
    if (matchIndex > cursor) parts.push(text.slice(cursor, matchIndex));
    const end = matchIndex + trimmed.length;
    parts.push(
      <mark key={`${matchIndex}-${end}`} className="sj-search-mark">
        {text.slice(matchIndex, end)}
      </mark>,
    );
    cursor = end;
    matchIndex = lowerText.indexOf(lowerQuery, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.length > 0 ? parts : text;
}

function CueText({
  cue,
  isCurrent,
  activeWordIndex,
  passedWordCount,
  searchQuery = '',
  hoverEnabled = false,
  onWordEnter,
  onWordLeave,
}: {
  cue: Cue;
  isCurrent: boolean;
  activeWordIndex: number;
  passedWordCount: number;
  searchQuery?: string;
  hoverEnabled?: boolean;
  onWordEnter?: (word: string, rect: DOMRect) => void;
  onWordLeave?: () => void;
}) {
  if (searchQuery.trim()) {
    return <>{renderSearchHighlighted(cue.text, searchQuery)}</>;
  }
  return (
    <InteractiveCueWords
      text={cue.text}
      words={cue.words}
      isCurrent={isCurrent}
      activeWordIndex={activeWordIndex}
      passedWordCount={passedWordCount}
      hoverEnabled={hoverEnabled}
      onWordEnter={onWordEnter}
      onWordLeave={onWordLeave}
    />
  );
}

function getRenderedLineMaxWidth(el: HTMLElement | null): number {
  if (!el || typeof document.createRange !== 'function') return 0;
  const range = document.createRange();
  range.selectNodeContents(el);
  const lines = new Map<number, { left: number; right: number }>();
  for (const rect of range.getClientRects()) {
    if (rect.width < 0.5) continue;
    const key = Math.round(rect.top / 4);
    const cur = lines.get(key);
    if (cur) {
      cur.left = Math.min(cur.left, rect.left);
      cur.right = Math.max(cur.right, rect.right);
    } else {
      lines.set(key, { left: rect.left, right: rect.right });
    }
  }
  let max = 0;
  for (const line of lines.values()) {
    max = Math.max(max, line.right - line.left);
  }
  return max;
}

/** 播放器内单句字幕；默认纯透明描边，支持自定义背景、词级高亮与多行均分排版。 */
function Overlay({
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
  const cue = state.cues[state.currentIndex];
  const currentCueLoop = Boolean(state.loopCueId && cue && state.loopCueId === cue.id);
  const showMiniBar = !state.sidebarVisible;

  const translation =
    state.translationEnabled && state.overlayShowTranslation && cue
      ? cue.translation ?? (cue.translating === 'loading' ? '···' : '')
      : '';

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const originalRef = useRef<HTMLDivElement | null>(null);
  const translationRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay || !state.overlayVisible || !cue) return;

    // 先按 max-content / max-width: 88% + text-wrap: balance 排版，再贴合均分后最宽行收紧背景框
    const fitWidth = (): void => {
      overlay.style.width = '';
      const overlayRect = overlay.getBoundingClientRect();
      if (overlayRect.width <= 0) return;

      const maxLine = Math.max(
        getRenderedLineMaxWidth(originalRef.current),
        getRenderedLineMaxWidth(translationRef.current),
      );
      if (maxLine <= 0) return;

      const cs = getComputedStyle(overlay);
      const padX =
        parseFloat(cs.paddingLeft) +
        parseFloat(cs.paddingRight) +
        parseFloat(cs.borderLeftWidth) +
        parseFloat(cs.borderRightWidth);
      const targetWidth = Math.ceil(maxLine + padX) + 4;
      if (overlayRect.width - targetWidth > 2) {
        overlay.style.width = `${Math.min(overlayRect.width, targetWidth)}px`;
      }
    };

    fitWidth();
    const parent = overlay.parentElement;
    if (!parent || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(fitWidth);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [
    state.overlayVisible,
    cue?.id,
    cue?.text,
    translation,
    state.overlayFontSize,
    state.overlayBgMode,
    state.overlayShowTranslation,
    state.overlayTranslationFirst,
  ]);

  const originalNode = cue ? (
    <div ref={originalRef} className="sj-overlay-original">
      <CueText
        cue={cue}
        isCurrent
        activeWordIndex={state.activeWordIndex}
        passedWordCount={state.passedWordCount}
        hoverEnabled={state.hoverDictEnabled}
        onWordEnter={onWordEnter}
        onWordLeave={onWordLeave}
      />
    </div>
  ) : null;

  const translationNode =
    cue && translation ? (
      <div
        ref={translationRef}
        className={`sj-overlay-translation${cue.translating === 'loading' ? ' is-loading' : ''}${state.overlayBlurTranslation ? ' is-blurred' : ''}`}
      >
        {translation}
      </div>
    ) : null;

  return (
    <>
      {showMiniBar ? (
        <div className="sj-player-mini" title="SubJump 快捷控制">
          <button
            className={`sj-mini-btn${state.overlayVisible ? ' is-active' : ''}`}
            onClick={actions.toggleOverlay}
            title={`视频字幕层开关 (${compactShortcut(state.shortcuts.toggleOverlay)})`}
          >
            <CaptionsIcon />
          </button>
          <button
            className={`sj-mini-btn${state.translationEnabled ? ' is-active' : ''}`}
            onClick={actions.toggleTranslation}
            title="双语译文开关"
          >
            <LanguagesIcon />
          </button>
          <button
            className={`sj-mini-btn${currentCueLoop ? ' is-active' : ''}`}
            onClick={actions.toggleLoopCurrent}
            title={`单句循环 (${compactShortcut(state.shortcuts.loop)})`}
          >
            <RepeatIcon />
          </button>
          <button
            className="sj-mini-btn"
            onClick={actions.togglePlay}
            title="播放 / 暂停"
          >
            {state.paused ? <PlayIcon size={13} /> : <PauseIcon size={13} />}
          </button>
        </div>
      ) : null}

      {state.overlayVisible && cue ? (
        <div
          ref={overlayRef}
          className="sj-overlay"
          data-bg={state.overlayBgMode}
          data-hl={state.overlayWordHighlight}
          style={
            {
              '--sj-subtitle-size': `${state.overlayFontSize}px`,
              '--sj-ov-opacity': (state.overlayBgOpacity / 100).toFixed(2),
            } as CSSProperties
          }
        >
          <div key={cue.id} className="sj-overlay-inner">
            {state.overlayTranslationFirst ? (
              <>
                {translationNode}
                {originalNode}
              </>
            ) : (
              <>
                {originalNode}
                {translationNode}
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}

const RATES = [0.5, 1, 1.5] as const;

function nextRate(current: number): number {
  const idx = RATES.findIndex((r) => Math.abs(current - r) < 0.05);
  if (idx === -1) return 1;
  return RATES[(idx + 1) % RATES.length]!;
}

/** 带流体滑动胶囊指示器的分段控制器 */
function SlidingSegmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const readyRef = useRef(false);
  const [pill, setPill] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  useLayoutEffect(() => {
    const sync = (): void => {
      const btn = btnRefs.current.get(value);
      if (!btn) return;
      const nextLeft = btn.offsetLeft;
      const nextWidth = btn.offsetWidth;
      const isReady = readyRef.current;
      readyRef.current = true;
      setPill((prev) =>
        prev.left === nextLeft && prev.width === nextWidth && prev.ready === isReady
          ? prev
          : { left: nextLeft, width: nextWidth, ready: isReady },
      );
    };
    sync();
    if (typeof ResizeObserver !== 'function' || !wrapRef.current) return;
    const ro = new ResizeObserver(sync);
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [value, options]);

  return (
    <div ref={wrapRef} className="sj-seg" role="radiogroup">
      {pill.width > 0 ? (
        <span
          className={`sj-seg-indicator${pill.ready ? ' is-ready' : ''}`}
          style={{
            width: `${pill.width}px`,
            transform: `translateX(${pill.left}px)`,
          }}
          aria-hidden="true"
        />
      ) : null}
      {options.map(([optValue, label]) => {
        const active = value === optValue;
        return (
          <button
            key={optValue}
            type="button"
            role="radio"
            aria-checked={active}
            ref={(el) => {
              if (el) btnRefs.current.set(optValue, el);
              else btnRefs.current.delete(optValue);
            }}
            className={`sj-seg-btn${active ? ' is-active' : ''}`}
            onClick={() => onChange(optValue)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** 流体玻璃态拨动开关（保留原生 checkbox 语义与无障碍焦点） */
function GlassSwitch({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={`sj-pop-check${disabled ? ' is-disabled' : ''}`}>
      <span>{label}</span>
      <input
        className="sj-switch-input"
        type="checkbox"
        role="switch"
        disabled={disabled}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="sj-switch" aria-hidden="true">
        <span className="sj-switch-thumb" />
      </span>
    </label>
  );
}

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
  const [width, setWidth] = useState(state.sidebarWidth);
  const widthRef = useRef(state.sidebarWidth);
  const [follow, setFollow] = useState(true);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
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
    estimateSize: () => Math.max(66, state.sidebarFontSize * 4.4),
    overscan: 12,
    useFlushSync: false,
  });

  const translatedCount = state.cues.reduce(
    (count, cue) => (cue.translation || cue.translating === 'error' ? count + 1 : count),
    0,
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

  const resumeFollow = (): void => {
    setFollow(true);
  };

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
              <span style={{ fontSize: 12.5, color: 'var(--sj-dim)' }}>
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
          >
            <SearchIcon />
          </button>

          <button
            className={`sj-icon-btn${popoverOpen ? ' is-active' : ''}`}
            onClick={() => {
              setSearchOpen(false);
              setPopoverOpen((v) => !v);
            }}
            title="外观与显示设置"
          >
            <SlidersIcon />
          </button>

          <button
            className="sj-icon-btn"
            onClick={actions.toggleSidebar}
            title={`收起字幕栏 (${compactShortcut(state.shortcuts.toggleSidebar)})`}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="sj-media-bar">
          <button
            className="sj-media-btn"
            onClick={() => actions.downloadSubtitles('srt', true)}
            disabled={state.cueCount === 0}
            title="下载字幕文件（.srt，含双语译文）"
          >
            <DownloadIcon size={12} />
            下载字幕
          </button>
          <select
            className="sj-quality-select"
            value={state.downloadQuality}
            onChange={(event) =>
              actions.setDownloadQuality(event.target.value as DownloadQuality)
            }
            disabled={Boolean(state.videoDownload)}
            title="选择下载分辨率；下载仍保存到插件离线库"
          >
            {DOWNLOAD_QUALITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.value === 'auto' ? '自动' : option.label}
              </option>
            ))}
          </select>
          <button
            className={`sj-media-btn${state.videoDownload || state.offlineSaved ? ' is-active' : ''}`}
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
                {state.videoDownload.statusText}
              </>
            ) : state.offlineSaved ? (
              <>
                <CheckIcon size={12} />
                已存本地
              </>
            ) : (
              <>
                <VideoDownloadIcon size={12} />
                下载视频
              </>
            )}
          </button>
          <button
            className="sj-media-btn"
            onClick={actions.openOfflineLibrary}
            title="打开本地离线视频库，浏览并跳句播放已下载视频"
            style={{ marginLeft: 'auto' }}
          >
            <LibraryIcon size={12} />
            离线库
          </button>
        </div>

        {searchOpen ? (
          <div className="sj-search-row">
            <input
              ref={searchInputRef}
              className="sj-search-input"
              type="text"
              value={searchQuery}
              placeholder="搜索原文或译文… (Esc 清除)"
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setSearchQuery('');
                  setSearchOpen(false);
                }
              }}
            />
            {searchQuery.trim() ? (
              <span className="sj-search-count">{visibleRows.length} 句</span>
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
        <div className="sj-popover" role="dialog" aria-label="外观与显示设置">
          <div className="sj-pop-row">
            <span className="sj-pop-label">主题外观</span>
            <SlidingSegmented
              options={
                [
                  ['auto', '跟随系统'],
                  ['light', '浅色'],
                  ['dark', '深色'],
                ] as const
              }
              value={state.theme}
              onChange={(value) => actions.setTheme(value)}
            />
          </div>

          <div className="sj-pop-row">
            <span className="sj-pop-label">侧栏字号</span>
            <input
              className="sj-pop-range"
              type="range"
              min={12}
              max={24}
              step={1}
              value={state.sidebarFontSize}
              style={rangePctStyle(state.sidebarFontSize, 12, 24)}
              onChange={(event) => actions.setSidebarFontSize(Number(event.target.value))}
            />
            <span className="sj-pop-val">{state.sidebarFontSize}px</span>
          </div>

          <div className="sj-pop-row">
            <span className="sj-pop-label">视频字号</span>
            <input
              className="sj-pop-range"
              type="range"
              min={14}
              max={36}
              step={1}
              value={state.overlayFontSize}
              style={rangePctStyle(state.overlayFontSize, 14, 36)}
              onChange={(event) => actions.setOverlayFontSize(Number(event.target.value))}
            />
            <span className="sj-pop-val">{state.overlayFontSize}px</span>
          </div>

          <div className="sj-pop-row">
            <span className="sj-pop-label">字幕背景</span>
            <SlidingSegmented
              options={
                [
                  ['transparent', '纯透明'],
                  ['frosted', '轻磨砂'],
                  ['soft-pill', '柔暗底'],
                  ['gradient', '渐隐带'],
                ] as const
              }
              value={state.overlayBgMode}
              onChange={(mode) => actions.setOverlayBgMode(mode)}
            />
          </div>

          <div className="sj-pop-row">
            <span className="sj-pop-label">背景浓度</span>
            <input
              className="sj-pop-range"
              type="range"
              min={0}
              max={85}
              step={1}
              value={state.overlayBgOpacity}
              style={rangePctStyle(state.overlayBgOpacity, 0, 85)}
              onChange={(event) => {
                const next = Number(event.target.value);
                actions.setOverlayBgOpacity(next);
                if (state.overlayBgMode === 'transparent' && next > 0) {
                  actions.setOverlayBgMode('frosted');
                }
              }}
            />
            <span className="sj-pop-val">{state.overlayBgOpacity}%</span>
          </div>

          <div className="sj-pop-row">
            <span className="sj-pop-label">词级高亮</span>
            <SlidingSegmented
              options={
                [
                  ['soft-tint', '柔蓝底块'],
                  ['underline', '蓝线底标'],
                ] as const
              }
              value={state.overlayWordHighlight}
              onChange={(value) => actions.setOverlayWordHighlight(value)}
            />
          </div>

          <GlassSwitch
            label="智能合并断句（拼成完整句）"
            checked={state.mergeSentences}
            onChange={(checked) => actions.setMergeSentences(checked)}
          />

          <GlassSwitch
            label="视频内显示字幕"
            checked={state.overlayVisible}
            onChange={() => actions.toggleOverlay()}
          />

          <GlassSwitch
            label={`视频内显示译文（${state.engineLabel} → ${state.targetLanguage}）`}
            checked={state.overlayShowTranslation}
            onChange={(checked) => actions.setOverlayShowTranslation(checked)}
          />

          <GlassSwitch
            label="视频译文悬停显示（练听力）"
            disabled={!state.overlayShowTranslation}
            checked={state.overlayBlurTranslation}
            onChange={(checked) => actions.setOverlayBlurTranslation(checked)}
          />

          <GlassSwitch
            label="自动跳过视频广告"
            checked={state.autoSkipAds}
            onChange={() => actions.toggleAutoSkipAds()}
          />

          <GlassSwitch
            label="译文在原文上方"
            disabled={!state.overlayShowTranslation}
            checked={state.overlayTranslationFirst}
            onChange={(checked) => actions.setOverlayTranslationFirst(checked)}
          />

          <GlassSwitch
            label="字幕悬停查词（显示释义）"
            checked={state.hoverDictEnabled}
            onChange={(checked) => actions.setHoverDictEnabled(checked)}
          />

          <GlassSwitch
            label="悬停查词时暂停视频"
            disabled={!state.hoverDictEnabled}
            checked={state.hoverDictAutoPause}
            onChange={(checked) => actions.setHoverDictAutoPause(checked)}
          />

          <GlassSwitch
            label="悬停查词自动发音"
            disabled={!state.hoverDictEnabled}
            checked={state.hoverDictAutoPlay}
            onChange={(checked) => actions.setHoverDictAutoPlay(checked)}
          />

          <div className="sj-pop-actions">
            <button className="sj-pop-btn" onClick={() => fileRef.current?.click()}>
              <UploadIcon size={13} />
              导入字幕
            </button>
            <button
              className="sj-pop-btn"
              onClick={() => actions.downloadSubtitles('srt', true)}
              disabled={state.cueCount === 0}
            >
              <DownloadIcon size={13} />
              下载 SRT
            </button>
            <button
              className="sj-pop-btn"
              onClick={() => actions.downloadSubtitles('vtt', true)}
              disabled={state.cueCount === 0}
            >
              <DownloadIcon size={13} />
              下载 VTT
            </button>
            <button className="sj-pop-btn" onClick={actions.openOptions} style={{ marginLeft: 'auto' }}>
              高级设置
              <ExternalLinkIcon size={12} />
            </button>
          </div>
        </div>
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
            <button className="sj-ad-toggle" onClick={actions.toggleAutoSkipAds}>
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
              const isLoop = state.loopCueId === cue.id;
              const stateClass = isCurrent ? 'is-current' : isPast ? 'is-past' : 'is-upcoming';
              return (
                <div
                  key={`${cuesEpoch}:${cue.id}`}
                  ref={virtualizer.measureElement}
                  data-index={item.index}
                  data-hl={state.overlayWordHighlight}
                  className={`sj-row ${stateClass}${isLoop ? ' is-loop' : ''}`}
                  onClick={() => {
                    setFollow(true);
                    actions.jumpTo(originalIndex);
                  }}
                  onDoubleClick={() => actions.toggleLoopAt(originalIndex)}
                  role="option"
                  aria-selected={isCurrent}
                >
                  <div className="sj-row-meta">
                    <span className="sj-row-time">{formatTime(cue.start)}</span>
                    <div className="sj-row-actions">
                      <button
                        className={`sj-row-action${isLoop ? ' is-active' : ''}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          triggerButtonPulse(event.currentTarget, 'sj-anim-cw');
                          actions.toggleLoopAt(originalIndex);
                        }}
                        title="单句循环此句"
                      >
                        <RepeatIcon size={12} />
                      </button>
                    </div>
                  </div>
                  <div className="sj-row-text">
                    <CueText
                      cue={cue}
                      isCurrent={isCurrent}
                      activeWordIndex={state.activeWordIndex}
                      passedWordCount={state.passedWordCount}
                      searchQuery={searchQuery}
                      hoverEnabled={state.hoverDictEnabled}
                      onWordEnter={onWordEnter}
                      onWordLeave={onWordLeave}
                    />
                  </div>
                  {state.translationEnabled ? (
                    <div
                      className={`sj-row-translation${
                        cue.translating === 'loading' ? ' is-loading' : ''
                      }${cue.translating === 'error' ? ' is-error' : ''}`}
                      onClick={(event) => {
                        if (cue.translating !== 'error') return;
                        event.stopPropagation();
                        actions.retryTranslation(originalIndex);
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
            })}
          </div>
        )}
        {!follow && !searchQuery.trim() ? (
          <button className="sj-follow" onClick={resumeFollow}>
            回到当前句
          </button>
        ) : null}
      </div>

      <footer className="sj-dock">
        <div className="sj-dock-g">
          <button
            className="sj-dock-btn"
            onClick={() => {
              setFollow(true);
              actions.prev();
            }}
            title={`上一句 (${compactShortcut(state.shortcuts.prev)})`}
          >
            <PrevIcon />
          </button>
          <button
            className={`sj-dock-btn sj-dock-play${!state.paused ? ' is-playing' : ''}`}
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-pop');
              actions.togglePlay();
            }}
            title="播放 / 暂停"
          >
            {state.paused ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button
            className="sj-dock-btn"
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-ccw');
              setFollow(true);
              actions.replay();
            }}
            title={`重播本句 (${compactShortcut(state.shortcuts.replay)})`}
          >
            <ReplayIcon />
          </button>
          <button
            className="sj-dock-btn"
            onClick={() => {
              setFollow(true);
              actions.next();
            }}
            title={`下一句 (${compactShortcut(state.shortcuts.next)})`}
          >
            <NextIcon />
          </button>
        </div>

        <div className="sj-dock-g">
          <button
            className={`sj-dock-btn${state.translationEnabled ? ' is-active' : ''}`}
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-pop');
              actions.toggleTranslation();
            }}
            title="双语译文开关"
          >
            <LanguagesIcon />
          </button>
          <button
            className={`sj-dock-btn${state.autoPauseEnabled ? ' is-active' : ''}`}
            onClick={actions.toggleAutoPause}
            title={`句末自动暂停 (${compactShortcut(state.shortcuts.autoPause)})`}
          >
            停
          </button>
          <button
            className={`sj-dock-btn${isLooping ? ' is-active' : ''}`}
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-cw');
              actions.toggleLoopCurrent();
            }}
            title={`单句循环 (${compactShortcut(state.shortcuts.loop)})`}
          >
            <RepeatIcon />
          </button>
          <button
            className={`sj-dock-btn${Math.abs(state.playbackRate - 1) > 0.05 ? ' is-active' : ''}`}
            onClick={(event) => {
              triggerButtonPulse(event.currentTarget, 'sj-anim-pop', '');
              actions.setRate(nextRate(state.playbackRate));
            }}
            title={`切换倍速 (${compactShortcut(state.shortcuts.rate05)} 0.5x / ${compactShortcut(state.shortcuts.rate1)} 1x / ${compactShortcut(state.shortcuts.rate15)} 1.5x)`}
          >
            {state.playbackRate.toFixed(1)}x
          </button>
        </div>
      </footer>

      <div className="sj-shortcuts" aria-label="快捷键">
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
          <kbd className="sj-kbd">{compactShortcut(state.shortcuts.autoPause)}</kbd>
          <span>自动停</span>
        </span>
        <span className="sj-sc-item">
          <kbd className="sj-kbd">{compactShortcut(state.shortcuts.loop)}</kbd>
          <span>循环</span>
        </span>
        <span className="sj-sc-item">
          <kbd className="sj-kbd">
            {`${compactShortcut(state.shortcuts.rate05)}/${compactShortcut(state.shortcuts.rate1)}/${compactShortcut(state.shortcuts.rate15)}`}
          </kbd>
          <span>0.5/1/1.5x</span>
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
        <button className="sj-icon-btn" onClick={actions.dismissError} title="关闭提示">
          <CloseIcon />
        </button>
      </div>
      <p>{state.error.message}</p>
      {state.error.detail ? <div className="sj-error-detail">{state.error.detail}</div> : null}
      <div className="sj-error-actions">
        {state.error.retryable ? (
          <button className="sj-button primary" onClick={actions.retry}>
            重试
          </button>
        ) : null}
        <button className="sj-button" onClick={() => fileRef.current?.click()}>
          手动加载字幕
        </button>
        <button className="sj-button" onClick={actions.openOptions}>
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
          <button className="sj-fab" onClick={actions.toggleSidebar}>
            字幕栏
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
