import { describe, expect, it } from 'vitest';
import {
  DOWNLOAD_QUALITY_OPTIONS,
  downloadQualityTargetHeight,
  isDownloadQuality,
  qualityMatchScore,
} from '../src/download-quality';

describe('download quality helpers', () => {
  it('maps quality options to target heights', () => {
    expect(downloadQualityTargetHeight('auto')).toBeUndefined();
    expect(downloadQualityTargetHeight('1080')).toBe(1080);
    expect(downloadQualityTargetHeight('720')).toBe(720);
    expect(downloadQualityTargetHeight('480')).toBe(480);
    expect(downloadQualityTargetHeight('360')).toBe(360);
  });

  it('validates stored quality values', () => {
    expect(isDownloadQuality('auto')).toBe(true);
    expect(isDownloadQuality('1080')).toBe(true);
    expect(isDownloadQuality('1440')).toBe(false);
    expect(isDownloadQuality('')).toBe(false);
    expect(isDownloadQuality(undefined)).toBe(false);
  });

  it('scores exact height best and penalizes oversized streams', () => {
    expect(qualityMatchScore(1080, 1080)).toBe(0);
    expect(qualityMatchScore(720, 1080)).toBe(360);
    expect(qualityMatchScore(1440, 1080)).toBe(450);
    expect(qualityMatchScore(undefined, 1080)).toBe(1000);
  });

  it('keeps option values unique', () => {
    const values = DOWNLOAD_QUALITY_OPTIONS.map((item) => item.value);
    expect(new Set(values).size).toBe(values.length);
  });
});
