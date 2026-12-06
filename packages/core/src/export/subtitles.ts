import type { Cue } from '../types';

export interface SubtitleExportOptions {
  /** 当字幕包含译文时，是否一并输出译文（默认 true）。 */
  includeTranslation?: boolean;
}

function pad(value: number, width = 2): string {
  return String(Math.max(0, Math.floor(value))).padStart(width, '0');
}

function formatTimestamp(seconds: number, decimalSeparator: ',' | '.'): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}${decimalSeparator}${pad(ms, 3)}`;
}

/** 格式化为 SRT 时间戳（HH:MM:SS,mmm）。 */
export function formatSrtTimestamp(seconds: number): string {
  return formatTimestamp(seconds, ',');
}

/** 格式化为 WebVTT 时间戳（HH:MM:SS.mmm）。 */
export function formatVttTimestamp(seconds: number): string {
  return formatTimestamp(seconds, '.');
}

function cueLines(cue: Cue, includeTranslation: boolean): string {
  if (includeTranslation && cue.translation && cue.translation.trim()) {
    return `${cue.text}\n${cue.translation.trim()}`;
  }
  return cue.text;
}

/** 将字幕列表导出为标准 SRT 文本（含可选双语译文）。 */
export function cuesToSrt(
  cues: readonly Cue[],
  options: SubtitleExportOptions = {},
): string {
  const includeTranslation = options.includeTranslation !== false;
  const blocks: string[] = [];
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]!;
    const start = formatSrtTimestamp(cue.start);
    const end = formatSrtTimestamp(Math.max(cue.end, cue.start + 0.05));
    blocks.push(`${i + 1}\n${start} --> ${end}\n${cueLines(cue, includeTranslation)}`);
  }
  return blocks.join('\n\n') + (blocks.length > 0 ? '\n' : '');
}

/** 将字幕列表导出为标准 WebVTT 文本（含可选双语译文）。 */
export function cuesToVtt(
  cues: readonly Cue[],
  options: SubtitleExportOptions = {},
): string {
  const includeTranslation = options.includeTranslation !== false;
  const blocks: string[] = ['WEBVTT'];
  for (const cue of cues) {
    const start = formatVttTimestamp(cue.start);
    const end = formatVttTimestamp(Math.max(cue.end, cue.start + 0.05));
    blocks.push(`${start} --> ${end}\n${cueLines(cue, includeTranslation)}`);
  }
  return blocks.join('\n\n') + '\n';
}

/** 清洗下载文件名中的非法字符并限制长度。 */
export function sanitizeDownloadFilename(name: string, fallback = 'subjump-media'): string {
  const withoutControl = [...name]
    .map((ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch))
    .join('');
  const cleaned = withoutControl
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim();
  return cleaned || fallback;
}
