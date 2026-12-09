import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { md5 } from '../src';

describe('md5', () => {
  it.each([
    '',
    'abc',
    'The quick brown fox jumps over the lazy dog',
    '字幕跳句 SubJump 2026',
    'a'.repeat(1000),
  ])('与 node:crypto 一致：%s', (input) => {
    const expected = createHash('md5').update(input, 'utf8').digest('hex');
    expect(md5(input)).toBe(expected);
  });
});
