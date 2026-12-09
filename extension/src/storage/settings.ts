import { browser } from 'wxt/browser';
import {
  DEFAULT_SCROLL_EFFECT,
  SIDEBAR_SCROLL_EFFECTS,
  isDownloadQuality,
  normalizeScrollEffect,
  type DownloadQuality,
  type ScrollEffectOption,
  type SidebarScrollEffect,
  type TranslationEngineId,
} from '@subjump/core';

export {
  DEFAULT_SCROLL_EFFECT,
  SIDEBAR_SCROLL_EFFECTS,
  normalizeScrollEffect,
  type ScrollEffectOption,
  type SidebarScrollEffect,
};

export const SETTINGS_KEY = 'subjump.settings.v1';
export const TRANSLATION_CACHE_KEY = 'subjump.translationCache.v1';

export type ShortcutAction =
  | 'prev'
  | 'replay'
  | 'next'
  | 'autoPause'
  | 'loop'
  | 'rate05'
  | 'rate1'
  | 'rate15'
  | 'toggleOverlay'
  | 'toggleSidebar';

export type ShortcutMap = Record<ShortcutAction, string>;

export interface EngineConfigs {
  deepl: { apiKey: string; pro: boolean };
  openai: { apiKey: string; baseUrl: string; model: string };
  azure: { apiKey: string; region: string };
  libretranslate: { endpoint: string; apiKey: string };
  custom: {
    url: string;
    method: 'GET' | 'POST';
    headers: string;
    body: string;
    responsePath: string;
  };
}

export type OverlayBgMode = 'transparent' | 'frosted' | 'soft-pill' | 'gradient';
export type WordHighlightStyle = 'soft-tint' | 'underline';

export interface Settings {
  overlayEnabled: boolean;
  sidebarEnabled: boolean;
  sidebarWidth: number;
  sidebarFontSize: number;
  sidebarScrollEffect: SidebarScrollEffect;
  overlayFontSize: number;
  overlayBgMode: OverlayBgMode;
  overlayBgOpacity: number;
  overlayWordHighlight: WordHighlightStyle;
  overlayShowTranslation: boolean;
  overlayTranslationFirst: boolean;
  overlayBlurTranslation: boolean;
  mergeSentences: boolean;
  autoPauseEnabled: boolean;
  autoSkipAds: boolean;
  translationEnabled: boolean;
  targetLanguage: string;
  sourceLanguage: string;
  engine: TranslationEngineId;
  engineConfigs: EngineConfigs;
  shortcuts: ShortcutMap;
  rate15MigratedToV: boolean;
  scrollEffectMigratedToDeadzone: boolean;
  hoverDictEnabled: boolean;
  hoverDictAutoPause: boolean;
  hoverDictAutoPlay: boolean;
  phraseUnderlineEnabled: boolean;
  downloadQuality: DownloadQuality;
  theme: 'auto' | 'dark' | 'light';
}

export const SHORTCUT_ACTIONS: Array<{ action: ShortcutAction; label: string }> = [
  { action: 'prev', label: '上一句' },
  { action: 'replay', label: '重播本句' },
  { action: 'next', label: '下一句' },
  { action: 'autoPause', label: '句末自动暂停' },
  { action: 'loop', label: '单句循环' },
  { action: 'rate05', label: '0.5x' },
  { action: 'rate1', label: '1x' },
  { action: 'rate15', label: '1.5x' },
  { action: 'toggleOverlay', label: '字幕层开关' },
  { action: 'toggleSidebar', label: '侧栏开关' },
];

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  prev: 'KeyA',
  replay: 'KeyS',
  next: 'KeyD',
  autoPause: 'KeyQ',
  loop: 'KeyR',
  rate05: 'KeyZ',
  rate1: 'KeyX',
  rate15: 'KeyV',
  toggleOverlay: 'Alt+Shift+KeyS',
  toggleSidebar: 'Alt+Shift+KeyL',
};

