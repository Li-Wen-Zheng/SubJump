export function mapBuiltinLanguage(code: string): string {
  const normalized = code.toLowerCase();
  if (normalized.startsWith('zh-tw') || normalized.startsWith('zh-hant')) return 'zh-Hant';
  if (normalized.startsWith('zh')) return 'zh';
  return code.split('-')[0] ?? code;
}
