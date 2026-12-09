import { useEffect, useRef, useState, type RefObject } from 'react';
import { SIDEBAR_SCROLL_EFFECTS } from '@/storage/settings';
import type { SubjumpActions } from './actions';
import {
  BG_MODE_OPTIONS,
  GlassSwitch,
  HIGHLIGHT_OPTIONS,
  SlidingSegmented,
  THEME_OPTIONS,
} from './controls';
import { rangePctStyle } from './glass';
import {
  CloseIcon,
  DownloadIcon,
  ExternalLinkIcon,
  LibraryIcon,
  UploadIcon,
} from './icons';
import type { SubjumpUiState } from './state';

type PopoverTab = 'display' | 'learning' | 'tools';

const POPOVER_TABS: ReadonlyArray<readonly [PopoverTab, string]> = [
  ['display', '显示'],
  ['learning', '学习'],
  ['tools', '工具'],
];

/** 侧栏顶部设置浮层：按「显示 / 学习 / 工具」三分栏科学分组，支持外部点击与 Esc 关闭。 */
export function SettingsPopover({
  state,
  actions,
  triggerRef,
  onPickSubtitleFile,
  onClose,
}: {
  state: SubjumpUiState;
  actions: SubjumpActions;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onPickSubtitleFile: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<PopoverTab>('display');
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const path = event.composedPath();
      if (popoverRef.current && path.includes(popoverRef.current)) return;
      if (triggerRef.current && path.includes(triggerRef.current)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose, triggerRef]);

  return (
    <div ref={popoverRef} className="sj-popover" role="dialog" aria-label="快捷设置">
      <div className="sj-pop-head">
        <SlidingSegmented
          options={POPOVER_TABS}
          value={tab}
          onChange={setTab}
          fullWidth
          ariaLabel="设置分组"
        />
        <button
          type="button"
          className="sj-icon-btn sj-pop-close"
          onClick={onClose}
          title="关闭设置 (Esc)"
          aria-label="关闭设置"
        >
          <CloseIcon size={13} />
        </button>
      </div>

      {tab === 'display' ? (
        <div className="sj-pop-pane">
          <div className="sj-pop-group">
            <div className="sj-pop-group-title">主题与字号</div>
            <div className="sj-pop-row">
              <span className="sj-pop-label">外观主题</span>
              <SlidingSegmented
                options={THEME_OPTIONS}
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
          </div>

          <div className="sj-pop-group">
            <div className="sj-pop-group-title">侧栏滚动动效（60fps GPU）</div>
            <div className="sj-effect-grid" role="radiogroup" aria-label="侧栏滚动动效">
              {SIDEBAR_SCROLL_EFFECTS.map((opt) => {
                const active = state.sidebarScrollEffect === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`sj-effect-pill${active ? ' is-active' : ''}`}
                    onClick={() => actions.setSidebarScrollEffect(opt.value)}
                    title={opt.description}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
            <div className="sj-effect-desc">
              {SIDEBAR_SCROLL_EFFECTS.find((o) => o.value === state.sidebarScrollEffect)?.description}
            </div>
          </div>

          <div className="sj-pop-group">
            <div className="sj-pop-group-title">视频内字幕样式</div>
            <GlassSwitch
              label="视频内显示字幕"
              checked={state.overlayVisible}
              onChange={() => actions.toggleOverlay()}
            />
            <div className="sj-pop-row">
              <span className="sj-pop-label">字幕背景</span>
              <SlidingSegmented
                options={BG_MODE_OPTIONS}
                value={state.overlayBgMode}
                onChange={(mode) => actions.setOverlayBgMode(mode)}
              />
            </div>
            <div className={`sj-pop-row${state.overlayBgMode === 'transparent' ? ' is-muted' : ''}`}>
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
                options={HIGHLIGHT_OPTIONS}
                value={state.overlayWordHighlight}
                onChange={(value) => actions.setOverlayWordHighlight(value)}
              />
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'learning' ? (
        <div className="sj-pop-pane">
          <div className="sj-pop-group">
            <div className="sj-pop-group-title">
              双语与听力 · {state.engineLabel} → {state.targetLanguage}
            </div>
            <GlassSwitch
              label="视频内显示译文"
              checked={state.overlayShowTranslation}
              onChange={(checked) => actions.setOverlayShowTranslation(checked)}
            />
            <GlassSwitch
              label="译文悬停显示（盲听练习）"
              disabled={!state.overlayShowTranslation}
              checked={state.overlayBlurTranslation}
              onChange={(checked) => actions.setOverlayBlurTranslation(checked)}
            />
            <GlassSwitch
              label="译文排在原文上方"
              disabled={!state.overlayShowTranslation}
              checked={state.overlayTranslationFirst}
              onChange={(checked) => actions.setOverlayTranslationFirst(checked)}
            />
          </div>

          <div className="sj-pop-group">
            <div className="sj-pop-group-title">悬停词典</div>
            <GlassSwitch
              label="字幕悬停查词"
              checked={state.hoverDictEnabled}
              onChange={(checked) => actions.setHoverDictEnabled(checked)}
            />
            <GlassSwitch
              label="词组/固定搭配下划线"
              checked={state.phraseUnderlineEnabled}
              onChange={(checked) => actions.setPhraseUnderlineEnabled(checked)}
            />
            <GlassSwitch
              label="查词时自动暂停视频"
              disabled={!state.hoverDictEnabled}
              checked={state.hoverDictAutoPause}
              onChange={(checked) => actions.setHoverDictAutoPause(checked)}
            />
            <GlassSwitch
              label="查词自动朗读发音"
              disabled={!state.hoverDictEnabled}
              checked={state.hoverDictAutoPlay}
              onChange={(checked) => actions.setHoverDictAutoPlay(checked)}
            />
          </div>

          <div className="sj-pop-group">
            <div className="sj-pop-group-title">播放辅助</div>
            <GlassSwitch
              label="智能合并断句（拼成完整句）"
              checked={state.mergeSentences}
              onChange={(checked) => actions.setMergeSentences(checked)}
            />
            <GlassSwitch
              label="自动跳过视频广告"
              checked={state.autoSkipAds}
              onChange={() => actions.toggleAutoSkipAds()}
            />
          </div>
        </div>
      ) : null}

      {tab === 'tools' ? (
        <div className="sj-pop-pane">
          <div className="sj-pop-group">
            <div className="sj-pop-group-title">字幕文件</div>
            <div className="sj-pop-grid">
              <button
                type="button"
                className="sj-pop-btn"
                onClick={() => {
                  onPickSubtitleFile();
                  onClose();
                }}
              >
                <UploadIcon size={13} />
                导入字幕
              </button>
              <button
                type="button"
                className="sj-pop-btn"
                onClick={() => actions.downloadSubtitles('srt', true)}
                disabled={state.cueCount === 0}
              >
                <DownloadIcon size={13} />
                导出 SRT
              </button>
              <button
                type="button"
                className="sj-pop-btn"
                onClick={() => actions.downloadSubtitles('vtt', true)}
                disabled={state.cueCount === 0}
              >
                <DownloadIcon size={13} />
                导出 VTT
              </button>
              <button
                type="button"
                className="sj-pop-btn"
                onClick={() => {
                  actions.openOfflineLibrary();
                  onClose();
                }}
              >
                <LibraryIcon size={13} />
                打开离线库
              </button>
            </div>
          </div>

          <div className="sj-pop-group">
            <div className="sj-pop-group-title">更多配置</div>
            <button
              type="button"
              className="sj-pop-btn sj-pop-btn-wide"
              onClick={() => {
                actions.openOptions();
                onClose();
              }}
            >
              <span>打开完整设置（翻译引擎 / 快捷键 / 存储）</span>
              <ExternalLinkIcon size={12} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
