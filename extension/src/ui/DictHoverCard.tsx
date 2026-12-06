import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  extractWordToken,
  groupDictSenses,
  normalizeDictQuery,
  tokenizeSubtitleText,
  type CueWord,
  type DictLookupResult,
} from '@subjump/core';
import { lookupDictWordClient, speakWordClient, stopSpeakingClient } from '@/dict/client';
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
  activeWord: string | null;
  handleWordEnter: (word: string, rect: DOMRect) => void;
  handleWordLeave: () => void;
  handleCardEnter: () => void;
  handleCardLeave: () => void;
  replayAudio: () => void;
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
    }
    setSession((prev) => (prev ? { ...prev, speaking: true } : prev));
    void speakWordClient(clean).finally(() => {
      speakTimerRef.current = window.setTimeout(() => {
        setSession((prev) => (prev ? { ...prev, speaking: false } : prev));
      }, 650);
    });
  }, []);

  const close = useCallback(() => {
    clearTimers();
    lookupSeqRef.current += 1;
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
    return () => {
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
    (word: string, rect: DOMRect) => {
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
    (word: string, rect: DOMRect) => {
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
        openForWord(word, rect);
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

  return {
    session,
    activeWord: session?.word ?? null,
    handleWordEnter,
    handleWordLeave,
    handleCardEnter,
    handleCardLeave,
    replayAudio,
    close,
  };
}

export function InteractiveCueWords({
  text,
  words,
  isCurrent,
  activeWordIndex,
  passedWordCount,
  hoverEnabled,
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
  onWordEnter?: (word: string, rect: DOMRect) => void;
  onWordLeave?: () => void;
  wordClassNames?: { active: string; past: string; upcoming: string };
}): ReactNode {
  const enterHandler = (word: string, target: HTMLElement): void => {
    onWordEnter?.(word, target.getBoundingClientRect());
  };

  if (isCurrent && words && words.length > 0) {
    const cls = wordClassNames ?? {
      active: 'sj-word is-active',
      past: 'sj-word is-past',
      upcoming: 'sj-word is-upcoming',
    };
    return (
      <>
        {words.map((word, index) => {
          const stateClass =
            index === activeWordIndex
              ? cls.active
              : index < passedWordCount
                ? cls.past
                : cls.upcoming;
          const parsed = hoverEnabled ? extractWordToken(word.text) : null;
          return (
            <span key={`${index}-${word.start}`}>
              {index > 0 && word.spaceBefore ? ' ' : ''}
              <span className={stateClass}>
                {parsed ? (
                  <>
                    {parsed.prefix}
                    <span
                      className="sj-dict-word"
                      data-word={parsed.word}
                      onPointerEnter={(event) => enterHandler(parsed.word, event.currentTarget)}
                      onPointerLeave={() => onWordLeave?.()}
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

  if (!hoverEnabled) {
    return <>{text}</>;
  }

  const segments = tokenizeSubtitleText(text);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.word ? (
          <span
            key={idx}
            className="sj-dict-word"
            data-word={seg.word}
            onPointerEnter={(event) => enterHandler(seg.word!, event.currentTarget)}
            onPointerLeave={() => onWordLeave?.()}
          >
            {seg.text}
          </span>
        ) : (
          <span key={idx}>{seg.text}</span>
        ),
      )}
    </>
  );
}

const VIEWPORT_PAD = 12;
const ANCHOR_GAP = 10;

export function DictHoverCard({
  session,
  onCardEnter,
  onCardLeave,
  onReplayAudio,
  onClose,
}: {
  session: HoverDictSession;
  onCardEnter: () => void;
  onCardLeave: () => void;
  onReplayAudio: () => void;
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; ready: boolean }>({
    left: session.anchor.left,
    top: session.anchor.top,
    ready: false,
  });

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = rect.width || 310;
    const cardH = rect.height || 180;

    const anchorCenterX = session.anchor.left + session.anchor.width / 2;
    const left = Math.min(
      Math.max(VIEWPORT_PAD, anchorCenterX - cardW / 2),
      Math.max(VIEWPORT_PAD, vw - cardW - VIEWPORT_PAD),
    );

    const spaceAbove = session.anchor.top - VIEWPORT_PAD;
    const spaceBelow = vh - session.anchor.bottom - VIEWPORT_PAD;
    let top: number;
    if (spaceAbove >= cardH + ANCHOR_GAP || spaceAbove >= spaceBelow) {
      top = Math.max(VIEWPORT_PAD, session.anchor.top - cardH - ANCHOR_GAP);
    } else {
      top = Math.min(
        Math.max(VIEWPORT_PAD, vh - cardH - VIEWPORT_PAD),
        session.anchor.bottom + ANCHOR_GAP,
      );
    }

    setCoords({ left: Math.round(left), top: Math.round(top), ready: true });
  }, [session.anchor, session.loading, session.result]);

  const entry = session.result?.found ? session.result.entry : undefined;
  const groups = useMemo(() => (entry ? groupDictSenses(entry.senses) : []), [entry]);
  const queryClean = session.result?.query || normalizeDictQuery(session.word) || session.word;
  const changed = Boolean(entry && entry.lemma.toLowerCase() !== queryClean.toLowerCase());

  return (
    <div
      ref={cardRef}
      className="sj-dict-card"
      role="dialog"
      aria-label="单词释义"
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      onPointerEnter={onCardEnter}
      onPointerLeave={onCardLeave}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="sj-dict-head">
        <span className="sj-dict-badge" aria-hidden="true">
          <BookOpenIcon size={13} />
        </span>
        <span className="sj-dict-head-title">词典释义</span>
        {session.pausedByHover ? <span className="sj-dict-pause-pill">已暂停</span> : null}
        <div className="sj-dict-head-actions">
          <button
            type="button"
            className={`sj-dict-sound-btn${session.speaking ? ' is-speaking' : ''}`}
            onClick={onReplayAudio}
            title="重新发音"
            aria-label="重新发音"
          >
            <VolumeIcon size={14} />
          </button>
          <button
            type="button"
            className="sj-dict-close-btn"
            onClick={onClose}
            title="关闭 (Esc)"
            aria-label="关闭"
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </div>

      <div className="sj-dict-body">
        <div className="sj-dict-word-row">
          <strong className="sj-dict-lemma">{entry?.lemma ?? queryClean}</strong>
          {changed ? <span className="sj-dict-from">来自 {queryClean}</span> : null}
          {entry?.phoneticUs ? (
            <span className="sj-dict-phonetic">
              <em>美</em>/{entry.phoneticUs}/
            </span>
          ) : null}
        </div>

        {session.loading ? (
          <div className="sj-dict-hint">正在查词…</div>
        ) : entry ? (
          <div className="sj-dict-senses">
            {groups.map((group) => (
              <div key={group.label} className="sj-dict-group">
                <span className="sj-dict-pos">{group.label}</span>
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
          <div className="sj-dict-hint">{session.result?.message ?? '词库未收录'}</div>
        )}
      </div>
    </div>
  );
}
