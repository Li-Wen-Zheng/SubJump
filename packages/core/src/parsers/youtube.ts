import { cleanCueText, normalizeCues } from '../cues';
import { languageMatches } from '../languages';
import type { Cue, CueWord, Track } from '../types';

interface RawCaptionTrack {
  baseUrl?: string;
  url?: string;
  languageCode?: string;
  vssId?: string;
  kind?: string;
  name?: { simpleText?: string; runs?: Array<{ text?: string }> };
  isTranslatable?: boolean;
}

interface RawJson3Seg {
  utf8?: string;
  tOffsetMs?: number;
}

interface RawJson3Event {
  tStartMs?: number;
  dDurationMs?: number;
  aAppend?: number;
  segs?: RawJson3Seg[];
}

interface TimedToken {
  text: string;
  offsetMs: number;
  spaceBefore: boolean;
}

function extractTimedTokensFromSegs(segs: readonly RawJson3Seg[]): TimedToken[] | undefined {
  const hasOffsets = segs.some(
    (seg) => typeof seg?.tOffsetMs === 'number' && Number.isFinite(seg.tOffsetMs),
  );
  if (!hasOffsets) return undefined;

  const tokens: TimedToken[] = [];
  let pendingSpace = false;
  let lastOffsetMs = 0;

  for (const seg of segs) {
    const raw = typeof seg?.utf8 === 'string' ? seg.utf8 : '';
    const stripped = raw.replace(/<[^>]*>/g, '').replace(/[\u200b-\u200d\ufeff]/g, '');
    const hasLeadingWs = /^\s/.test(stripped);
    const hasTrailingWs = /\s$/.test(stripped);
    const cleaned = cleanCueText(raw);
    const offset =
      typeof seg?.tOffsetMs === 'number' && Number.isFinite(seg.tOffsetMs)
        ? Math.max(0, seg.tOffsetMs)
        : undefined;

    if (!cleaned) {
      if (/\s/.test(stripped)) pendingSpace = true;
      continue;
    }

    const resolvedOffset = offset !== undefined ? Math.max(lastOffsetMs, offset) : lastOffsetMs;
    lastOffsetMs = resolvedOffset;
    tokens.push({
      text: cleaned,
      offsetMs: resolvedOffset,
      spaceBefore: tokens.length > 0 && (pendingSpace || hasLeadingWs),
    });
    pendingSpace = hasTrailingWs;
  }

  return tokens.length > 0 ? tokens : undefined;
}

function tokensToWords(tokens: readonly TimedToken[], startMs: number, endMs: number): CueWord[] {
  return tokens.map((token, index) => {
    const wordStartMs = Math.min(endMs, startMs + token.offsetMs);
    const nextToken = tokens[index + 1];
    const wordEndMs = nextToken
      ? Math.max(wordStartMs, Math.min(endMs, startMs + nextToken.offsetMs))
      : endMs;
    return {
      text: token.text,
      start: wordStartMs / 1000,
      end: wordEndMs / 1000,
      ...(token.spaceBefore ? { spaceBefore: true } : {}),
    };
  });
}

export interface RawYouTubePlayerResponse {
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: RawCaptionTrack[];
    };
  };
  captionTracks?: RawCaptionTrack[];
}

function getRawTracks(input: unknown): RawCaptionTrack[] {
  const response = input as RawYouTubePlayerResponse | null;
  const rendererTracks = response?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  const directTracks = response?.captionTracks;
  const tracks = Array.isArray(rendererTracks) ? rendererTracks : Array.isArray(directTracks) ? directTracks : [];
  return tracks.filter((track) => typeof track?.languageCode === 'string');
}

/** 从 playerResponse 解析字幕轨。 */
export function parseYouTubeTracks(playerResponse: unknown): Track[] {
  return getRawTracks(playerResponse).map((track, index) => {
    const language = track.languageCode ?? '';
    const label =
      track.name?.simpleText ??
      track.name?.runs?.map((run) => run.text ?? '').join('') ??
      language;
    const url = typeof track.baseUrl === 'string' ? track.baseUrl : track.url;
    const vssId = typeof track.vssId === 'string' ? track.vssId : '';
    // 部分运行时轨道缺少 kind 字段，可通过 vssId / URL 识别 ASR
    const isAsr =
      track.kind === 'asr' ||
      vssId.startsWith('a.') ||
      (typeof url === 'string' && /[?&]kind=asr(?:&|$)/.test(url));
    return {
      id: track.vssId ?? `${language}-${track.kind ?? 'cc'}-${index}`,
      language,
      label: label || language,
      kind: isAsr ? 'asr' : 'cc',
      translatable: track.isTranslatable !== false,
      ...(typeof url === 'string' ? { url } : {}),
    };
  });
}

/**
 * 选轨策略：语言偏好优先；同语言下手动 CC 优先于 ASR；
 * 无匹配时取第一条。
 */
export function pickTrack(tracks: readonly Track[], preferred: readonly string[] = []): Track | undefined {
  if (tracks.length === 0) return undefined;
  for (const language of preferred) {
    const matches = tracks.filter((track) => languageMatches(track.language, language));
    if (matches.length > 0) {
      return matches.find((track) => track.kind === 'cc') ?? matches[0]!;
    }
  }
  return tracks.find((track) => track.kind === 'cc') ?? tracks[0];
}

/** 补全并强制 json3 / WEB 参数，保留 pot。 */
export function normalizeYouTubeTimedTextUrl(
  rawUrl: string,
  base: string = 'https://www.youtube.com',
): string {
  const withProtocol = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
  const url = new URL(withProtocol, base);
  url.protocol = 'https:';
  url.searchParams.set('fmt', 'json3');
  url.searchParams.set('c', 'WEB');
  return url.toString();
}