export const DEFAULT_SETTINGS: Settings = {
  overlayEnabled: true,
  sidebarEnabled: true,
  sidebarWidth: 380,
  sidebarFontSize: 15,
  sidebarScrollEffect: DEFAULT_SCROLL_EFFECT,
  overlayFontSize: 22,
  overlayBgMode: 'transparent',
  overlayBgOpacity: 28,
  overlayWordHighlight: 'soft-tint',
  overlayShowTranslation: false,
  overlayTranslationFirst: false,
  overlayBlurTranslation: false,
  mergeSentences: true,
  autoPauseEnabled: true,
  autoSkipAds: true,
  translationEnabled: true,
  targetLanguage: 'zh-CN',
  sourceLanguage: 'en',
  engine: 'google',
  engineConfigs: {
    deepl: { apiKey: '', pro: false },
    openai: { apiKey: '', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    azure: { apiKey: '', region: '' },
    libretranslate: { endpoint: 'https://libretranslate.com', apiKey: '' },
    custom: {
      url: '',
      method: 'POST',
      headers: '{"Content-Type":"application/json"}',
      body: '{"text":"{{text}}","from":"{{from}}","to":"{{to}}"}',
      responsePath: 'data.translations[0].text',
    },
  },
  shortcuts: { ...DEFAULT_SHORTCUTS },
  rate15MigratedToV: true,
  scrollEffectMigratedToDeadzone: true,
  hoverDictEnabled: true,
  hoverDictAutoPause: true,
  hoverDictAutoPlay: true,
  phraseUnderlineEnabled: true,
  downloadQuality: 'auto',
  theme: 'auto',
};

export const TARGET_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'en', label: 'English' },
];

export const ENGINE_LABELS: Record<TranslationEngineId, string> = {
  google: 'Google（免费，默认）',
  'chrome-builtin': 'Chrome 内置翻译（本地）',
  deepl: 'DeepL',
  azure: 'Azure 翻译',
  openai: 'OpenAI 兼容接口',
  libretranslate: 'LibreTranslate',
  custom: '自定义 HTTP API',
};

function clampWidth(width: unknown): number {
  const value = typeof width === 'number' && Number.isFinite(width) ? width : DEFAULT_SETTINGS.sidebarWidth;
  return Math.min(600, Math.max(280, value));
}

function clampFontSize(size: unknown): number {
  const value =
    typeof size === 'number' && Number.isFinite(size) ? size : DEFAULT_SETTINGS.overlayFontSize;
  return Math.min(36, Math.max(14, Math.round(value)));
}

function clampSidebarFontSize(size: unknown): number {
  const value =
    typeof size === 'number' && Number.isFinite(size) ? size : DEFAULT_SETTINGS.sidebarFontSize;
  return Math.min(24, Math.max(12, Math.round(value)));
}

function clampOpacity(value: unknown): number {
  const num =
    typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_SETTINGS.overlayBgOpacity;
  return Math.min(85, Math.max(0, Math.round(num)));
}

function normalizeBgMode(mode: unknown): OverlayBgMode {
  if (mode === 'frosted' || mode === 'soft-pill' || mode === 'gradient') return mode;
  return 'transparent';
}

