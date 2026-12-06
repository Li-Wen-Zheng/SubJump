import { describe, expect, it } from 'vitest';
import {
  cuesToSrt,
  cuesToVtt,
  formatSrtTimestamp,
  formatVttTimestamp,
  sanitizeDownloadFilename,
  sanitizeFileSystemFilename,
} from '../src/export/subtitles';
import type { Cue } from '../src/types';

describe('subtitle export helpers', () => {
  const sampleCues: Cue[] = [
    { id: 'c0', start: 0, end: 2.345, text: 'Hello world.', translation: '你好世界。' },
    { id: 'c1', start: 65.5, end: 3661.007, text: 'Second line.' },
  ];

  it('formats SRT and VTT timestamps accurately', () => {
    expect(formatSrtTimestamp(0)).toBe('00:00:00,000');
    expect(formatSrtTimestamp(3661.007)).toBe('01:01:01,007');
    expect(formatVttTimestamp(65.5)).toBe('00:01:05.500');
    expect(formatSrtTimestamp(-5)).toBe('00:00:00,000');
  });

  it('exports bilingual SRT and original-only SRT', () => {
    const bilingual = cuesToSrt(sampleCues);
    expect(bilingual).toContain('1\n00:00:00,000 --> 00:00:02,345\nHello world.\n你好世界。');
    expect(bilingual).toContain('2\n00:01:05,500 --> 01:01:01,007\nSecond line.');

    const originalOnly = cuesToSrt(sampleCues, { includeTranslation: false });
    expect(originalOnly).not.toContain('你好世界');
    expect(originalOnly).toContain('Hello world.');
  });

  it('exports WebVTT with header', () => {
    const vtt = cuesToVtt(sampleCues);
    expect(vtt.startsWith('WEBVTT\n\n')).toBe(true);
    expect(vtt).toContain('00:00:00.000 --> 00:00:02.345\nHello world.\n你好世界。');
  });

  it('sanitizes filenames safely', () => {
    expect(sanitizeDownloadFilename('My: Video / Test? *1*')).toBe('My Video Test 1');
    expect(sanitizeDownloadFilename('   ///   ', 'fallback')).toBe('fallback');
  });

  it('sanitizes strict file-system names', () => {
    expect(sanitizeFileSystemFilename('A#B^C[D]~E')).toBe('A B C D E');
    expect(sanitizeFileSystemFilename('CON')).toBe('_CON');
    expect(sanitizeFileSystemFilename('标题...')).toBe('标题');
    expect(sanitizeFileSystemFilename('   ', 'fallback')).toBe('fallback');
    const withJoiner = sanitizeFileSystemFilename('a\u200Db');
    expect(withJoiner.includes('\u200D')).toBe(false);
    const long = sanitizeFileSystemFilename('中'.repeat(100));
    expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(180);
  });
});