function decodeEntities(text: string): string {
  const entities: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
  };
  return text.replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g, (match) => entities[match] ?? match);
}

/**
 * 解析 YouTube json3 字幕。
 * json3 的 ASR 事件可能给出很长的 dDurationMs（甚至覆盖整段视频），
 * 因此优先用下一句起点推断句末，避免出现「一句几分钟」。
 */
export function parseYouTubeJson3(raw: string | unknown): Cue[] {
  let payload: unknown = raw;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return [];
    try {
      payload = JSON.parse(text);
    } catch {
      return [];
    }
  }

  const events = (payload as { events?: unknown } | null)?.events;
  if (!Array.isArray(events)) return [];

  const lines: Array<{
    startMs: number;
    durationMs: number;
    text: string;
    tokens?: TimedToken[];
  }> = [];
  for (const item of events as RawJson3Event[]) {
    if (!item || typeof item !== 'object') continue;
    const segs = Array.isArray(item.segs) ? item.segs : [];
    const text = segs.map((seg) => (typeof seg?.utf8 === 'string' ? seg.utf8 : '')).join('');
    const cleaned = cleanCueText(text);
    const startMs =
      typeof item.tStartMs === 'number' && Number.isFinite(item.tStartMs) ? item.tStartMs : NaN;
    if (!cleaned || !Number.isFinite(startMs)) continue;
    const durationMs =
      typeof item.dDurationMs === 'number' && item.dDurationMs > 0 ? item.dDurationMs : 0;
    const tokens = extractTimedTokensFromSegs(segs);
    lines.push({ startMs, durationMs, text: cleaned, ...(tokens ? { tokens } : {}) });
  }

  const cues: Cue[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const next = lines[i + 1];
    let endMs = line.startMs + (line.durationMs > 0 ? Math.min(line.durationMs, 15_000) : 1500);
    if (next) {
      // 下一句开始即视为本句结束；同时修复超长 duration
      if (endMs > next.startMs || endMs <= line.startMs) endMs = next.startMs;
    }
    if (endMs <= line.startMs) endMs = line.startMs + 1500;
    const words = line.tokens ? tokensToWords(line.tokens, line.startMs, endMs) : undefined;
    cues.push({
      id: `c${cues.length}`,
      start: line.startMs / 1000,
      end: endMs / 1000,
      text: line.text,
      ...(words && words.length > 0 ? { words } : {}),
    });
  }
  return normalizeCues(cues);
}

/** 解析 YouTube timedtext XML（fmt 未生效时的兜底，支持 text 与 srv3 p/s 词级时间戳）。 */
export function parseYouTubeXml(raw: string): Cue[] {
  const cues: Cue[] = [];
  const textPattern = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let match: RegExpExecArray | null;
  while ((match = textPattern.exec(raw)) !== null) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    const start = Number(/\bstart="([^"]+)"/.exec(attrs)?.[1] ?? NaN);
    const duration = Number(/\bdur="([^"]+)"/.exec(attrs)?.[1] ?? NaN);
    if (!Number.isFinite(start)) continue;
    const text = cleanCueText(decodeEntities(body));
    if (!text) continue;
    cues.push({
      id: `c${cues.length}`,
      start,
      end: start + (Number.isFinite(duration) && duration > 0 ? duration : 1.5),
      text,
    });
  }
  if (cues.length > 0) return normalizeCues(cues);

  const pPattern = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
  const pLines: Array<{ startMs: number; durationMs: number; text: string; tokens?: TimedToken[] }> = [];
  while ((match = pPattern.exec(raw)) !== null) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    const startMs = Number(/\bt="([^"]+)"/.exec(attrs)?.[1] ?? NaN);
    const durationMs = Number(/\bd="([^"]+)"/.exec(attrs)?.[1] ?? NaN);
    if (!Number.isFinite(startMs)) continue;

    const segs: RawJson3Seg[] = [];
    const sPattern = /<s\b([^>]*)>([\s\S]*?)<\/s>/g;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = sPattern.exec(body)) !== null) {
      const sAttrs = sMatch[1] ?? '';
      const sText = decodeEntities(sMatch[2] ?? '');
      const tAttr = /\bt="([^"]+)"/.exec(sAttrs)?.[1];
      const tOffsetMs = tAttr !== undefined ? Number(tAttr) : undefined;
      segs.push({
        utf8: sText,
        ...(tOffsetMs !== undefined && Number.isFinite(tOffsetMs) ? { tOffsetMs } : {}),
      });
    }

    const text =
      segs.length > 0
        ? cleanCueText(segs.map((s) => s.utf8 ?? '').join(''))
        : cleanCueText(decodeEntities(body));
    if (!text) continue;
    const tokens = segs.length > 0 ? extractTimedTokensFromSegs(segs) : undefined;
    pLines.push({
      startMs,
      durationMs: Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0,
      text,
      ...(tokens ? { tokens } : {}),
    });
  }

  for (let i = 0; i < pLines.length; i += 1) {
    const line = pLines[i]!;
    const next = pLines[i + 1];
    let endMs = line.startMs + (line.durationMs > 0 ? Math.min(line.durationMs, 15_000) : 1500);
    if (next && (endMs > next.startMs || endMs <= line.startMs)) {
      endMs = next.startMs;
    }
    if (endMs <= line.startMs) endMs = line.startMs + 1500;
    const words = line.tokens ? tokensToWords(line.tokens, line.startMs, endMs) : undefined;
    cues.push({
      id: `c${cues.length}`,
      start: line.startMs / 1000,
      end: endMs / 1000,
      text: line.text,
      ...(words && words.length > 0 ? { words } : {}),
    });
  }
  return normalizeCues(cues);
}