function normalizeSettings(raw: unknown): Settings {
  const rawObj = (raw && typeof raw === 'object'
    ? { ...(raw as Record<string, unknown>) }
    : {}) as Record<string, unknown>;
  delete rawObj.shortcutPreset;
  const input = rawObj as Partial<Settings>;
  const configs = (input.engineConfigs ?? {}) as Partial<EngineConfigs>;
  const storedShortcuts = (input.shortcuts ?? {}) as Partial<Record<string, unknown>>;
  const shortcuts = {} as ShortcutMap;
  for (const { action } of SHORTCUT_ACTIONS) {
    const value = storedShortcuts[action];
    shortcuts[action] =
      typeof value === 'string' && value ? value : DEFAULT_SHORTCUTS[action];
  }
  if (input.rate15MigratedToV !== true && shortcuts.rate15 === 'KeyC') {
    shortcuts.rate15 = DEFAULT_SHORTCUTS.rate15;
  }
  let sidebarScrollEffect = normalizeScrollEffect(input.sidebarScrollEffect);
  if (input.scrollEffectMigratedToDeadzone !== true && input.sidebarScrollEffect === 'cascade') {
    sidebarScrollEffect = DEFAULT_SCROLL_EFFECT;
  }
  const customConfig = { ...DEFAULT_SETTINGS.engineConfigs.custom, ...configs.custom };
  // 修复历史默认模板中 {{text}} 缺少引号导致非合法 JSON 的缺陷
  if (customConfig.body === '{"text":{{text}},"from":"{{from}}","to":"{{to}}"}') {
    customConfig.body = DEFAULT_SETTINGS.engineConfigs.custom.body;
  }
  const sourceLanguage =
    typeof input.sourceLanguage === 'string' && input.sourceLanguage.trim()
      ? input.sourceLanguage.trim()
      : DEFAULT_SETTINGS.sourceLanguage;
  const targetLanguage =
    typeof input.targetLanguage === 'string' && input.targetLanguage.trim()
      ? input.targetLanguage.trim()
      : DEFAULT_SETTINGS.targetLanguage;
  return {
    ...DEFAULT_SETTINGS,
    ...input,
    overlayEnabled: input.overlayEnabled !== false,
    sidebarEnabled: input.sidebarEnabled !== false,
    sidebarWidth: clampWidth(input.sidebarWidth),
    sidebarFontSize: clampSidebarFontSize(input.sidebarFontSize),
    sidebarScrollEffect,
    overlayFontSize: clampFontSize(input.overlayFontSize),
    overlayBgMode: normalizeBgMode(input.overlayBgMode),
    overlayBgOpacity: clampOpacity(input.overlayBgOpacity),
    overlayWordHighlight: input.overlayWordHighlight === 'underline' ? 'underline' : 'soft-tint',
    overlayShowTranslation: input.overlayShowTranslation === true,
    overlayTranslationFirst: input.overlayTranslationFirst === true,
    overlayBlurTranslation: input.overlayBlurTranslation === true,
    mergeSentences: input.mergeSentences !== false,
    autoPauseEnabled: input.autoPauseEnabled !== false,
    autoSkipAds: input.autoSkipAds !== false,
    translationEnabled: input.translationEnabled !== false,
    sourceLanguage,
    targetLanguage,
    hoverDictEnabled: input.hoverDictEnabled !== false,
    hoverDictAutoPause: input.hoverDictAutoPause !== false,
    hoverDictAutoPlay: input.hoverDictAutoPlay !== false,
    phraseUnderlineEnabled: input.phraseUnderlineEnabled !== false,
    downloadQuality: isDownloadQuality(input.downloadQuality)
      ? input.downloadQuality
      : DEFAULT_SETTINGS.downloadQuality,
    engine: (input.engine && input.engine in ENGINE_LABELS ? input.engine : DEFAULT_SETTINGS.engine) as TranslationEngineId,
    theme: input.theme === 'dark' || input.theme === 'light' ? input.theme : 'auto',
    shortcuts,
    rate15MigratedToV: true,
    scrollEffectMigratedToDeadzone: true,
    engineConfigs: {
      deepl: { ...DEFAULT_SETTINGS.engineConfigs.deepl, ...configs.deepl },
      openai: { ...DEFAULT_SETTINGS.engineConfigs.openai, ...configs.openai },
      azure: { ...DEFAULT_SETTINGS.engineConfigs.azure, ...configs.azure },
      libretranslate: {
        ...DEFAULT_SETTINGS.engineConfigs.libretranslate,
        ...configs.libretranslate,
      },
      custom: customConfig,
    },
  };
}

export async function loadSettings(): Promise<Settings> {
  try {
    const result = await browser.storage.local.get(SETTINGS_KEY);
    return normalizeSettings(result[SETTINGS_KEY]);
  } catch {
    return normalizeSettings(undefined);
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.local.set({ [SETTINGS_KEY]: normalizeSettings(settings) });
}

export async function patchSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings();
  const next = normalizeSettings({ ...current, ...patch });
  await browser.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

export function watchSettings(callback: (settings: Settings) => void): () => void {
  const listener = (
    changes: Record<string, { newValue?: unknown }>,
    areaName: string,
  ): void => {
    if (areaName !== 'local') return;
    const change = changes[SETTINGS_KEY];
    if (!change) return;
    callback(normalizeSettings(change.newValue));
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}

/** 返回当前生效的快捷键映射副本。 */
export function resolveShortcuts(settings: Settings): ShortcutMap {
  return { ...settings.shortcuts };
}

/** 把 KeyboardEvent.code + 修饰键转成绑定字符串。 */
export function eventToShortcut(event: KeyboardEvent): string | null {
  const code = event.code;
  if (!code || code === 'AltLeft' || code === 'AltRight' || code === 'ShiftLeft' || code === 'ShiftRight' || code === 'ControlLeft' || code === 'ControlRight' || code === 'MetaLeft' || code === 'MetaRight') {
    return null;
  }
  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Meta');
  parts.push(code);
  return parts.join('+');
}

export function shortcutToLabel(binding: string): string {
  return binding
    .replace(/\bKey([A-Z])/g, '$1')
    .replace(/\bDigit([0-9])/g, '$1')
    .replace('ArrowRight', '→')
    .replace('ArrowLeft', '←')
    .replace('ArrowUp', '↑')
    .replace('ArrowDown', '↓')
    .replace(/\+/g, ' + ');
}
