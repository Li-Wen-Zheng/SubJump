/**
 * 语言码归一化：
 * - B 站 AI 轨道使用 ai-en / ai-zh 前缀
 * - 大小写与下划线差异
 */
export function normalizeLanguageCode(language: string): string {
  return language.trim().toLowerCase().replace(/^ai[-_]/, '');
}

/** 语言偏好匹配：en 可匹配 en-US / en-GB（归一化后）。 */
export function languageMatches(language: string, preferred: string): boolean {
  const a = normalizeLanguageCode(language);
  const b = normalizeLanguageCode(preferred);
  if (!a || !b) return false;
  return a === b || a.startsWith(`${b}-`) || a.startsWith(`${b}_`);
}

/** 语言主标签：zh-CN -> zh，ai-en -> en。 */
export function languageBase(language: string): string {
  return normalizeLanguageCode(language).split(/[-_]/)[0] ?? '';
}
