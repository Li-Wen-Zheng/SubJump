import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { CueText } from './controls';
import type { SubjumpUiState } from './state';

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

/** 播放器内单句字幕层。 */
export function Overlay({
  state,
  onWordEnter,
  onWordLeave,
}: {
  state: SubjumpUiState;
  onWordEnter: (word: string, rect: DOMRect, fallbackWord?: string) => void;
  onWordLeave: () => void;
}) {
  const cue = state.cues[state.currentIndex];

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
        phraseUnderlineEnabled={state.phraseUnderlineEnabled}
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

  if (!state.overlayVisible || !cue) return null;

  return (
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
  );
}
