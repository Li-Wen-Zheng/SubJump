import { cleanCueText, normalizeCues } from '../cues';
import { languageMatches } from '../languages';
import type { Cue, Track } from '../types';

export interface RawBilibiliSubtitleEntry {
  id?: number | string;
  lan?: string;
  lan_doc?: string;
  subtitle_url?: string;
  ai_type?: number;
  type?: number;
}

export interface BilibiliSubtitleBody {
  body?: Array<{ from?: number; to?: number; content?: string }>;
}

export interface BilibiliPlayerSubtitles {
  tracks: Track[];
  needLogin: boolean;
}

function extractEntries(input: unknown): RawBilibiliSubtitleEntry[] {
  const data = (input as { data?: unknown } | null)?.data;
  if (!data || typeof data !== 'object') return [];
  const record = data as Record<string, unknown>;

  if (Array.isArray(record.subtitles)) return record.subtitles as RawBilibiliSubtitleEntry[];
  const nested = record.subtitle;
  if (nested && typeof nested === 'object') {
    const subtitles = (nested as Record<string, unknown>).subtitles;
    if (Array.isArray(subtitles)) return subtitles as RawBilibiliSubtitleEntry[];
  }
  if (Array.isArray(record.subtitle_list)) {
    return record.subtitle_list as RawBilibiliSubtitleEntry[];
  }
  return [];
}

/** 解析 x/player/wbi/v2 或 x/v2/dm/view 的字幕列表。 */
export function parseBilibiliPlayerSubtitles(input: unknown): BilibiliPlayerSubtitles {
  const data = (input as { data?: Record<string, unknown> } | null)?.data;
  const entries = extractEntries(input);
  const tracks = entries
    .filter((entry) => typeof entry?.subtitle_url === 'string' && entry.subtitle_url.length > 0)
    .map((entry, index): Track => {
      const language = typeof entry.lan === 'string' && entry.lan ? entry.lan : 'unknown';
      const label =
        typeof entry.lan_doc === 'string' && entry.lan_doc ? entry.lan_doc : language;
      return {
        id: String(entry.id ?? `${language}-${index}`),
        language,
        label,
        kind: entry.ai_type && entry.ai_type > 0 ? 'asr' : 'cc',
        translatable: true,
        url: normalizeBilibiliSubtitleUrl(entry.subtitle_url!),
      };
    });

  return {
    tracks,
    needLogin: data?.need_login_subtitle === true,
  };
}

/** 选轨：语言偏好 + 人工字幕优先。 */
export function pickBilibiliTrack(
  tracks: readonly Track[],
  preferred: readonly string[] = [],
): Track | undefined {
  if (tracks.length === 0) return undefined;
  for (const language of preferred) {
    const matches = tracks.filter((track) => languageMatches(track.language, language));
    if (matches.length > 0) {
      return matches.find((track) => track.kind === 'cc') ?? matches[0]!;
    }
  }
  return tracks.find((track) => track.kind === 'cc') ?? tracks[0];
}

/** `//` 与 `http://` 一律 https 化。 */
export function normalizeBilibiliSubtitleUrl(rawUrl: string): string {
  if (rawUrl.startsWith('//')) return `https:${rawUrl}`;
  if (rawUrl.startsWith('http://')) return `https://${rawUrl.slice('http://'.length)}`;
  return rawUrl;
}

/** 解析字幕 JSON（body[].from/to/content）。 */
export function parseBilibiliSubtitleBody(raw: string | unknown): Cue[] {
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
  const body = (payload as BilibiliSubtitleBody | null)?.body;
  if (!Array.isArray(body)) return [];

  const cues: Cue[] = [];
  for (const line of body) {
    if (!line || typeof line !== 'object') continue;
    const start = Number(line.from);
    const end = Number(line.to);
    const text = cleanCueText(typeof line.content === 'string' ? line.content : '');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) continue;
    cues.push({ id: `c${cues.length}`, start, end, text });
  }
  return normalizeCues(cues);
}

/**
 * 归属校验：dm/view 等匿名旁路存在返回「别的视频字幕」的风控案例。
 * 只要响应里带了 aid/cid 就核对；没有标识字段则跳过。
 */
export function assertBilibiliOwnership(
  input: unknown,
  expected: { aid?: string | number; cid?: string | number },
): void {
  const data = (input as { data?: Record<string, unknown> } | null)?.data;
  if (!data) return;

  const candidates: Array<{ aid?: unknown; cid?: unknown }> = [data];
  const prod = data.prod;
  if (prod && typeof prod === 'object') candidates.push(prod as Record<string, unknown>);

  for (const candidate of candidates) {
    for (const [key, expectedValue] of [
      ['aid', expected.aid],
      ['cid', expected.cid],
    ] as const) {
      const actual = candidate[key];
      if (actual === undefined || actual === null || expectedValue === undefined) continue;
      if (String(actual) !== String(expectedValue)) {
        throw new Error('字幕归属校验失败：返回的字幕不属于当前视频');
      }
    }
  }
}
