import { shortcutToLabel } from '@/storage/settings';

export const PLAYBACK_RATES = [0.5, 1, 1.5] as const;

export function nextPlaybackRate(current: number): number {
  const idx = PLAYBACK_RATES.findIndex((rate) => Math.abs(current - rate) < 0.05);
  if (idx === -1) return 1;
  return PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length]!;
}

/** 格式化秒数为 m:ss 或 h:mm:ss。 */
export function formatTime(seconds: number, fallback = '0:00'): string {
  if (!Number.isFinite(seconds) || seconds < 0) return fallback;
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function siteLabel(site: 'youtube' | 'bilibili' | 'local'): string {
  if (site === 'youtube') return 'YouTube';
  if (site === 'bilibili') return 'B 站';
  return '本地文件';
}

export function compactShortcut(binding: string): string {
  return shortcutToLabel(binding).replace(/\s*\+\s*/g, '+');
}
