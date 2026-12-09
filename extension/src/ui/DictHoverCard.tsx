import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  extractWordToken,
  groupDictSenses,
  matchPhrasesInTokens,
  normalizeDictQuery,
  tokenizeSubtitleText,
  type CueWord,
  type DictLookupResult,
  type PhraseMatcher,
} from '@subjump/core';
import {
  getCachedPhraseMatcher,
  getPhraseMatcherClient,
  lookupDictWordClient,
  speakWordClient,
  stopSpeakingClient,
} from '@/dict/client';
import { handleGlassPointerMove } from './glass';
import { BookOpenIcon, CloseIcon, VolumeIcon } from './icons';

export interface HoverDictAnchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface HoverDictSession {
  word: string;
  fallbackWord?: string;
  anchor: HoverDictAnchor;
  loading: boolean;
  result: DictLookupResult | null;
  speaking: boolean;
  pausedByHover: boolean;
}

export interface UseHoverDictOptions {
  enabled: boolean;
  autoPlay: boolean;
  onPauseForHover: () => boolean;
  onResumeFromHover: () => void;
}

export interface HoverDictController {
  session: HoverDictSession | null;
  handleWordEnter: (word: string, rect: DOMRect, fallbackWord?: string) => void;
  handleWordLeave: () => void;
  handleCardEnter: () => void;
  handleCardLeave: () => void;
  replayAudio: () => void;
  switchToFallback: () => void;
  close: () => void;
}

const HOVER_DWELL_MS = 120;
const HOVER_CLOSE_MS = 220;

