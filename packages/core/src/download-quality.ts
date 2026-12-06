/** 视频下载画质选项。 */
export type DownloadQuality = 'auto' | '1080' | '720' | '480' | '360';

export interface DownloadQualityOption {
  value: DownloadQuality;
  label: string;
  targetHeight?: number;
}

export const DOWNLOAD_QUALITY_OPTIONS: readonly DownloadQualityOption[] = [
  { value: 'auto', label: '自动（720p 优先）' },
  { value: '1080', label: '1080p', targetHeight: 1080 },
  { value: '720', label: '720p', targetHeight: 720 },
  { value: '480', label: '480p', targetHeight: 480 },
  { value: '360', label: '360p', targetHeight: 360 },
];

const TARGET_HEIGHTS: Record<Exclude<DownloadQuality, 'auto'>, number> = {
  '1080': 1080,
  '720': 720,
  '480': 480,
  '360': 360,
};

/** 判断设置里读出的值是不是合法画质。 */
export function isDownloadQuality(value: unknown): value is DownloadQuality {
  return (
    value === 'auto' || value === '1080' || value === '720' || value === '480' || value === '360'
  );
}

/** 指定画质对应的目标高度；自动模式返回 undefined。 */
export function downloadQualityTargetHeight(quality: DownloadQuality): number | undefined {
  if (quality === 'auto') return undefined;
  return TARGET_HEIGHTS[quality];
}

/**
 * 计算候选流与目标分辨率的匹配分，越小越优先。
 * 低于目标按差值计分；高于目标略微加权，避免为了凑分辨率下载明显更大的文件。
 */
export function qualityMatchScore(
  height: number | undefined,
  targetHeight: number,
): number {
  if (!height || !Number.isFinite(height) || height <= 0) return 1000;
  if (height === targetHeight) return 0;
  const diff = height - targetHeight;
  return diff < 0 ? -diff : diff * 1.25;
}
