import { cleanCueText, normalizeCues } from '../cues';
import type { Cue, CueWord } from '../types';
import { parseYouTubeXml } from './youtube';

function parseTimestamp(value: string): number | null {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/.exec(value.trim());
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const fraction = match[4] ? Number(`0.${match[4].padEnd(3, '0')}`) : 0;
  if ([hours, minutes, seconds, fraction].some((n) => !Number.isFinite(n))) return null;
  return hours * 3600 + minutes * 60 + seconds + fraction;
}

function parseVttInlineWords(rawBody: string, cueStart: number, cueEnd: number): CueWord[] | undefined {
  const tagPattern = /<((?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)>/g;
  const matches = [...rawBody.matchAll(tagPattern)];
  if (matches.length === 0) return undefined;

  const slices: Array<{ start: number; raw: string }> = [];
  let cursor = 0;
  let currentStart = cueStart;

  for (const match of matches) {
    const index = match.index ?? 0;
    const chunk = rawBody.slice(cursor, index);
    if (chunk) slices.push({ start: currentStart, raw: chunk });
    const parsed = parseTimestamp(match[1] ?? '');
    if (parsed !== null) {
      currentStart = Math.min(cueEnd, Math.max(currentStart, parsed));
    }
    cursor = index + match[0].length;
  }
  const tail = rawBody.slice(cursor);
  if (tail) slices.push({ start: currentStart, raw: tail });

  const tokens: Array<{ text: string; start: number; spaceBefore: boolean }> = [];
  let pendingSpace = false;
  for (const slice of slices) {
    const plain = slice.raw.replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '');
    const hasLeadingWs = /^\s/.test(plain);
    const hasTrailingWs = /\s$/.test(plain);
    const cleaned = cleanCueText(plain);
    if (!cleaned) {
      if (/\s/.test(plain)) pendingSpace = true;
      continue;
    }
    tokens.push({
      text: cleaned,
      start: slice.start,
      spaceBefore: tokens.length > 0 && (pendingSpace || hasLeadingWs),
    });
    pendingSpace = hasTrailingWs;
  }

  if (tokens.length === 0) return undefined;
  return tokens.map((token, idx) => {
    const next = tokens[idx + 1];
    return {
      text: token.text,
      start: token.start,
      end: next ? Math.max(token.start, next.start) : cueEnd,
      ...(token.spaceBefore ? { spaceBefore: true } : {}),
    };
  });
}

/** 解析 VTT / SRT 文本（时间行都是 `a --> b`）。 */
export function parseTimedText(text: string): Cue[] {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/^\ufeff/, '');
  const blocks = normalized.split(/\n{2,}/);
  const cues: Cue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trimEnd());
    const timeIndex = lines.findIndex((line) => line.includes('-->'));
    if (timeIndex < 0) continue;
    const timeLine = lines[timeIndex]!;
    const [left, right] = timeLine.split('-->');
    if (!left || !right) continue;

    const start = parseTimestamp(left);
    const end = parseTimestamp(right.trim().split(/\s+/)[0] ?? '');
    if (start === null || end === null || end <= start) continue;

    const rawBody = lines.slice(timeIndex + 1).join(' ');
    const words = parseVttInlineWords(rawBody, start, end);
    const content = rawBody
      .replace(/<[^>]*>/g, ' ')
      .replace(/\{\\[^}]*\}/g, ' ');
    const cleaned = cleanCueText(content);
    if (!cleaned) continue;

    cues.push({
      id: `c${cues.length}`,
      start,
      end,
      text: cleaned,
      ...(words ? { words } : {}),
    });
  }
  return normalizeCues(cues);
}

/** 手动加载：自动识别 VTT / SRT / YouTube XML。 */
export function parseSubtitleFile(text: string): Cue[] {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('字幕文件为空');
  if (trimmed.startsWith('<') || trimmed.includes('<transcript')) {
    const cues = parseYouTubeXml(trimmed);
    if (cues.length > 0) return cues;
  }
  const cues = parseTimedText(trimmed);
  if (cues.length === 0) throw new Error('无法识别字幕格式（支持 .srt / .vtt / YouTube XML）');
  return cues;
}
