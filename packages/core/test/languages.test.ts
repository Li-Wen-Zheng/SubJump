import { describe, expect, it } from 'vitest';
import { languageBase, languageMatches, normalizeLanguageCode } from '../src';

describe('语言码归一化', () => {
  it('去掉 B 站 ai- 前缀并统一大小写', () => {
    expect(normalizeLanguageCode('ai-en')).toBe('en');
    expect(normalizeLanguageCode('AI_ZH')).toBe('zh');
    expect(normalizeLanguageCode('EN-US')).toBe('en-us');
  });

  it('en 匹配 en / en-US / en-GB，但不匹配 ai 前缀以外的语言', () => {
    expect(languageMatches('en', 'en')).toBe(true);
    expect(languageMatches('en-US', 'en')).toBe(true);
    expect(languageMatches('ai-en', 'en')).toBe(true);
    expect(languageMatches('de', 'en')).toBe(false);
    expect(languageMatches('', 'en')).toBe(false);
  });

  it('主标签用于同语言判断', () => {
    expect(languageBase('zh-CN')).toBe('zh');
    expect(languageBase('ai-en')).toBe('en');
    expect(languageBase('en_US')).toBe('en');
  });
});