export function useHoverDict(options: UseHoverDictOptions): HoverDictController {
  const { enabled, autoPlay, onPauseForHover, onResumeFromHover } = options;

  const [session, setSession] = useState<HoverDictSession | null>(null);
  const dwellTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const speakTimerRef = useRef<number | null>(null);
  const lookupSeqRef = useRef(0);
  const speakSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const pointerInWordRef = useRef(false);
  const pointerInCardRef = useRef(false);
  const activeKeyRef = useRef<string | null>(null);

  const onPauseRef = useRef(onPauseForHover);
  onPauseRef.current = onPauseForHover;
  const onResumeRef = useRef(onResumeFromHover);
  onResumeRef.current = onResumeFromHover;
  const autoPlayRef = useRef(autoPlay);
  autoPlayRef.current = autoPlay;

  const clearTimers = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (speakTimerRef.current !== null) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
  }, []);

  const triggerSpeak = useCallback((word: string) => {
    const clean = word.trim();
    if (!clean) return;
    if (speakTimerRef.current !== null) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    const seq = (speakSeqRef.current += 1);
    setSession((prev) => (prev ? { ...prev, speaking: true } : prev));
    void speakWordClient(clean).finally(() => {
      if (!mountedRef.current || seq !== speakSeqRef.current) return;
      speakTimerRef.current = window.setTimeout(() => {
        speakTimerRef.current = null;
        if (!mountedRef.current || seq !== speakSeqRef.current) return;
        setSession((prev) => (prev ? { ...prev, speaking: false } : prev));
      }, 650);
    });
  }, []);

  const close = useCallback(() => {
    clearTimers();
    lookupSeqRef.current += 1;
    speakSeqRef.current += 1;
    pointerInWordRef.current = false;
    pointerInCardRef.current = false;
    activeKeyRef.current = null;
    stopSpeakingClient();
    setSession(null);
    onResumeRef.current();
  }, [clearTimers]);

  useEffect(() => {
    if (!enabled) {
      close();
    }
  }, [enabled, close]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      speakSeqRef.current += 1;
      clearTimers();
      stopSpeakingClient();
    };
  }, [clearTimers]);

  const isOpen = session !== null;
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, close]);

  const scheduleClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      if (!pointerInWordRef.current && !pointerInCardRef.current) {
        close();
      }
    }, HOVER_CLOSE_MS);
  }, [close]);

  const openForWord = useCallback(
    (word: string, rect: DOMRect | HoverDictAnchor, fallbackWord?: string) => {
      const anchor: HoverDictAnchor = {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
      const clean = normalizeDictQuery(word) || word.trim();
      const seq = (lookupSeqRef.current += 1);
      const pausedByHover = onPauseRef.current();
      activeKeyRef.current = `${clean}@${Math.round(rect.left)}:${Math.round(rect.top)}`;

      setSession({
        word,
        fallbackWord,
        anchor,
        loading: true,
        result: null,
        speaking: false,
        pausedByHover,
      });

      if (autoPlayRef.current) {
        triggerSpeak(word);
      }

      void lookupDictWordClient(word).then((result) => {
        if (seq !== lookupSeqRef.current) return;
        setSession((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                result,
              }
            : prev,
        );
      });
    },
    [triggerSpeak],
  );

  const handleWordEnter = useCallback(
    (word: string, rect: DOMRect, fallbackWord?: string) => {
      if (!enabled) return;
      pointerInWordRef.current = true;
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      const clean = normalizeDictQuery(word) || word.trim();
      const key = `${clean}@${Math.round(rect.left)}:${Math.round(rect.top)}`;
      if (activeKeyRef.current === key) {
        return;
      }
      if (dwellTimerRef.current !== null) {
        window.clearTimeout(dwellTimerRef.current);
      }
      dwellTimerRef.current = window.setTimeout(() => {
        dwellTimerRef.current = null;
        if (!pointerInWordRef.current) return;
        openForWord(word, rect, fallbackWord);
      }, HOVER_DWELL_MS);
    },
    [enabled, openForWord],
  );

  const handleWordLeave = useCallback(() => {
    pointerInWordRef.current = false;
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    scheduleClose();
  }, [scheduleClose]);

  const handleCardEnter = useCallback(() => {
    pointerInCardRef.current = true;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const handleCardLeave = useCallback(() => {
    pointerInCardRef.current = false;
    scheduleClose();
  }, [scheduleClose]);

  const replayAudio = useCallback(() => {
    if (!session) return;
    triggerSpeak(session.word);
  }, [session, triggerSpeak]);

  const switchToFallback = useCallback(() => {
    if (!session?.fallbackWord) return;
    openForWord(session.fallbackWord, session.anchor);
  }, [openForWord, session]);

  return {
    session,
    handleWordEnter,
    handleWordLeave,
    handleCardEnter,
    handleCardLeave,
    replayAudio,
    switchToFallback,
    close,
  };
}

const BOUNDARY_PUNCT_RE = /[.,;:!?()[\]"'—–/\\]/;

function usePhraseMatcher(enabled: boolean): PhraseMatcher | null {
  const [matcher, setMatcher] = useState<PhraseMatcher | null>(() =>
    enabled ? getCachedPhraseMatcher() : null,
  );

  useEffect(() => {
    if (!enabled) return;
    const cached = getCachedPhraseMatcher();
    if (cached) {
      setMatcher(cached);
      return;
    }
    let active = true;
    void getPhraseMatcherClient().then((loaded) => {
      if (active && loaded) setMatcher(loaded);
    });
    return () => {
      active = false;
    };
  }, [enabled]);

  return enabled ? matcher : null;
}

const DEFAULT_WORD_CLASS_NAMES = {
  active: 'sj-word is-active',
  past: 'sj-word is-past',
  upcoming: 'sj-word is-upcoming',
} as const;

export const InteractiveCueWords = memo(function InteractiveCueWords({
  text,
  words,
  isCurrent,
  activeWordIndex,
  passedWordCount,
  hoverEnabled,
  phraseUnderlineEnabled = false,
  onWordEnter,
  onWordLeave,
  wordClassNames,
}: {
  text: string;
  words?: CueWord[];
  isCurrent: boolean;
  activeWordIndex: number;
  passedWordCount: number;
  hoverEnabled: boolean;
  phraseUnderlineEnabled?: boolean;
  onWordEnter?: (word: string, rect: DOMRect, fallbackWord?: string) => void;
  onWordLeave?: () => void;
  wordClassNames?: { active: string; past: string; upcoming: string };
}): ReactNode {
  const useWordSpans = Boolean(isCurrent && words && words.length > 0);
  const phraseMatcher = usePhraseMatcher(phraseUnderlineEnabled);
  const tokenized = useMemo(
    () => (!useWordSpans && (hoverEnabled || phraseUnderlineEnabled) ? tokenizeSubtitleText(text) : null),
    [useWordSpans, hoverEnabled, phraseUnderlineEnabled, text],
  );

  const wordSpanPhrases = useMemo(() => {
    if (!useWordSpans || !words || !phraseUnderlineEnabled || !phraseMatcher) return null;
    const parsedList = words.map((w) => extractWordToken(w.text));
    const tokens = parsedList.map((p) => p?.word ?? null);
    const canJoin = words.map((_w, i) => {
      if (i + 1 >= words.length) return false;
      const cur = parsedList[i];
      const next = parsedList[i + 1];
      const nextWord = words[i + 1]!;
      if (!cur || !next || !nextWord.spaceBefore) return false;
      return !BOUNDARY_PUNCT_RE.test(cur.suffix) && !BOUNDARY_PUNCT_RE.test(next.prefix);
    });
    const spans = matchPhrasesInTokens(tokens, canJoin, phraseMatcher);
    if (spans.length === 0) return null;
    const byIdx = new Map<number, { phrase: string; isStart: boolean }>();
    for (const span of spans) {
      for (let k = span.start; k <= span.end; k += 1) {
        byIdx.set(k, { phrase: span.phrase, isStart: k === span.start });
      }
    }
    return byIdx;
  }, [useWordSpans, words, phraseUnderlineEnabled, phraseMatcher]);

  const tokenizedPhrases = useMemo(() => {
    if (!tokenized || !phraseUnderlineEnabled || !phraseMatcher) return null;
    const wordSegIndices: number[] = [];
    const tokens: string[] = [];
    for (let idx = 0; idx < tokenized.length; idx += 1) {
      const seg = tokenized[idx]!;
      if (seg.word) {
        wordSegIndices.push(idx);
        tokens.push(seg.word);
      }
    }
    if (tokens.length === 0) return null;
    const canJoin = wordSegIndices.map((segIdx, k) => {
      if (k + 1 >= wordSegIndices.length) return false;
      const nextSegIdx = wordSegIndices[k + 1]!;
      if (nextSegIdx !== segIdx + 2) return false;
      const between = tokenized[segIdx + 1];
      return Boolean(between && !between.word && /^\s+$/.test(between.text));
    });
    const spans = matchPhrasesInTokens(tokens, canJoin, phraseMatcher);
    if (spans.length === 0) return null;
    const bySegIdx = new Map<number, string>();
    const gapSegIndices = new Set<number>();
    for (const span of spans) {
      for (let k = span.start; k <= span.end; k += 1) {
        const segIdx = wordSegIndices[k]!;
        bySegIdx.set(segIdx, span.phrase);
        if (k > span.start) {
          const prevSegIdx = wordSegIndices[k - 1]!;
          if (segIdx === prevSegIdx + 2) {
            gapSegIndices.add(prevSegIdx + 1);
          }
        }
      }
    }
    return { bySegIdx, gapSegIndices };
  }, [tokenized, phraseUnderlineEnabled, phraseMatcher]);

  const enterHandler = (word: string, target: HTMLElement, fallbackWord?: string): void => {
    onWordEnter?.(word, target.getBoundingClientRect(), fallbackWord);
  };

  if (useWordSpans && words) {
    const cls = wordClassNames ?? DEFAULT_WORD_CLASS_NAMES;
    return (
      <>
        {words.map((word, index) => {
          const stateClass =
            index === activeWordIndex
              ? cls.active
              : index < passedWordCount
                ? cls.past
                : cls.upcoming;
          const phraseInfo = wordSpanPhrases?.get(index);
          const parsed = hoverEnabled || phraseInfo ? extractWordToken(word.text) : null;
          const wordClass = phraseInfo
            ? hoverEnabled
              ? 'sj-dict-word sj-dict-phrase'
              : 'sj-dict-phrase'
            : 'sj-dict-word';
          return (
            <span key={`${index}-${word.start}`}>
              {index > 0 && word.spaceBefore ? (
                phraseInfo && !phraseInfo.isStart ? (
                  <span className="sj-dict-phrase-gap"> </span>
                ) : (
                  ' '
                )
              ) : (
                ''
              )}
              <span className={stateClass}>
                {parsed ? (
                  <>
                    {parsed.prefix}
                    <span
                      className={wordClass}
                      data-word={parsed.word}
                      data-phrase={phraseInfo?.phrase}
                      onPointerEnter={
                        hoverEnabled
                          ? (event) =>
                              enterHandler(
                                phraseInfo ? phraseInfo.phrase : parsed.word,
                                event.currentTarget,
                                phraseInfo ? parsed.word : undefined,
                              )
                          : undefined
                      }
                      onPointerLeave={hoverEnabled ? () => onWordLeave?.() : undefined}
                    >
                      {parsed.word}
                    </span>
                    {parsed.suffix}
                  </>
                ) : (
                  word.text
                )}
              </span>
            </span>
          );
        })}
      </>
    );
  }

  if (!tokenized) {
    return <>{text}</>;
  }

  return (
    <>
      {tokenized.map((seg, idx) => {
        if (seg.word) {
          const phrase = tokenizedPhrases?.bySegIdx.get(idx);
          const cls = phrase
            ? hoverEnabled
              ? 'sj-dict-word sj-dict-phrase'
              : 'sj-dict-phrase'
            : 'sj-dict-word';
          return (
            <span
              key={idx}
              className={cls}
              data-word={seg.word}
              data-phrase={phrase}
              onPointerEnter={
                hoverEnabled
                  ? (event) =>
                      enterHandler(
                        phrase ?? seg.word!,
                        event.currentTarget,
                        phrase ? seg.word : undefined,
                      )
                  : undefined
              }
              onPointerLeave={hoverEnabled ? () => onWordLeave?.() : undefined}
            >
              {seg.text}
            </span>
          );
        }
        if (tokenizedPhrases?.gapSegIndices.has(idx)) {
          return (
            <span key={idx} className="sj-dict-phrase-gap">
              {seg.text}
            </span>
          );
        }
        return <span key={idx}>{seg.text}</span>;
      })}
    </>
  );
});

const VIEWPORT_PAD = 12;
const ANCHOR_GAP = 10;

export function DictHoverCard({
  session,
  onCardEnter,
  onCardLeave,
  onReplayAudio,
  onSwitchFallback,
  onClose,
}: {
  session: HoverDictSession;
  onCardEnter: () => void;
  onCardLeave: () => void;
  onReplayAudio: () => void;
  onSwitchFallback?: () => void;
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    placement: 'top' | 'bottom';
    originX: number;
    ready: boolean;
  }>({
    left: session.anchor.left,
    top: session.anchor.top,
    placement: 'top',
    originX: 160,
    ready: false,
  });

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = rect.width || 324;
    const cardH = rect.height || 176;

    const anchorCenterX = session.anchor.left + session.anchor.width / 2;
    const left = Math.min(
      Math.max(VIEWPORT_PAD, anchorCenterX - cardW / 2),
      Math.max(VIEWPORT_PAD, vw - cardW - VIEWPORT_PAD),
    );
    const originX = Math.round(
      Math.min(Math.max(24, anchorCenterX - left), Math.max(24, cardW - 24)),
    );

    const spaceAbove = session.anchor.top - VIEWPORT_PAD;
    const spaceBelow = vh - session.anchor.bottom - VIEWPORT_PAD;
    let top: number;
    let placement: 'top' | 'bottom';
    if (spaceAbove >= cardH + ANCHOR_GAP || spaceAbove >= spaceBelow) {
      placement = 'top';
      top = Math.max(VIEWPORT_PAD, session.anchor.top - cardH - ANCHOR_GAP);
    } else {
      placement = 'bottom';
      top = Math.min(
        Math.max(VIEWPORT_PAD, vh - cardH - VIEWPORT_PAD),
        session.anchor.bottom + ANCHOR_GAP,
      );
    }

    setCoords({
      left: Math.round(left),
      top: Math.round(top),
      placement,
      originX,
      ready: true,
    });
  }, [session.anchor, session.loading, session.result]);

  const handleCardPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const card = cardRef.current;
    if (card) {
      const rect = card.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const mx = `${(((event.clientX - rect.left) / rect.width) * 100).toFixed(1)}%`;
        const my = `${(((event.clientY - rect.top) / rect.height) * 100).toFixed(1)}%`;
        card.style.setProperty('--sj-mx', mx);
        card.style.setProperty('--sj-my', my);
      }
    }
    handleGlassPointerMove(
      event,
      '.sj-dict-sound-btn, .sj-dict-close-btn, .sj-dict-phonetic-pill',
    );
  }, []);

  const entry = session.result?.found ? session.result.entry : undefined;
  const groups = useMemo(() => (entry ? groupDictSenses(entry.senses) : []), [entry]);
  const queryClean = session.result?.query || normalizeDictQuery(session.word) || session.word;
  const changed = Boolean(entry && entry.lemma.toLowerCase() !== queryClean.toLowerCase());
  const showFallbackSwitch = Boolean(
    session.fallbackWord &&
      onSwitchFallback &&
      normalizeDictQuery(session.fallbackWord) !== normalizeDictQuery(entry?.lemma ?? queryClean),
  );
  const hasMeta = Boolean(entry?.phoneticUs || changed || showFallbackSwitch || session.pausedByHover);

  const cardStyle: CSSProperties = {
    left: `${coords.left}px`,
    top: `${coords.top}px`,
    transformOrigin: `${coords.originX}px ${coords.placement === 'top' ? '100%' : '0%'}`,
    visibility: coords.ready ? 'visible' : 'hidden',
  };

  return (
    <div
      ref={cardRef}
      className={coords.ready ? 'sj-dict-card is-ready' : 'sj-dict-card'}
      data-placement={coords.placement}
      role="dialog"
      aria-label="单词释义"
      style={cardStyle}
      onPointerEnter={onCardEnter}
      onPointerLeave={onCardLeave}
      onPointerMove={handleCardPointerMove}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="sj-dict-hero">
        <div className="sj-dict-hero-top">
          <strong className="sj-dict-lemma">{entry?.lemma ?? queryClean}</strong>
          <div className="sj-dict-head-actions">
            <button
              type="button"
              className={`sj-dict-sound-btn${session.speaking ? ' is-speaking' : ''}`}
              onClick={onReplayAudio}
              title="朗读发音"
              aria-label="朗读发音"
            >
              <VolumeIcon size={13} />
            </button>
            <button
              type="button"
              className="sj-dict-close-btn"
              onClick={onClose}
              title="关闭 (Esc)"
              aria-label="关闭"
            >
              <CloseIcon size={12} />
            </button>
          </div>
        </div>

        {hasMeta ? (
          <div className="sj-dict-meta">
            {entry?.phoneticUs ? (
              <button
                type="button"
                className={`sj-dict-phonetic-pill${session.speaking ? ' is-speaking' : ''}`}
                onClick={onReplayAudio}
                title="点击朗读美式发音"
              >
                <span className="sj-dict-phonetic-tag">美</span>
                <span className="sj-dict-phonetic-ipa">/{entry.phoneticUs}/</span>
              </button>
            ) : null}
            {changed ? <span className="sj-dict-from">原形自 {queryClean}</span> : null}
            {showFallbackSwitch ? (
              <button
                type="button"
                className="sj-dict-from sj-dict-switch-btn"
                onClick={onSwitchFallback}
                title={`切换查看单词 ${session.fallbackWord}`}
              >
                单词 {session.fallbackWord}
              </button>
            ) : null}
            {session.pausedByHover ? (
              <span className="sj-dict-pause-pill">
                <span className="sj-dict-pause-dot" aria-hidden="true" />
                已暂停
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="sj-dict-divider" aria-hidden="true" />

      <div className="sj-dict-body">
        {session.loading ? (
          <div className="sj-dict-skeleton" role="status" aria-label="正在查词">
            <div className="sj-dict-skel-row">
              <span className="sj-dict-skel-pill" />
              <span className="sj-dict-skel-line" style={{ width: '76%' }} />
            </div>
            <div className="sj-dict-skel-row">
              <span className="sj-dict-skel-pill" />
              <span className="sj-dict-skel-line" style={{ width: '56%' }} />
            </div>
          </div>
        ) : entry && groups.length > 0 ? (
          <div className="sj-dict-senses">
            {groups.map((group) => (
              <div key={group.label} className="sj-dict-group">
                <span className="sj-dict-pos" data-pos={group.label}>
                  {group.label}
                </span>
                <ol className="sj-dict-group-list">
                  {group.senses.map((sense, idx) => (
                    <li key={`${group.label}-${idx}`} className="sj-dict-sense">
                      {sense.cn}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        ) : (
          <div className="sj-dict-empty">
            <span className="sj-dict-empty-icon" aria-hidden="true">
              <BookOpenIcon size={13} />
            </span>
            <span className="sj-dict-empty-text">
              {session.result?.message ?? '词库未收录'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
