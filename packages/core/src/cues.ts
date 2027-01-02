import type { Cue, CueWord } from './types';

export interface WordProgress {
  activeIndex: number;
  passedCount: number;
}

/** 清洗字幕文本：去标签、去换行、压缩空白。 */
export function cleanCueText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/\r?\n/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeWords(words: readonly CueWord[] | undefined, cueStart: number, cueEnd: number): CueWord[] | undefined {
  if (!Array.isArray(words) || words.length === 0) return undefined;
  const out: CueWord[] = [];
  for (const word of words) {
    const text = cleanCueText(word.text);
    if (!text) continue;
    const rawStart = Number.isFinite(word.start) ? word.start : cueStart;
    const rawEnd = Number.isFinite(word.end) ? word.end : cueEnd;
    const start = Math.min(cueEnd, Math.max(cueStart, rawStart));
    const end = Math.min(cueEnd, Math.max(start, rawEnd));
    out.push({
      text,
      start,
      end,
      ...(out.length > 0 && word.spaceBefore ? { spaceBefore: true } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

/** 句末最后一个词的最小提前高亮时长（秒），避免词时间戳贴边/为零时直接跳过。 */
const LAST_WORD_HEADSTART = 0.15;

/** 计算句内词级进度：当前正在读的词（主高亮）与已过去词数（次高亮）。 */
export function wordProgressAt(cue: Cue | undefined, time: number): WordProgress {
  if (!cue || !cue.words || cue.words.length === 0 || !Number.isFinite(time)) {
    return { activeIndex: -1, passedCount: 0 };
  }
  const words = cue.words;
  const lastIndex = words.length - 1;
  // 最后一个词的时间戳可能正好贴在句尾（甚至时长为 0），提前一点开始高亮。
  const lastStart = Math.max(cue.start, words[lastIndex]!.start - LAST_WORD_HEADSTART);
  let activeIndex = -1;
  let passedCount = 0;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    if (time >= word.end) {
      passedCount += 1;
    } else if (activeIndex === -1 && time >= (i === lastIndex ? lastStart : word.start)) {
      activeIndex = i;
    }
  }
  // 句末词级时间戳结束后、切到下一句之前仍显示本句：
  // 保持最后一个词为主高亮，避免最后一个词还没亮就“跳过去”。
  if (activeIndex === -1 && passedCount === words.length) {
    return { activeIndex: lastIndex, passedCount: lastIndex };
  }
  return { activeIndex, passedCount };
}

export interface MergeSentenceCuesOptions {
  /** 相邻句最大间隔（秒），超过则视为独立停顿不合并。 */
  maxGapSeconds?: number;
  /** 合并后单句最大时长（秒）。 */
  maxDurationSeconds?: number;
  /** 合并后单句最大视觉长度（中日韩字符按 2.2 折算）。 */
  maxVisualLength?: number;
}

export interface MergeBalancedCuesOptions {
  /** 相邻片段最大间隔（秒），超过则视为独立停顿不合并。 */
  maxGapSeconds?: number;
  /** 合并后单条最大时长（秒）。 */
  maxDurationSeconds?: number;
  /** 合并后单条最大视觉长度（中日韩字符按 2.2 折算）。 */
  maxVisualLength?: number;
  /** 遇到逗号/分号等子句标点时触发切分的最小前缀视觉长度。 */
  minClauseVisualLength?: number;
}

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
const CJK_TRAILING_PUNCT_RE = /[，。！？；：、（）「」『』【】]$/;
const STAGE_OR_SOUND_RE = /^(?:\[[^\]]*\]|\([^)]*\)|（[^）]*）|【[^】]*】|♪[^♪]*♪)$/;
const SPEAKER_TURN_RE = /^(?:[-–—]\s+|>>\s*)/;
const ABBREVIATION_END_RE =
  /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K|U\.S\.A|a\.m|p\.m|No|Vol|Fig|Inc|Ltd|Co|Jan|Feb|Mar|Apr|Aug|Sept|Sep|Oct|Nov|Dec)\.$/i;
const SENTENCE_STOP_RE = /[.!?。？！]["'”’)\]]*$/;
const CLAUSE_STOP_RE = /[,;:—–，；：]["'”’)\]]*$/;
const CLAUSE_PUNCT_CHAR_RE = /[,;:—–，；：]/;
const CONJUNCTION_BREAK_RE =
  /^(?:and|but|or|so|because|while|when|where|which|who|whom|whose|that|though|although|however|instead|since|unless|until|whereas|before|after|if|whether)$/i;
/** 向后强黏着词：绝不优先在其后断开（避免出现 "because of the | university." 这类悬挂残尾）。 */
const DANGLING_HEAD_WORD_RE =
  /^(?:a|an|the|this|that|these|those|my|your|his|her|its|our|their|some|any|every|each|no|another|of|to|in|on|at|for|with|by|from|into|onto|about|over|under|through|between|among|without|within|during|per|toward|towards|upon|and|but|or|nor|so|yet|because|while|when|where|which|who|whom|whose|though|although|if|unless|until|since|as|than|is|are|was|were|am|be|been|being|have|has|had|do|does|did|will|would|shall|should|can|could|may|might|must|not|very|quite|really|just|so|too|[a-z]+n['’]t)$/i;
/** 主语代词：尽量在其前断句，避免拆开 "I | started"。 */
const SUBJECT_PRONOUN_RE = /^(?:i|you|he|she|it|we|they)$/i;
const OPEN_BRACKET_RE = /[([（【]/;
const CLOSE_BRACKET_RE = /[)\]）】]/;
const CLOSING_PUNCT_RE = /["'”’」』）)】\]]/;
const CJK_STOP_RE = /[。？！]/;
const LATIN_STOP_RE = /[.!?]/;
const NUMBER_PREFIX_RE = /(?:^|[\s(["'“‘])\d+\.$/;
const SINGLE_INITIAL_RE = /(?:^|[\s(["'“‘])[A-Z]\.$/;
const MULTI_DOT_ACRONYM_RE = /(?:^|[\s(["'“‘])(?:[A-Za-z]\.){2,}$/;

function isSentenceComplete(text: string): boolean {
  if (ABBREVIATION_END_RE.test(text)) return false;
  return SENTENCE_STOP_RE.test(text);
}

function isStageOrSoundCue(text: string): boolean {
  return STAGE_OR_SOUND_RE.test(text.trim());
}

function needsSpaceBetween(prevText: string, nextText: string): boolean {
  const lastChar = prevText.slice(-1);
  const firstChar = nextText.slice(0, 1);
  if (CJK_TRAILING_PUNCT_RE.test(prevText)) return false;
  if (CJK_CHAR_RE.test(lastChar) && CJK_CHAR_RE.test(firstChar)) return false;
  return true;
}

function visualLength(text: string): number {
  let len = 0;
  for (const ch of text) {
    len += CJK_CHAR_RE.test(ch) ? 2.2 : 1;
  }
  return len;
}

function findSentenceSplitRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let start = 0;
  let depth = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (OPEN_BRACKET_RE.test(ch)) {
      depth += 1;
      continue;
    }
    if (CLOSE_BRACKET_RE.test(ch)) {
      depth = Math.max(0, depth - 1);
      continue;
    }

    const isCjkStop = CJK_STOP_RE.test(ch);
    const isLatinStop = LATIN_STOP_RE.test(ch);
    if (!isCjkStop && !isLatinStop) continue;

    // 省略号（.. / ...）不在句中拆分
    if (ch === '.' && (text[i - 1] === '.' || text[i + 1] === '.')) continue;

    // 合并连续叹号/问号与紧跟其后的闭合引号/括号
    let end = i + 1;
    while (end < text.length && (text[end] === '!' || text[end] === '?' || CJK_STOP_RE.test(text[end]!))) {
      end += 1;
    }
    let nextDepth = depth;
    while (end < text.length && CLOSING_PUNCT_RE.test(text[end]!)) {
      if (CLOSE_BRACKET_RE.test(text[end]!)) nextDepth = Math.max(0, nextDepth - 1);
      end += 1;
    }
    depth = nextDepth;

    if (depth > 0 || end >= text.length) {
      i = end - 1;
      continue;
    }

    let nextStart = end;
    while (nextStart < text.length && /\s/.test(text[nextStart]!)) {
      nextStart += 1;
    }
    if (nextStart >= text.length) break;

    if (isLatinStop) {
      if (!/\s/.test(text[end]!)) {
        i = end - 1;
        continue;
      }
      if (ch === '.') {
        const prefix = text.slice(start, i + 1);
        if (
          ABBREVIATION_END_RE.test(prefix) ||
          NUMBER_PREFIX_RE.test(prefix) ||
          SINGLE_INITIAL_RE.test(prefix) ||
          MULTI_DOT_ACRONYM_RE.test(prefix)
        ) {
          i = end - 1;
          continue;
        }
      }
      if (/^[a-z]/.test(text[nextStart]!)) {
        i = end - 1;
        continue;
      }
    }

    if (end > start) {
      ranges.push([start, end]);
    }
    start = nextStart;
    i = nextStart - 1;
  }

  if (start < text.length) {
    ranges.push([start, text.length]);
  }
  return ranges;
}

interface SourceSpan {
  startOffset: number;
  endOffset: number;
  startTime: number;
  endTime: number;
}

function resolveSpanBoundaryTime(
  spans: ReadonlyArray<SourceSpan>,
  offset: number,
  isStart: boolean,
  fallback: number,
): number {
  for (const span of spans) {
    if (isStart && offset === span.startOffset) return span.startTime;
    if (!isStart && offset === span.endOffset) return span.endTime;
  }
  for (const span of spans) {
    if (offset >= span.startOffset && offset <= span.endOffset) {
      const len = Math.max(1, span.endOffset - span.startOffset);
      const ratio = (offset - span.startOffset) / len;
      return span.startTime + (span.endTime - span.startTime) * ratio;
    }
  }
  return fallback;
}

function splitCueByRanges(
  cue: Cue,
  ranges: ReadonlyArray<[number, number]>,
  sourceSpans?: ReadonlyArray<SourceSpan>,
): Cue[] {
  if (ranges.length <= 1) return [cue];

  const duration = cue.end - cue.start;
  if (duration < 0.04 * ranges.length) return [cue];

  let wordSpans: Array<{ word: CueWord; startOffset: number; endOffset: number }> | undefined;
  if (cue.words && cue.words.length > 0) {
    const spans: Array<{ word: CueWord; startOffset: number; endOffset: number }> = [];
    let cursor = 0;
    for (let i = 0; i < cue.words.length; i += 1) {
      const w = cue.words[i]!;
      if (i > 0 && w.spaceBefore) cursor += 1;
      const startOffset = cursor;
      cursor += w.text.length;
      spans.push({ word: w, startOffset, endOffset: cursor });
    }
    const reconstructed = cue.words
      .map((w, i) => (i > 0 && w.spaceBefore ? ' ' : '') + w.text)
      .join('');
    if (reconstructed === cue.text) {
      wordSpans = spans;
    }
  }

  const totalVisual = Math.max(1, visualLength(cue.text));
  const drafts = ranges.map(([rStart, rEnd], idx) => {
    const sliceText = cue.text.slice(rStart, rEnd).trim();
    let sliceWords: CueWord[] | undefined;

    if (wordSpans) {
      const collected: CueWord[] = [];
      for (const { word, startOffset, endOffset } of wordSpans) {
        const os = Math.max(rStart, startOffset);
        const oe = Math.min(rEnd, endOffset);
        if (os >= oe) continue;
        if (os === startOffset && oe === endOffset) {
          collected.push(
            collected.length === 0
              ? { text: word.text, start: word.start, end: word.end }
              : { ...word },
          );
        } else {
          const rawPart = cue.text.slice(os, oe);
          const leadTrim = rawPart.length - rawPart.trimStart().length;
          const trimmedPart = rawPart.trim();
          if (!trimmedPart) continue;
          const spanLen = Math.max(1, endOffset - startOffset);
          const partStart =
            word.start + (word.end - word.start) * ((os + leadTrim - startOffset) / spanLen);
          const partEnd =
            word.start +
            (word.end - word.start) * ((os + leadTrim + trimmedPart.length - startOffset) / spanLen);
          collected.push({
            text: trimmedPart,
            start: partStart,
            end: partEnd,
            ...(collected.length > 0 && os === startOffset && word.spaceBefore
              ? { spaceBefore: true }
              : {}),
          });
        }
      }
      if (collected.length > 0) sliceWords = collected;
    }

    const linearStart =
      cue.start + duration * (visualLength(cue.text.slice(0, rStart)) / totalVisual);
    const nextRangeStart = ranges[idx + 1]?.[0];
    const linearEnd =
      nextRangeStart !== undefined
        ? cue.start + duration * (visualLength(cue.text.slice(0, nextRangeStart)) / totalVisual)
        : cue.end;
    const propStart =
      sourceSpans && sourceSpans.length > 0
        ? resolveSpanBoundaryTime(sourceSpans, rStart, true, linearStart)
        : linearStart;
    const propEnd =
      sourceSpans && sourceSpans.length > 0
        ? idx === ranges.length - 1
          ? cue.end
          : resolveSpanBoundaryTime(sourceSpans, rEnd, false, linearEnd)
        : linearEnd;
    const nominalStart =
      idx === 0
        ? cue.start
        : sliceWords && sliceWords.length > 0
          ? sliceWords[0]!.start
          : propStart;
    const nominalEnd =
      idx === ranges.length - 1
        ? cue.end
        : sliceWords && sliceWords.length > 0
          ? sliceWords[sliceWords.length - 1]!.end
          : propEnd;

    return {
      text: sliceText,
      words: sliceWords,
      nominalStart,
      nominalEnd,
      propStart,
      propEnd,
    };
  });

  const nonEmpty = drafts.filter((d) => d.text.length > 0);
  if (nonEmpty.length <= 1) return [cue];

  const nominalValid = nonEmpty.every((d, i) => {
    const start = i === 0 ? cue.start : Math.max(d.nominalStart, nonEmpty[i - 1]!.nominalEnd);
    const end = i === nonEmpty.length - 1 ? cue.end : Math.min(cue.end, d.nominalEnd);
    return (i === 0 || d.nominalStart >= nonEmpty[i - 1]!.nominalEnd - 1e-4) && end > start;
  });

  return nonEmpty.map((d, idx, arr) => {
    const start = nominalValid
      ? Math.max(cue.start, idx === 0 ? cue.start : Math.max(d.nominalStart, arr[idx - 1]!.nominalEnd))
      : idx === 0
        ? cue.start
        : d.propStart;
    const end = nominalValid
      ? idx === arr.length - 1
        ? cue.end
        : Math.min(cue.end, d.nominalEnd)
      : idx === arr.length - 1
        ? cue.end
        : d.propEnd;
    const normalizedWords = d.words ? normalizeWords(d.words, start, end) : undefined;
    return {
      id: `${cue.id}_${idx}`,
      start,
      end,
      text: d.text,
      ...(normalizedWords ? { words: normalizedWords } : {}),
    };
  });
}

function splitCueIntoSentences(cue: Cue): Cue[] {
  if (isStageOrSoundCue(cue.text)) return [cue];
  const ranges = findSentenceSplitRanges(cue.text);
  return splitCueByRanges(cue, ranges);
}

function stripEdgePunctuation(word: string): string {
  return word.replace(/^["'“‘(\[（【]+|["'”’)\]）】.,!?;:—–]+$/g, '');
}

function endsWithDanglingHeadWord(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || SENTENCE_STOP_RE.test(trimmed) || CLAUSE_STOP_RE.test(trimmed)) return false;
  const lastSpace = trimmed.lastIndexOf(' ');
  const lastToken = lastSpace >= 0 ? trimmed.slice(lastSpace + 1) : trimmed;
  const clean = stripEdgePunctuation(lastToken);
  return clean.length > 0 && DANGLING_HEAD_WORD_RE.test(clean);
}

function countSpaceWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/** 根据词级时间戳构建字符偏移 -> 词间语音停顿（秒）映射，辅助无标点字幕在真实气口处断句。 */
function buildWordPauseMap(text: string, words: readonly CueWord[] | undefined): Map<number, number> {
  const pauses = new Map<number, number>();
  if (!words || words.length < 2) return pauses;
  let cursor = 0;
  const ends: number[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i]!;
    if (i > 0 && w.spaceBefore) cursor += 1;
    cursor += w.text.length;
    ends.push(cursor);
  }
  if (cursor !== text.length) return pauses;
  for (let i = 0; i < words.length - 1; i += 1) {
    const gap = words[i + 1]!.start - words[i]!.end;
    if (gap >= 0.22) {
      pauses.set(ends[i]!, gap);
    }
  }
  return pauses;
}

/**
 * 将过长单条按逗号/分号/冒号/破折号、真实语音气口、连词边界优先切分为适中长度，
 * 避免在冠词/介词/助动词等向后黏着词处截断，并杜绝末尾孤儿单词。
 */
function findBalancedSplitRanges(
  text: string,
  maxVisualLength: number,
  minClauseVisualLength: number,
  words?: readonly CueWord[],
): Array<[number, number]> {
  const totalLen = visualLength(text);
  if (totalLen <= maxVisualLength) {
    return [[0, text.length]];
  }

  // 收集候选切分点：priority 4=子句标点, 3=真实语音停顿气口, 2=连词前, 1=普通词边界
  interface BreakCandidate {
    end: number;
    nextStart: number;
    priority: number;
    visualAtEnd: number;
    penalty: number;
    pauseSec: number;
  }

  const pauseMap = buildWordPauseMap(text, words);
  const candidates: BreakCandidate[] = [];
  let depth = 0;
  let vis = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    vis += CJK_CHAR_RE.test(ch) ? 2.2 : 1;
    if (OPEN_BRACKET_RE.test(ch)) {
      depth += 1;
      continue;
    }
    if (CLOSE_BRACKET_RE.test(ch)) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth > 0) continue;

    if (CLAUSE_PUNCT_CHAR_RE.test(ch)) {
      // 跳过数字千分位逗号（如 1,000）或时间冒号（如 12:30）
      if ((ch === ',' || ch === ':') && /\d/.test(text[i - 1] ?? '') && /\d/.test(text[i + 1] ?? '')) {
        continue;
      }
      let end = i + 1;
      while (end < text.length && CLOSING_PUNCT_RE.test(text[end]!)) {
        end += 1;
      }
      let nextStart = end;
      while (nextStart < text.length && /\s/.test(text[nextStart]!)) {
        nextStart += 1;
      }
      if (nextStart < text.length) {
        candidates.push({
          end,
          nextStart,
          priority: 4,
          visualAtEnd: visualLength(text.slice(0, end)),
          penalty: 0,
          pauseSec: pauseMap.get(end) ?? 0,
        });
      }
      continue;
    }

    if (/\s/.test(ch)) {
      let nextStart = i + 1;
      while (nextStart < text.length && /\s/.test(text[nextStart]!)) {
        nextStart += 1;
      }
      if (i > 0 && nextStart < text.length) {
        const beforeSlice = text.slice(0, i);
        const prevSpace = beforeSlice.lastIndexOf(' ');
        const prevRaw = prevSpace >= 0 ? beforeSlice.slice(prevSpace + 1) : beforeSlice;
        const prevClean = stripEdgePunctuation(prevRaw);

        const nextWordEnd = text.slice(nextStart).search(/[\s.,!?;:]/);
        const nextRaw =
          nextWordEnd === -1 ? text.slice(nextStart) : text.slice(nextStart, nextStart + nextWordEnd);
        const nextClean = stripEdgePunctuation(nextRaw);

        const pauseSec = pauseMap.get(i) ?? 0;
        let penalty = 0;
        if (prevClean && DANGLING_HEAD_WORD_RE.test(prevClean)) {
          penalty += 38;
        } else if (prevClean && SUBJECT_PRONOUN_RE.test(prevClean)) {
          penalty += 16;
        }

        const isConj = Boolean(nextClean && CONJUNCTION_BREAK_RE.test(nextClean));
        const priority = pauseSec >= 0.24 ? 3 : isConj ? 2 : 1;

        candidates.push({
          end: i,
          nextStart,
          priority,
          visualAtEnd: vis - 1,
          penalty,
          pauseSec,
        });
      }
    }
  }

  if (candidates.length === 0) {
    return [[0, text.length]];
  }

  const ranges: Array<[number, number]> = [];
  let segStart = 0;
  let segStartVis = 0;

  while (segStart < text.length) {
    const remainingText = text.slice(segStart);
    const remainingVis = totalLen - segStartVis;
    if (remainingVis <= maxVisualLength) {
      ranges.push([segStart, text.length]);
      break;
    }

    // 目标让剩余部分均匀分布（如 96 字符切成两段 ~48 字符，而不是 72 + 24 失衡）
    const chunksNeeded = Math.ceil(remainingVis / maxVisualLength);
    const idealSegVis = Math.min(maxVisualLength, remainingVis / chunksNeeded);
    const hasLatinSpaces = /\s/.test(remainingText);

    const isAcceptableTail = (c: BreakCandidate): boolean => {
      const remAfter = totalLen - c.visualAtEnd;
      if (remAfter < 14) return false;
      if (hasLatinSpaces && countSpaceWords(text.slice(c.nextStart)) < 2) {
        return false;
      }
      return true;
    };

    const valid = candidates.filter((c) => {
      if (c.end <= segStart) return false;
      const segVis = c.visualAtEnd - segStartVis;
      return segVis >= minClauseVisualLength && segVis <= maxVisualLength && isAcceptableTail(c);
    });

    const scoreCandidate = (c: BreakCandidate): number => {
      const segVis = c.visualAtEnd - segStartVis;
      const dist = Math.abs(segVis - idealSegVis);
      const priorityBonus =
        c.priority === 4
          ? 28
          : c.priority === 3
            ? 20 + Math.min(10, c.pauseSec * 12)
            : c.priority === 2
              ? 14
              : 0;
      return dist + c.penalty - priorityBonus;
    };

    let chosen: BreakCandidate | undefined;
    const commaCands = valid.filter((c) => c.priority === 4);
    if (commaCands.length > 0) {
      chosen = commaCands.reduce((best, cur) =>
        Math.abs(cur.visualAtEnd - segStartVis - idealSegVis) <
        Math.abs(best.visualAtEnd - segStartVis - idealSegVis)
          ? cur
          : best,
      );
    } else if (valid.length > 0) {
      chosen = valid.reduce((best, cur) => (scoreCandidate(cur) < scoreCandidate(best) ? cur : best));
    } else {
      // 放宽下限兜底，仍优先避开黏着词与单字孤儿尾
      const relaxed = candidates.filter(
        (c) =>
          c.end > segStart &&
          c.visualAtEnd - segStartVis >= 14 &&
          c.visualAtEnd - segStartVis <= maxVisualLength * 1.12 &&
          totalLen - c.visualAtEnd >= 10,
      );
      if (relaxed.length > 0) {
        chosen = relaxed.reduce((best, cur) => (scoreCandidate(cur) < scoreCandidate(best) ? cur : best));
      } else if (remainingVis <= maxVisualLength * 1.12) {
        // 仅略超上限且无任何体面切点（否则会砍出单个孤儿词），宁可保留完整句
        ranges.push([segStart, text.length]);
        break;
      } else {
        chosen = candidates.find(
          (c) => c.end > segStart && c.visualAtEnd - segStartVis <= maxVisualLength * 1.18,
        );
      }
    }

    if (!chosen) {
      ranges.push([segStart, text.length]);
      break;
    }

    ranges.push([segStart, chosen.end]);
    segStart = chosen.nextStart;
    segStartVis = visualLength(text.slice(0, segStart));
  }

  return ranges.length > 0 ? ranges : [[0, text.length]];
}

function splitCueBalanced(
  cue: Cue,
  maxVisualLength: number,
  minClauseVisualLength: number,
  sourceSpans?: ReadonlyArray<SourceSpan>,
): Cue[] {
  if (isStageOrSoundCue(cue.text) || visualLength(cue.text) <= maxVisualLength) {
    return [cue];
  }
  const ranges = findBalancedSplitRanges(cue.text, maxVisualLength, minClauseVisualLength, cue.words);
  return splitCueByRanges(cue, ranges, sourceSpans);
}

// Only fill untimed fragments in a mixed group. Use the original fragment
// boundaries, so pauses and real word timestamps survive chained merges.
function withMergedWords(merged: Cue, parts: readonly Cue[]): Cue {
  if (parts.length < 2 || !parts.some((part) => part.words?.length)) return merged;
  const words: CueWord[] = [];
  for (const [i, part] of parts.entries()) {
    const space = i > 0 && needsSpaceBetween(parts[i - 1]!.text, part.text);
    if (part.words?.length) {
      for (const [j, word] of part.words.entries()) {
        words.push(j === 0 && space ? { ...word, spaceBefore: true } : word);
      }
      continue;
    }
    const tokens = part.text.split(' ');
    const weights = tokens.map((token) => Math.max(1, visualLength(token)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const nextStart = parts[i + 1]?.start ?? part.end;
    const end = Math.max(part.start, Math.min(part.end, nextStart));
    let start = part.start;
    let consumed = 0;
    for (const [j, text] of tokens.entries()) {
      consumed += weights[j]!;
      const until = consumed === total ? end : part.start + (end - part.start) * consumed / total;
      words.push({ text, start, end: until, ...(j > 0 || space ? { spaceBefore: true } : {}) });
      start = until;
    }
  }
  return { ...merged, words };
}

/**
 * 适中智能断句（两阶段语义均衡算法）：
 * 1) 先把同一未完结句子的相邻碎片合成为完整语义句（保留词级时间戳、原始片段边界锚点与真实停顿边界）；
 * 2) 再按逗号/子句标点、真实语音气口、连词与语法黏着度做全局均匀切分，杜绝 "because of the | university." 类残句与孤儿尾词。
 */
export function mergeBalancedCues(
  cues: ReadonlyArray<Cue>,
  options: MergeBalancedCuesOptions = {},
): Cue[] {
  const normalized = normalizeCues(cues);
  if (normalized.length === 0) return [];

  const maxGapSeconds = options.maxGapSeconds ?? 0.75;
  const maxDurationSeconds = options.maxDurationSeconds ?? 6.5;
  const maxVisualLength = options.maxVisualLength ?? 74;
  const minClauseVisualLength = options.minClauseVisualLength ?? 22;

  // 第一阶段上限放宽到完整句维度，避免跨条长句在合并中途硬截断出孤儿尾词
  const sentenceMaxDuration = Math.max(14, maxDurationSeconds * 2.2);
  const sentenceMaxVisual = Math.max(220, maxVisualLength * 3);

  const prepared = normalized.flatMap(splitCueIntoSentences);
  if (prepared.length <= 1) {
    return prepared
      .flatMap((c) => splitCueBalanced(c, maxVisualLength, minClauseVisualLength))
      .map((cue, index) => ({ ...cue, id: `c${index}` }));
  }

  const assembled: Array<{ cue: Cue; spans: SourceSpan[] }> = [];
  let groupStart = 0;
  let current: Cue = { ...prepared[0]! };
  let currentSpans: SourceSpan[] = [
    { startOffset: 0, endOffset: current.text.length, startTime: current.start, endTime: current.end },
  ];

  for (let i = 1; i < prepared.length; i += 1) {
    const next = prepared[i]!;
    const gap = Math.max(0, next.start - current.end);
    const nextEnd = Math.max(current.end, next.end);
    const joinWithSpace = needsSpaceBetween(current.text, next.text);
    const combinedText = `${current.text}${joinWithSpace ? ' ' : ''}${next.text}`;
    const curVis = visualLength(current.text);
    const nextVis = visualLength(next.text);
    const danglingJoin =
      endsWithDanglingHeadWord(current.text) && nextVis <= 24 && gap <= Math.max(maxGapSeconds, 1.15);
    const breathBreak = !danglingJoin && gap > 0.48 && curVis >= 42;

    const canMerge =
      !isStageOrSoundCue(current.text) &&
      !isStageOrSoundCue(next.text) &&
      !SPEAKER_TURN_RE.test(next.text) &&
      !isSentenceComplete(current.text) &&
      !breathBreak &&
      (gap <= maxGapSeconds || danglingJoin) &&
      nextEnd - current.start <= sentenceMaxDuration &&
      visualLength(combinedText) <= sentenceMaxVisual;

    if (canMerge) {
      const nextStartOffset = current.text.length + (joinWithSpace ? 1 : 0);
      currentSpans.push({
        startOffset: nextStartOffset,
        endOffset: nextStartOffset + next.text.length,
        startTime: next.start,
        endTime: next.end,
      });

      current = {
        id: current.id,
        start: current.start,
        end: nextEnd,
        text: combinedText,
      };
    } else {
      assembled.push({ cue: withMergedWords(current, prepared.slice(groupStart, i)), spans: currentSpans });
      groupStart = i;
      current = { ...next };
      currentSpans = [
        { startOffset: 0, endOffset: current.text.length, startTime: current.start, endTime: current.end },
      ];
    }
  }
  assembled.push({ cue: withMergedWords(current, prepared.slice(groupStart)), spans: currentSpans });

  // 第二阶段：对每个完整句按语义边界与舒适长度做全局均匀断句，同时保留精确的原始边界时间戳
  const finalCues = assembled.flatMap(({ cue: c, spans }) =>
    splitCueBalanced(c, maxVisualLength, minClauseVisualLength, spans),
  );
  return finalCues.map((cue, index) => ({ ...cue, id: `c${index}` }));
}

/**
 * 将字幕层被拆成多条的同一个句子合并为完整一句（同时拆分条内包含多个句子的情况），保留词级时间戳。
 */
export function mergeSentenceCues(
  cues: ReadonlyArray<Cue>,
  options: MergeSentenceCuesOptions = {},
): Cue[] {
  const normalized = normalizeCues(cues);
  if (normalized.length === 0) return [];

  const prepared = normalized.flatMap(splitCueIntoSentences);
  if (prepared.length <= 1) {
    return prepared.map((cue, index) => ({ ...cue, id: `c${index}` }));
  }

  const maxGapSeconds = options.maxGapSeconds ?? 1.0;
  const maxDurationSeconds = options.maxDurationSeconds ?? 16;
  const maxVisualLength = options.maxVisualLength ?? 240;

  const merged: Cue[] = [];
  let groupStart = 0;
  let current: Cue = { ...prepared[0]! };

  for (let i = 1; i < prepared.length; i += 1) {
    const next = prepared[i]!;
    const gap = Math.max(0, next.start - current.end);
    const nextEnd = Math.max(current.end, next.end);
    const joinWithSpace = needsSpaceBetween(current.text, next.text);
    const combinedText = `${current.text}${joinWithSpace ? ' ' : ''}${next.text}`;

    const canMerge =
      !isStageOrSoundCue(current.text) &&
      !isStageOrSoundCue(next.text) &&
      !SPEAKER_TURN_RE.test(next.text) &&
      !isSentenceComplete(current.text) &&
      gap <= maxGapSeconds &&
      nextEnd - current.start <= maxDurationSeconds &&
      visualLength(combinedText) <= maxVisualLength;

    if (canMerge) {
      current = {
        id: current.id,
        start: current.start,
        end: nextEnd,
        text: combinedText,
      };
    } else {
      merged.push(withMergedWords(current, prepared.slice(groupStart, i)));
      groupStart = i;
      current = { ...next };
    }
  }
  merged.push(withMergedWords(current, prepared.slice(groupStart)));

  return merged.map((cue, index) => ({ ...cue, id: `c${index}` }));
}

/** 过滤异常 cue（NaN / 负时长 / 空文本），按 start 排序并重新生成稳定 id。 */
export function normalizeCues(cues: ReadonlyArray<Cue>): Cue[] {
  const cleaned: Cue[] = [];
  for (const cue of cues) {
    const start = Number.isFinite(cue.start) ? Math.max(0, cue.start) : NaN;
    const end = Number.isFinite(cue.end) ? cue.end : NaN;
    const text = cleanCueText(cue.text);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) continue;
    const words = normalizeWords(cue.words, start, end);
    const next: Cue = { ...cue, id: '', start, end, text };
    if (words) next.words = words;
    else delete next.words;
    cleaned.push(next);
  }
  cleaned.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 0; i < cleaned.length; i += 1) {
    cleaned[i]!.id = `c${i}`;
  }
  return cleaned;
}

const WORD_BOUNDARY_RE = /[\s.,!?;:'"()[\]{}<>—–-]/;

/** 判断重叠区是否落在词边界上，避免把 bathe / heat 这类词内巧合截断。 */
function isOverlapBoundary(prev: string, next: string, length: number): boolean {
  if (length <= 0) return false;
  const overlapText = prev.slice(prev.length - length);
  // 中日韩文本没有空格分词，出现 CJK 重叠时直接视为滚动字幕重复。
  if (CJK_CHAR_RE.test(overlapText)) return true;
  const before = length < prev.length ? prev[prev.length - length - 1] : undefined;
  const after = length < next.length ? next[length] : undefined;
  const boundary = (ch: string | undefined): boolean =>
    ch === undefined || WORD_BOUNDARY_RE.test(ch);
  return boundary(before) && boundary(after);
}

/** 计算 prev 的后缀与 next 的前缀重合的最长长度（KMP，线性复杂度）。 */
function longestSuffixPrefixOverlap(prev: string, next: string): number {
  if (!prev || !next) return 0;
  const lps = new Array<number>(next.length).fill(0);
  for (let i = 1, matched = 0; i < next.length; i += 1) {
    while (matched > 0 && next[i] !== next[matched]) matched = lps[matched - 1]!;
    if (next[i] === next[matched]) matched += 1;
    lps[i] = matched;
  }
  let matched = 0;
  for (let i = 0; i < prev.length; i += 1) {
    const ch = prev[i]!;
    while (matched > 0 && (matched === next.length || ch !== next[matched])) {
      matched = lps[matched - 1]!;
    }
    if (matched < next.length && ch === next[matched]) matched += 1;
  }
  return matched;
}

/** 从词级时间戳中裁掉已重复的前缀，保持与新的 cue 文本对齐。 */
function trimWordsAfterOffset(
  words: readonly CueWord[] | undefined,
  text: string,
  cut: number,
): CueWord[] | undefined {
  if (!Array.isArray(words) || words.length === 0) return undefined;
  const spans: Array<{ word: CueWord; start: number; end: number }> = [];
  let cursor = 0;
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    if (i > 0 && word.spaceBefore) cursor += 1;
    const start = cursor;
    cursor += word.text.length;
    spans.push({ word, start, end: cursor });
  }
  if (cursor !== text.length) return undefined;

  const kept: CueWord[] = [];
  for (const span of spans) {
    if (span.end <= cut) continue;
    if (span.start >= cut) {
      kept.push(
        kept.length === 0
          ? { text: span.word.text, start: span.word.start, end: span.word.end }
          : { ...span.word },
      );
      continue;
    }
    const offset = cut - span.start;
    const part = span.word.text.slice(offset).trimStart();
    if (!part) continue;
    const ratio = offset / Math.max(1, span.word.text.length);
    kept.push({
      text: part,
      start: span.word.start + (span.word.end - span.word.start) * ratio,
      end: span.word.end,
    });
  }
  return kept.length > 0 ? kept : undefined;
}

const ROLLING_HISTORY_LIMIT = 800;
const REPEAT_MIN_TOKENS = 3;
const REPEAT_MIN_CHARS = 16;

/** 用已去重的前文拼接滚动比对窗口，限制长度避免长视频内存膨胀。 */
function joinRollingHistory(history: string, text: string): string {
  if (!history) return text.slice(-ROLLING_HISTORY_LIMIT);
  const last = history.slice(-1);
  const first = text.slice(0, 1);
  const joiner = CJK_CHAR_RE.test(last) && CJK_CHAR_RE.test(first) ? '' : ' ';
  return (history + joiner + text).slice(-ROLLING_HISTORY_LIMIT);
}

/** 反复裁剪本句开头与已显示内容重叠的部分，返回裁剪后的文本与字符偏移。 */
function stripRollingPrefix(
  history: string,
  raw: string,
): { text: string; cut: number } {
  let text = raw;
  let cut = 0;
  while (text) {
    const overlap = longestSuffixPrefixOverlap(history, text);
    if (overlap < 2 || !isOverlapBoundary(history, text, overlap)) break;
    const rest = text.slice(overlap);
    const leading = rest.length - rest.trimStart().length;
    const removed = overlap + leading;
    cut += removed;
    const next = text.slice(removed).trim();
    if (!next) return { text: '', cut: raw.length };
    text = next;
  }
  return { text, cut };
}

/**
 * 清除同一句内部的相邻重复短语（滚动窗口整窗复读时的兜底）。
 * 只处理 3 词以上、总长 ≥16 字符的重复块，避免误伤 “All right. All right.” 这类强调。
 */
function stripAdjacentRepeatedPhrases(text: string): string {
  let tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length < REPEAT_MIN_TOKENS * 2) return text;

  let changed = false;
  let guard = 0;
  while (guard < 8) {
    guard += 1;
    let removed = false;
    for (let len = Math.floor(tokens.length / 2); len >= REPEAT_MIN_TOKENS && !removed; len -= 1) {
      for (let i = 0; i + len * 2 <= tokens.length; i += 1) {
        let same = true;
        for (let k = 0; k < len; k += 1) {
          if (tokens[i + k]!.toLowerCase() !== tokens[i + len + k]!.toLowerCase()) {
            same = false;
            break;
          }
        }
        if (!same) continue;
        if (tokens.slice(i, i + len).join(' ').length < REPEAT_MIN_CHARS) continue;
        tokens = [...tokens.slice(0, i + len), ...tokens.slice(i + len * 2)];
        removed = true;
        changed = true;
        break;
      }
    }
    if (!removed) break;
  }
  return changed ? tokens.join(' ') : text;
}

/**
 * 去除 YouTube 滚动字幕造成的重复：
 * 相邻 cue 会把已显示内容（上一句尾部，甚至整个显示窗口）再次作为本句开头；
 * 这里与累积历史反复比对裁剪，并清理句内相邻重复短语。
 */
export function dedupeRollingCues(cues: ReadonlyArray<Cue>): Cue[] {
  const out: Cue[] = [];
  let history = '';
  for (const cue of cues) {
    const raw = cue.text;
    const { text: stripped, cut } = stripRollingPrefix(history, raw);
    let text = stripped;
    if (!text) continue;

    let words = cut > 0 ? trimWordsAfterOffset(cue.words, raw, cut) : cue.words;
    if (words && cut > 0) {
      const rebuilt = words
        .map((word, index) => (index > 0 && word.spaceBefore ? ' ' : '') + word.text)
        .join('');
      if (rebuilt !== text) words = undefined;
    }

    const compact = stripAdjacentRepeatedPhrases(text);
    if (compact !== text) {
      text = compact;
      words = undefined;
    }

    const next: Cue = { ...cue, text };
    if (words && words.length > 0) next.words = [...words];
    else delete next.words;
    out.push(next);
    history = joinRollingHistory(history, text);
  }
  return out.map((cue, index) => ({ ...cue, id: `c${index}` }));
}

/**
 * 字幕索引：按 start 排序 + 二分查找。
 * 所有时间单位为秒。
 */
export class CueIndex {
  readonly cues: readonly Cue[];
  private readonly starts: readonly number[];

  constructor(cues: ReadonlyArray<Cue>) {
    this.cues = normalizeCues(cues);
    this.starts = this.cues.map((cue) => cue.start);
  }

  get length(): number {
    return this.cues.length;
  }

  at(index: number): Cue | undefined {
    return this.cues[index];
  }

  /** 返回 start <= time 的最后一个 cue 下标；早于首句返回 -1。 */
  indexAt(time: number): number {
    if (this.cues.length === 0 || !Number.isFinite(time)) return -1;
    if (time < this.starts[0]!) return -1;

    let low = 0;
    let high = this.starts.length - 1;
    let result = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (this.starts[mid]! <= time) {
        result = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return result;
  }

  /** 严格位于区间 [start, end) 内的 cue。 */
  cueAt(time: number): Cue | undefined {
    const index = this.indexAt(time);
    if (index < 0) return undefined;
    const cue = this.cues[index]!;
    return time < cue.end ? cue : undefined;
  }

  /** 用于高亮：句间空隙保留上一句。 */
  highlightIndexAt(time: number): number {
    return this.indexAt(time);
  }

  /** 第一个 start 严格大于 time 的 cue 下标。 */
  nextIndex(time: number): number {
    if (this.cues.length === 0) return -1;
    const target = (Number.isFinite(time) ? time : 0) + 1e-4;
    let low = 0;
    let high = this.starts.length - 1;
    let result = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (this.starts[mid]! > target) {
        result = mid;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }
    return result;
  }

  /**
   * 「上一句」目标：始终回到上一句。
   * 跳过与本句同起点（时间重叠/重复字幕）的 cue，避免连续按 A 停在原地。
   */
  prevIndex(time: number): number {
    const current = this.indexAt(time);
    if (current < 0) return -1;
    const currentStart = this.cues[current]!.start;
    for (let i = current - 1; i >= 0; i -= 1) {
      if (this.cues[i]!.start < currentStart - 1e-6) return i;
    }
    return -1;
  }

  /** 句末自动暂停 / 循环用：当前句（含间隙时取上一句）。 */
  activeOrLastIndex(time: number): number {
    return this.indexAt(time);
  }

  totalDuration(): number {
    const last = this.cues[this.cues.length - 1];
    return last ? last.end : 0;
  }
}
