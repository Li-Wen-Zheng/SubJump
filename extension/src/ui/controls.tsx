import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Cue } from '@subjump/core';
import type { OverlayBgMode, Settings, WordHighlightStyle } from '@/storage/settings';
import { InteractiveCueWords } from './DictHoverCard';

export const THEME_OPTIONS: ReadonlyArray<readonly [Settings['theme'], string]> = [
  ['auto', '跟随系统'],
  ['light', '浅色'],
  ['dark', '深色'],
];

export const BG_MODE_OPTIONS: ReadonlyArray<readonly [OverlayBgMode, string]> = [
  ['transparent', '纯透明'],
  ['frosted', '轻磨砂'],
  ['soft-pill', '柔暗底'],
  ['gradient', '渐隐带'],
];

export const HIGHLIGHT_OPTIONS: ReadonlyArray<readonly [WordHighlightStyle, string]> = [
  ['soft-tint', '柔蓝底块'],
  ['underline', '蓝线底标'],
];

/** 在字幕文本中高亮搜索关键字。 */
export function renderSearchHighlighted(
  text: string,
  query: string,
  markClassName = 'sj-search-mark',
): ReactNode {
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
      <mark key={`${matchIndex}-${end}`} className={markClassName}>
        {text.slice(matchIndex, end)}
      </mark>,
    );
    cursor = end;
    matchIndex = lowerText.indexOf(lowerQuery, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.length > 0 ? parts : text;
}

/** 字幕文本渲染（支持搜索高亮、词级进度高亮与悬停查词）。 */
export function CueText({
  cue,
  isCurrent,
  activeWordIndex,
  passedWordCount,
  searchQuery = '',
  hoverEnabled = false,
  phraseUnderlineEnabled = false,
  onWordEnter,
  onWordLeave,
  wordClassNames,
  markClassName,
}: {
  cue: Cue;
  isCurrent: boolean;
  activeWordIndex: number;
  passedWordCount: number;
  searchQuery?: string;
  hoverEnabled?: boolean;
  phraseUnderlineEnabled?: boolean;
  onWordEnter?: (word: string, rect: DOMRect, fallbackWord?: string) => void;
  onWordLeave?: () => void;
  wordClassNames?: { active: string; past: string; upcoming: string };
  markClassName?: string;
}) {
  if (searchQuery.trim()) {
    return <>{renderSearchHighlighted(cue.text, searchQuery, markClassName)}</>;
  }
  return (
    <InteractiveCueWords
      text={cue.text}
      words={cue.words}
      isCurrent={isCurrent}
      activeWordIndex={activeWordIndex}
      passedWordCount={passedWordCount}
      hoverEnabled={hoverEnabled}
      phraseUnderlineEnabled={phraseUnderlineEnabled}
      onWordEnter={onWordEnter}
      onWordLeave={onWordLeave}
      wordClassNames={wordClassNames}
    />
  );
}

/** 带流体滑动胶囊指示器的分段控制器，兼容侧栏（sj）与扩展页（pg）令牌。 */
export function SlidingSegmented<T extends string>({
  options,
  value,
  onChange,
  prefix = 'sj',
  fullWidth = false,
  ariaLabel,
}: {
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
  prefix?: 'sj' | 'pg';
  fullWidth?: boolean;
  ariaLabel?: string;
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
    <div
      ref={wrapRef}
      className={`${prefix}-seg${fullWidth ? ' is-full' : ''}`}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {pill.width > 0 ? (
        <span
          className={`${prefix}-seg-indicator${pill.ready ? ' is-ready' : ''}`}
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
            className={`${prefix}-seg-btn${active ? ' is-active' : ''}`}
            onClick={() => onChange(optValue)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** 流体玻璃态拨动开关（保留原生 checkbox 语义与无障碍焦点）。 */
export function GlassSwitch({
  label,
  note,
  checked,
  disabled = false,
  onChange,
  variant = 'sidebar',
}: {
  label: string;
  note?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  variant?: 'sidebar' | 'page';
}) {
  if (variant === 'page') {
    return (
      <label className={`pg-toggle-row${disabled ? ' is-disabled' : ''}`}>
        <span className="pg-toggle-copy">
          <span className="pg-toggle-label">{label}</span>
          {note ? <span className="pg-toggle-note">{note}</span> : null}
        </span>
        <input
          className="pg-switch-input"
          type="checkbox"
          role="switch"
          disabled={disabled}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="pg-switch" aria-hidden="true">
          <span className="pg-switch-thumb" />
        </span>
      </label>
    );
  }

  return (
    <label className={`sj-pop-check${disabled ? ' is-disabled' : ''}`}>
      <span className="sj-pop-check-copy">
        <span>{label}</span>
        {note ? <span className="sj-pop-check-note">{note}</span> : null}
      </span>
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
