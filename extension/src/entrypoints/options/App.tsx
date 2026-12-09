import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { DOWNLOAD_QUALITY_OPTIONS, type DownloadQuality } from '@subjump/core';
import { browser } from 'wxt/browser';
import {
  pickExportFolder,
  queryDirectoryPermission,
  requestDirectoryPermission,
  supportsDirectoryPicker,
} from '@/shared/fs-access';
import { mapBuiltinLanguage } from '@/shared/languages';
import type { BackgroundRequest, BackgroundResponse, RemoteEngineId } from '@/shared/protocol';
import {
  clearExportFolderHandle,
  clearOfflineVideos,
  formatBytes,
  getExportFolderHandle,
  getOfflineStorageStats,
  saveExportFolderHandle,
  type OfflineStorageStats,
} from '@/storage/offline-videos';
import {
  DEFAULT_SHORTCUTS,
  ENGINE_LABELS,
  SHORTCUT_ACTIONS,
  SIDEBAR_SCROLL_EFFECTS,
  TARGET_LANGUAGES,
  TRANSLATION_CACHE_KEY,
  eventToShortcut,
  loadSettings,
  saveSettings,
  shortcutToLabel,
  type EngineConfigs,
  type OverlayBgMode,
  type Settings,
  type ShortcutAction,
  type WordHighlightStyle,
} from '@/storage/settings';
import { engineOrigin } from '@/translate/engines';
import {
  BG_MODE_OPTIONS,
  GlassSwitch,
  HIGHLIGHT_OPTIONS,
  SlidingSegmented,
  THEME_OPTIONS,
} from '@/ui/controls';
import { handleGlassPointerMove, rangePctStyle } from '@/ui/glass';
import { PAGE_STYLES } from '@/ui/page-styles';
import { useDocumentThemeSync } from '@/ui/theme';

type OptionsSection = 'playback' | 'visual' | 'translation' | 'shortcuts' | 'storage' | 'privacy';

interface TranslatorLike {
  translate(text: string): Promise<string>;
  destroy?(): void;
}

interface TranslatorConstructor {
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: EventTarget & { addEventListener(type: string, cb: (event: Event) => void): void }) => void;
  }): Promise<TranslatorLike>;
}

function getTranslatorConstructor(): TranslatorConstructor | null {
  return (window as unknown as { Translator?: TranslatorConstructor }).Translator ?? null;
}

const ORDER_OPTIONS = [
  ['original-first', '原文在上'],
  ['translation-first', '译文在上'],
] as const;

function SubtitlePreview({ settings }: { settings: Settings }) {
  const origNode = (
    <div
      className="pg-preview-orig"
      style={{ fontSize: `${Math.min(28, Math.max(14, settings.overlayFontSize))}px` }}
    >
      <span className="pg-preview-word-past">Learn </span>
      <span className="pg-preview-word-past">languages </span>
      <span className="pg-preview-word-active">faster</span>
      <span className="pg-preview-word-upcoming"> sentence by sentence.</span>
    </div>
  );

  const transNode = settings.overlayShowTranslation ? (
    <div
      className={`pg-preview-trans${settings.overlayBlurTranslation ? ' is-blurred' : ''}`}
      style={{ fontSize: `${Math.round(Math.min(28, Math.max(14, settings.overlayFontSize)) * 0.78)}px` }}
    >
      逐句精听，让语言学习更高效。
    </div>
  ) : null;

  return (
    <div className="pg-preview-stage">
      <span className="pg-preview-badge">实时预览 · {settings.overlayFontSize}px</span>
      <div
        className="pg-preview-box"
        data-bg={settings.overlayBgMode}
        data-hl={settings.overlayWordHighlight}
        style={{ '--pg-ov-opacity': (settings.overlayBgOpacity / 100).toFixed(2) } as CSSProperties}
      >
        {settings.overlayTranslationFirst ? (
          <>
            {transNode}
            {origNode}
          </>
        ) : (
          <>
            {origNode}
            {transNode}
          </>
        )}
      </div>
    </div>
  );
}

export function OptionsApp() {
  useDocumentThemeSync();
  const [section, setSection] = useState<OptionsSection>('playback');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState('');
  const [listening, setListening] = useState<ShortcutAction | null>(null);
  const [shortcutError, setShortcutError] = useState('');
  const [testState, setTestState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; text: string }>({
    kind: 'idle',
    text: '',
  });
  const [packState, setPackState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; text: string }>({
    kind: 'idle',
    text: '',
  });
  const [offlineStats, setOfflineStats] = useState<OfflineStorageStats | null>(null);
  const [exportFolder, setExportFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [folderPermission, setFolderPermission] = useState<PermissionState>('prompt');
  const [folderNotice, setFolderNotice] = useState('');

  useEffect(() => {
    void (async () => {
      const [loaded, stats, folder] = await Promise.all([
        loadSettings(),
        getOfflineStorageStats().catch(() => ({ count: 0, totalBytes: 0 })),
        getExportFolderHandle().catch(() => null),
      ]);
      setSettings(loaded);
      setOfflineStats(stats);
      if (folder) {
        setExportFolder(folder);
        setFolderPermission(await queryDirectoryPermission(folder));
      }
    })();
  }, []);

  const save = useCallback(async (): Promise<void> => {
    if (!settings) return;
    await saveSettings(settings);
    setDirty(false);
    setSaveState('已保存，所有视频页实时同步。');
  }, [settings]);

  // Ctrl+S / Cmd+S 快捷保存
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [save]);

  useEffect(() => {
    if (!listening || !settings) return;
    const handler = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'Escape') {
        setListening(null);
        return;
      }
      const binding = eventToShortcut(event);
      if (!binding) return;
      const duplicate = SHORTCUT_ACTIONS.find(
        (item) => item.action !== listening && settings.shortcuts[item.action] === binding,
      );
      if (duplicate) {
        setShortcutError(`「${duplicate.label}」已使用 ${shortcutToLabel(binding)}，请换一个按键。`);
        setListening(null);
        return;
      }
      setSettings((current) =>
        current
          ? { ...current, shortcuts: { ...current.shortcuts, [listening]: binding } }
          : current,
      );
      setDirty(true);
      setSaveState('');
      setShortcutError('');
      setListening(null);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [listening, settings]);

  const update = (patch: Partial<Settings>): void => {
    setSettings((current) => (current ? { ...current, ...patch } : current));
    setDirty(true);
    setSaveState('');
  };

  const updateConfig = <K extends keyof EngineConfigs>(
    key: K,
    patch: Partial<EngineConfigs[K]>,
  ): void => {
    setSettings((current) =>
      current
        ? {
            ...current,
            engineConfigs: {
              ...current.engineConfigs,
              [key]: { ...current.engineConfigs[key], ...patch },
            },
          }
        : current,
    );
    setDirty(true);
    setSaveState('');
  };

  const requestOriginPermission = async (engine: RemoteEngineId): Promise<boolean> => {
    if (!settings) return false;
    const origin = engineOrigin(engine, settings.engineConfigs);
    if (!origin) return true;
    const granted = await browser.permissions.contains({ origins: [origin] });
    if (granted) return true;
    return browser.permissions.request({ origins: [origin] });
  };

  const testTranslation = async (): Promise<void> => {
    if (!settings) return;
    setTestState({ kind: 'busy', text: '正在测试…' });
    try {
      if (settings.engine === 'chrome-builtin') {
        const ctor = getTranslatorConstructor();
        if (!ctor) {
          setTestState({ kind: 'error', text: '当前浏览器不支持内置翻译（需 Chrome 138+）' });
          return;
        }
        const translator = await ctor.create({
          sourceLanguage: mapBuiltinLanguage(settings.sourceLanguage),
          targetLanguage: mapBuiltinLanguage(settings.targetLanguage),
        });
        const text = await translator.translate('Hello, this is SubJump.');
        translator.destroy?.();
        setTestState({ kind: 'ok', text: `内置翻译可用：${text}` });
        return;
      }

      const remoteEngine = settings.engine as RemoteEngineId;
      const granted = await requestOriginPermission(remoteEngine);
      if (!granted) {
        setTestState({ kind: 'error', text: '未获得该翻译服务的访问权限，请重试并允许授权。' });
        return;
      }
      await saveSettings(settings);
      setDirty(false);
      const request: BackgroundRequest = {
        type: 'subjump:translate',
        engine: remoteEngine,
        texts: ['Hello, this is SubJump.'],
        source: settings.sourceLanguage,
        target: settings.targetLanguage,
      };
      const response = (await browser.runtime.sendMessage(request)) as BackgroundResponse | undefined;
      if (response?.ok) {
        setTestState({ kind: 'ok', text: `连接成功：${response.texts[0] ?? ''}` });
      } else {
        setTestState({ kind: 'error', text: response?.error ?? '翻译服务无响应' });
      }
    } catch (error) {
      setTestState({ kind: 'error', text: (error as Error).message });
    }
  };

  const downloadLanguagePack = async (): Promise<void> => {
    if (!settings) return;
    const ctor = getTranslatorConstructor();
    if (!ctor) {
      setPackState({ kind: 'error', text: '当前浏览器不支持内置翻译（需 Chrome 138+）' });
      return;
    }
    setPackState({ kind: 'busy', text: '正在准备语言包…' });
    try {
      const translator = await ctor.create({
        sourceLanguage: mapBuiltinLanguage(settings.sourceLanguage),
        targetLanguage: mapBuiltinLanguage(settings.targetLanguage),
        monitor: (monitor) => {
          monitor.addEventListener('downloadprogress', (event) => {
            const loaded = (event as unknown as { loaded?: number }).loaded ?? 0;
            setPackState({
              kind: 'busy',
              text: `正在下载语言包：${Math.round(loaded * 100)}%`,
            });
          });
        },
      });
      translator.destroy?.();
      setPackState({ kind: 'ok', text: '语言包已就绪，可将翻译引擎切换为 Chrome 内置。' });
    } catch (error) {
      setPackState({ kind: 'error', text: `语言包准备失败：${(error as Error).message}` });
    }
  };

  const clearTranslations = async (): Promise<void> => {
    if (!window.confirm('清除本地翻译缓存？')) return;
    await browser.storage.local.remove(TRANSLATION_CACHE_KEY);
    setSaveState('翻译缓存已清除。');
  };

  const openLibrary = (): void => {
    void browser.tabs.create({ url: browser.runtime.getURL('/library.html') });
  };

  const handlePickExportFolder = async (): Promise<void> => {
    try {
      const handle = await pickExportFolder();
      const permission = await requestDirectoryPermission(handle, 'readwrite');
      await saveExportFolderHandle(handle);
      setExportFolder(handle);
      setFolderPermission(permission);
      setFolderNotice(
        permission === 'granted'
          ? `已设置为：${handle.name}`
          : '已选择文件夹，但尚未获得写入权限，请点击「重新授权」。',
      );
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        setFolderNotice(
          '已取消选择。提示：Chrome 不允许直接选择「下载」「桌面」「文档」根目录，请先在里面新建子文件夹。',
        );
        return;
      }
      setFolderNotice(`选择文件夹失败：${(error as Error).message}`);
    }
  };

  const handleAuthorizeFolder = async (): Promise<void> => {
    if (!exportFolder) return;
    const permission = await requestDirectoryPermission(exportFolder, 'readwrite');
    setFolderPermission(permission);
    setFolderNotice(
      permission === 'granted' ? '已获得写入权限。' : '未获得写入权限，导出时会回退到默认下载目录。',
    );
  };

  const handleClearExportFolder = async (): Promise<void> => {
    await clearExportFolderHandle();
    setExportFolder(null);
    setFolderPermission('prompt');
    setFolderNotice('已清除导出文件夹。');
  };

  const clearAllOfflineVideos = async (): Promise<void> => {
    if (!window.confirm('清除全部已下载的离线视频与字幕缓存？此操作不可撤销。')) return;
    await clearOfflineVideos();
    setOfflineStats({ count: 0, totalBytes: 0 });
    setSaveState('本地离线视频已全部清除。');
  };

  const folderPermissionLabel =
    folderPermission === 'granted'
      ? '已授权写入'
      : folderPermission === 'denied'
        ? '权限被拒绝'
        : '需要重新授权';

  if (!settings) {
    return (
      <div className="pg pg-page">
        <style>{PAGE_STYLES}</style>
        <p>正在读取设置…</p>
      </div>
    );
  }

  const navItems: Array<{ id: OptionsSection; label: string; meta?: string }> = [
    { id: 'playback', label: '播放与字幕', meta: settings.targetLanguage },
    { id: 'visual', label: '视觉与词典', meta: `${settings.overlayFontSize}px` },
    { id: 'translation', label: '翻译引擎', meta: settings.translationEnabled ? settings.engine : '已关' },
    { id: 'shortcuts', label: '快捷键' },
    {
      id: 'storage',
      label: '离线与存储',
      meta: offlineStats ? `${offlineStats.count} 个` : undefined,
    },
    { id: 'privacy', label: '隐私与关于', meta: `v${browser.runtime.getManifest().version}` },
  ];

  return (
    <div
      className="pg"
      onPointerMove={(event) => handleGlassPointerMove(event, '.pg-btn, .pg-key')}
    >
      <style>{PAGE_STYLES}</style>
      <main className="pg-page">
        <header className="pg-header-bar">
          <div className="pg-brand">
            <div className="pg-logo">SJ</div>
            <div>
              <h1 className="pg-title">SubJump 设置</h1>
              <div className="pg-subtitle">字幕跳句 · 词级同步 · 双语对照 · Ctrl+S 快速保存</div>
            </div>
          </div>
          <div className="pg-row">
            {dirty ? <span className="pg-dirty-badge">未保存更改</span> : null}
            {saveState ? <span className="pg-note" style={{ marginTop: 0 }}>{saveState}</span> : null}
            <button
              type="button"
              className={`pg-btn primary${dirty ? ' is-dirty' : ''}`}
              onClick={() => void save()}
            >
              {dirty ? '保存更改' : '保存设置'}
            </button>
          </div>
        </header>

        <div className="pg-options-shell">
          <nav className="pg-nav" aria-label="设置分组">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`pg-nav-btn${section === item.id ? ' is-active' : ''}`}
                onClick={() => {
                  setListening(null);
                  setSection(item.id);
                }}
              >
                <span>{item.label}</span>
                {item.meta ? <span className="pg-nav-meta">{item.meta}</span> : null}
              </button>
            ))}
          </nav>

          <div className="pg-options-main">
            {section === 'playback' ? (
              <section className="pg-card">
                <h2>播放与字幕行为</h2>
                <p className="pg-card-desc">默认值会应用到新打开的视频页；页面内快捷键或侧栏浮层可随时切换。</p>

                <div className="pg-section-label">语言偏好</div>
                <div className="pg-grid" style={{ marginBottom: 14 }}>
                  <label className="pg-field">
                    <span>原文语言代码</span>
                    <input
                      type="text"
                      value={settings.sourceLanguage}
                      placeholder="en"
                      onChange={(event) => update({ sourceLanguage: event.target.value })}
                    />
                  </label>
                  <label className="pg-field">
                    <span>译文目标语言</span>
                    <select
                      value={settings.targetLanguage}
                      onChange={(event) => update({ targetLanguage: event.target.value })}
                    >
                      {TARGET_LANGUAGES.map((language) => (
                        <option key={language.code} value={language.code}>
                          {language.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="pg-section-label">默认开关</div>
                <div className="pg-toggle-list">
                  <GlassSwitch
                    variant="page"
                    label="默认显示视频内字幕层"
                    note="隐藏站点原生字幕，由 SubJump 在播放器底部统一渲染。"
                    checked={settings.overlayEnabled}
                    onChange={(value) => update({ overlayEnabled: value })}
                  />
                  <GlassSwitch
                    variant="page"
                    label="默认展开右侧字幕栏"
                    checked={settings.sidebarEnabled}
                    onChange={(value) => update({ sidebarEnabled: value })}
                  />
                  <GlassSwitch
                    variant="page"
                    label="默认开启句末自动暂停"
                    note="每播放完一句自动暂停，适合精听跟读。"
                    checked={settings.autoPauseEnabled}
                    onChange={(value) => update({ autoPauseEnabled: value })}
                  />
                  <GlassSwitch
                    variant="page"
                    label="智能合并断句（拼成完整句）"
                    note="把拆散的碎片字幕自动拼成完整句，翻译更通顺、跳句更自然。"
                    checked={settings.mergeSentences}
                    onChange={(value) => update({ mergeSentences: value })}
                  />
                  <GlassSwitch
                    variant="page"
                    label="自动跳过视频广告"
                    note="自动点击跳过按钮并静音加速不可跳过的贴片广告；关闭后保留原始播放。"
                    checked={settings.autoSkipAds}
                    onChange={(value) => update({ autoSkipAds: value })}
                  />
                </div>
              </section>
            ) : null}

            {section === 'visual' ? (
              <section className="pg-card">
                <h2>视觉排版与悬停词典</h2>
                <p className="pg-card-desc">调整实时预览效果，所有样式同时应用于在线视频页与离线视频库。</p>

                <SubtitlePreview settings={settings} />

                <div className="pg-section-label">主题与字号</div>
                <div className="pg-grid" style={{ marginBottom: 14 }}>
                  <div className="pg-field">
                    <span>界面主题</span>
                    <SlidingSegmented
                      prefix="pg"
                      fullWidth
                      options={THEME_OPTIONS}
                      value={settings.theme}
                      onChange={(theme) => update({ theme })}
                    />
                  </div>
                  <div className="pg-field">
                    <span>词级高亮样式</span>
                    <SlidingSegmented
                      prefix="pg"
                      fullWidth
                      options={HIGHLIGHT_OPTIONS}
                      value={settings.overlayWordHighlight}
                      onChange={(overlayWordHighlight: WordHighlightStyle) =>
                        update({ overlayWordHighlight })
                      }
                    />
                  </div>
                  <label className="pg-field">
                    <div className="pg-field-head">
                      <span>侧栏字幕字号</span>
                      <span className="pg-val-pill">{settings.sidebarFontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={24}
                      step={1}
                      value={settings.sidebarFontSize}
                      style={rangePctStyle(settings.sidebarFontSize, 12, 24)}
                      onChange={(event) => update({ sidebarFontSize: Number(event.target.value) })}
                    />
                  </label>
                  <label className="pg-field">
                    <div className="pg-field-head">
                      <span>视频内字幕字号</span>
                      <span className="pg-val-pill">{settings.overlayFontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={36}
                      step={1}
                      value={settings.overlayFontSize}
                      style={rangePctStyle(settings.overlayFontSize, 14, 36)}
                      onChange={(event) => update({ overlayFontSize: Number(event.target.value) })}
                    />
                  </label>
                </div>

                <div className="pg-section-label">侧栏滚动动效（60fps GPU 合成）</div>
                <div className="pg-effect-grid" role="radiogroup" aria-label="侧栏滚动动效">
                  {SIDEBAR_SCROLL_EFFECTS.map((opt) => {
                    const active = settings.sidebarScrollEffect === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`pg-effect-card${active ? ' is-active' : ''}`}
                        onClick={() => update({ sidebarScrollEffect: opt.value })}
                      >
                        <span className="pg-effect-card-title">
                          <span>{opt.label}</span>
                          {active ? <span>✓</span> : null}
                        </span>
                        <span className="pg-effect-card-desc">{opt.description}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="pg-section-label">视频内字幕背景与双语</div>
                <div className="pg-grid" style={{ marginBottom: 14 }}>
                  <div className="pg-field">
                    <span>字幕背景风格</span>
                    <SlidingSegmented
                      prefix="pg"
                      fullWidth
                      options={BG_MODE_OPTIONS}
                      value={settings.overlayBgMode}
                      onChange={(overlayBgMode: OverlayBgMode) => update({ overlayBgMode })}
                    />
                  </div>
                  <label className="pg-field">
                    <div className="pg-field-head">
                      <span>背景浓度</span>
                      <span className="pg-val-pill">{settings.overlayBgOpacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      step={1}
                      value={settings.overlayBgOpacity}
                      style={rangePctStyle(settings.overlayBgOpacity, 0, 85)}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        update({
                          overlayBgOpacity: next,
                          ...(settings.overlayBgMode === 'transparent' && next > 0
                            ? { overlayBgMode: 'frosted' }
                            : {}),
                        });
                      }}
                    />
                  </label>
                  <div className="pg-field">
                    <span>视频内双语顺序</span>
                    <SlidingSegmented
                      prefix="pg"
                      fullWidth
                      options={ORDER_OPTIONS}
                      value={settings.overlayTranslationFirst ? 'translation-first' : 'original-first'}
                      onChange={(order) =>
                        update({ overlayTranslationFirst: order === 'translation-first' })
                      }
                    />
                  </div>
                </div>

                <div className="pg-toggle-list" style={{ marginBottom: 14 }}>
                  <GlassSwitch
                    variant="page"
                    label="视频内显示译文"
                    note="开启后在播放器底部同步展示双语译文。"
                    checked={settings.overlayShowTranslation}
                    onChange={(value) => update({ overlayShowTranslation: value })}
                  />
                  <GlassSwitch
                    variant="page"
                    label="视频译文悬停显示（盲听练习）"
                    note="默认轻度模糊译文，鼠标移上去再揭晓。"
                    disabled={!settings.overlayShowTranslation}
                    checked={settings.overlayBlurTranslation}
                    onChange={(value) => update({ overlayBlurTranslation: value })}
                  />
                </div>

                <div className="pg-section-label">内置英汉词典（悬停查词）</div>
                <div className="pg-toggle-list">
                  <GlassSwitch
                    variant="page"
                    label="字幕悬停查词"
                    note="鼠标移动到视频或侧栏字幕的英文单词时，即时弹出离线释义卡片。"
                    checked={settings.hoverDictEnabled}
                    onChange={(value) => update({ hoverDictEnabled: value })}
                  />
                  <GlassSwitch
                    variant="page"
                    label="词组/固定搭配下划线"
                    note="自动在常用短语动词、固定搭配与日常复合词下显示虚线，悬停直接查词组释义。"
                    checked={settings.phraseUnderlineEnabled}
                    onChange={(value) => update({ phraseUnderlineEnabled: value })}
                  />
                  <GlassSwitch
                    variant="page"
                    label="悬停查词时自动暂停视频"
                    note="悬停单词自动暂停，移开鼠标后恢复播放。"
                    disabled={!settings.hoverDictEnabled}
                    checked={settings.hoverDictAutoPause}
                    onChange={(value) => update({ hoverDictAutoPause: value })}
                  />
                  <GlassSwitch
                    variant="page"
                    label="悬停查词自动发音"
                    note="弹出释义卡片时自动朗读当前单词。"
                    disabled={!settings.hoverDictEnabled}
                    checked={settings.hoverDictAutoPlay}
                    onChange={(value) => update({ hoverDictAutoPlay: value })}
                  />
                </div>
              </section>
            ) : null}

            {section === 'translation' ? (
              <section className="pg-card">
                <h2>翻译引擎</h2>
                <p className="pg-card-desc">
                  默认使用 Google 免费接口；字幕文本仅发送给你选择的翻译服务，API Key 只保存在本机。
                </p>

                <div className="pg-toggle-list" style={{ marginBottom: 14 }}>
                  <GlassSwitch
                    variant="page"
                    label="开启双语翻译"
                    note="在侧栏及视频内按需翻译字幕，支持本地缓存避免重复请求。"
                    checked={settings.translationEnabled}
                    onChange={(value) => update({ translationEnabled: value })}
                  />
                </div>

                <div className="pg-grid">
                  <label className="pg-field">
                    <span>翻译服务引擎</span>
                    <select
                      value={settings.engine}
                      onChange={(event) =>
                        update({ engine: event.target.value as Settings['engine'] })
                      }
                    >
                      {Object.entries(ENGINE_LABELS).map(([code, label]) => (
                        <option key={code} value={code}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {settings.engine === 'deepl' ? (
                  <div className="pg-grid" style={{ marginTop: 12 }}>
                    <label className="pg-field">
                      <span>DeepL API Key</span>
                      <input
                        type="password"
                        value={settings.engineConfigs.deepl.apiKey}
                        onChange={(event) => updateConfig('deepl', { apiKey: event.target.value })}
                      />
                    </label>
                    <div className="pg-toggle-list" style={{ alignSelf: 'end' }}>
                      <GlassSwitch
                        variant="page"
                        label="使用 DeepL Pro 端点"
                        checked={settings.engineConfigs.deepl.pro}
                        onChange={(checked) => updateConfig('deepl', { pro: checked })}
                      />
                    </div>
                  </div>
                ) : null}

                {settings.engine === 'openai' ? (
                  <div className="pg-grid" style={{ marginTop: 12 }}>
                    <label className="pg-field">
                      <span>API Key</span>
                      <input
                        type="password"
                        value={settings.engineConfigs.openai.apiKey}
                        onChange={(event) => updateConfig('openai', { apiKey: event.target.value })}
                      />
                    </label>
                    <label className="pg-field">
                      <span>Base URL</span>
                      <input
                        type="text"
                        value={settings.engineConfigs.openai.baseUrl}
                        onChange={(event) => updateConfig('openai', { baseUrl: event.target.value })}
                      />
                    </label>
                    <label className="pg-field">
                      <span>模型</span>
                      <input
                        type="text"
                        value={settings.engineConfigs.openai.model}
                        onChange={(event) => updateConfig('openai', { model: event.target.value })}
                      />
                    </label>
                  </div>
                ) : null}

                {settings.engine === 'azure' ? (
                  <div className="pg-grid" style={{ marginTop: 12 }}>
                    <label className="pg-field">
                      <span>Azure Key</span>
                      <input
                        type="password"
                        value={settings.engineConfigs.azure.apiKey}
                        onChange={(event) => updateConfig('azure', { apiKey: event.target.value })}
                      />
                    </label>
                    <label className="pg-field">
                      <span>区域（如 eastasia）</span>
                      <input
                        type="text"
                        value={settings.engineConfigs.azure.region}
                        onChange={(event) => updateConfig('azure', { region: event.target.value })}
                      />
                    </label>
                  </div>
                ) : null}

                {settings.engine === 'libretranslate' ? (
                  <div className="pg-grid" style={{ marginTop: 12 }}>
                    <label className="pg-field">
                      <span>服务地址</span>
                      <input
                        type="text"
                        value={settings.engineConfigs.libretranslate.endpoint}
                        onChange={(event) =>
                          updateConfig('libretranslate', { endpoint: event.target.value })
                        }
                      />
                    </label>
                    <label className="pg-field">
                      <span>API Key（可选）</span>
                      <input
                        type="password"
                        value={settings.engineConfigs.libretranslate.apiKey}
                        onChange={(event) =>
                          updateConfig('libretranslate', { apiKey: event.target.value })
                        }
                      />
                    </label>
                  </div>
                ) : null}

                {settings.engine === 'custom' ? (
                  <div style={{ marginTop: 12 }}>
                    <div className="pg-grid">
                      <label className="pg-field">
                        <span>请求 URL（支持 {'{{text}} {{from}} {{to}}'}）</span>
                        <input
                          type="text"
                          value={settings.engineConfigs.custom.url}
                          placeholder="https://example.com/translate?q={{text}}&to={{to}}"
                          onChange={(event) => updateConfig('custom', { url: event.target.value })}
                        />
                      </label>
                      <label className="pg-field">
                        <span>方法</span>
                        <select
                          value={settings.engineConfigs.custom.method}
                          onChange={(event) =>
                            updateConfig('custom', {
                              method: event.target.value === 'GET' ? 'GET' : 'POST',
                            })
                          }
                        >
                          <option value="GET">GET</option>
                          <option value="POST">POST</option>
                        </select>
                      </label>
                      <label className="pg-field">
                        <span>响应路径（如 data.translations[0].text）</span>
                        <input
                          type="text"
                          value={settings.engineConfigs.custom.responsePath}
                          onChange={(event) =>
                            updateConfig('custom', { responsePath: event.target.value })
                          }
                        />
                      </label>
                    </div>
                    <div className="pg-grid" style={{ marginTop: 12 }}>
                      <label className="pg-field">
                        <span>请求头（JSON）</span>
                        <textarea
                          value={settings.engineConfigs.custom.headers}
                          onChange={(event) => updateConfig('custom', { headers: event.target.value })}
                        />
                      </label>
                      <label className="pg-field">
                        <span>请求体模板（JSON）</span>
                        <textarea
                          value={settings.engineConfigs.custom.body}
                          onChange={(event) => updateConfig('custom', { body: event.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                ) : null}

                <div className="pg-actions">
                  <button
                    type="button"
                    className="pg-btn primary"
                    onClick={() => void testTranslation()}
                    disabled={testState.kind === 'busy'}
                  >
                    测试连接
                  </button>
                  {settings.engine === 'chrome-builtin' ? (
                    <button
                      type="button"
                      className="pg-btn"
                      onClick={() => void downloadLanguagePack()}
                      disabled={packState.kind === 'busy'}
                    >
                      检查 / 下载语言包
                    </button>
                  ) : null}
                  <button type="button" className="pg-btn" onClick={() => void clearTranslations()}>
                    清除翻译缓存
                  </button>
                </div>
                {testState.kind !== 'idle' ? (
                  <div className={`pg-status ${testState.kind === 'ok' ? 'ok' : testState.kind === 'error' ? 'error' : ''}`}>
                    {testState.text}
                  </div>
                ) : null}
                {packState.kind !== 'idle' ? (
                  <div className={`pg-status ${packState.kind === 'ok' ? 'ok' : packState.kind === 'error' ? 'error' : ''}`}>
                    {packState.text}
                  </div>
                ) : null}
                <div className="pg-note">
                  Chrome 内置翻译需 Chrome 138+；自定义 API 域名会在测试连接时按需申请访问权限。
                </div>
              </section>
            ) : null}

            {section === 'shortcuts' ? (
              <section className="pg-card">
                <h2>快捷键</h2>
                <p className="pg-card-desc">
                  点击右侧按键胶囊后按下新组合键；输入框及输入法组合态下自动避让。默认按键：A 上一句 / S 重播 / D 下一句 / Q 自动暂停 / R 循环 / Z X V 倍速（不占用 YouTube 原生字幕 C 键）。
                </p>

                <table className="pg-table" style={{ marginTop: 14 }}>
                  <tbody>
                    {SHORTCUT_ACTIONS.map((item) => (
                      <tr key={item.action}>
                        <td>{item.label}</td>
                        <td>
                          <button
                            type="button"
                            className={`pg-key${listening === item.action ? ' listening' : ''}`}
                            onClick={() => {
                              setShortcutError('');
                              setListening(item.action);
                            }}
                          >
                            {listening === item.action
                              ? '按下按键…'
                              : shortcutToLabel(settings.shortcuts[item.action])}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {shortcutError ? <div className="pg-warn">{shortcutError}</div> : null}
                <div className="pg-actions">
                  <button
                    type="button"
                    className="pg-btn"
                    onClick={() => update({ shortcuts: { ...DEFAULT_SHORTCUTS } })}
                  >
                    恢复默认按键
                  </button>
                </div>
              </section>
            ) : null}

            {section === 'storage' ? (
              <section className="pg-card">
                <h2>离线视频与本地存储</h2>
                <p className="pg-card-desc">
                  下载的视频与字幕全部存在浏览器本地 IndexedDB 中，断网也能在离线库中逐句跳转与查词。
                </p>

                <div className="pg-stat-strip">
                  <div className="pg-stat-box">
                    <div className="pg-stat-label">已存离线视频</div>
                    <div className="pg-stat-val">
                      {offlineStats === null ? '…' : `${offlineStats.count} 个`}
                    </div>
                  </div>
                  <div className="pg-stat-box">
                    <div className="pg-stat-label">本地占用空间</div>
                    <div className="pg-stat-val">
                      {offlineStats === null ? '…' : formatBytes(offlineStats.totalBytes)}
                    </div>
                  </div>
                  <div className="pg-stat-box">
                    <div className="pg-stat-label">默认导出目录</div>
                    <div className="pg-stat-val" style={{ fontSize: 13.5, marginTop: 6 }}>
                      {exportFolder ? `${exportFolder.name}（${folderPermissionLabel}）` : '浏览器默认下载'}
                    </div>
                  </div>
                </div>

                <div className="pg-grid">
                  <label className="pg-field">
                    <span>视频下载分辨率</span>
                    <select
                      value={settings.downloadQuality}
                      onChange={(event) =>
                        update({ downloadQuality: event.target.value as DownloadQuality })
                      }
                    >
                      {DOWNLOAD_QUALITY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="pg-field">
                    <span>本地导出文件夹（可选）</span>
                    <div className="pg-row" style={{ marginTop: 2 }}>
                      <button
                        type="button"
                        className="pg-btn"
                        onClick={() => void handlePickExportFolder()}
                        disabled={!supportsDirectoryPicker()}
                      >
                        {exportFolder ? '更换文件夹' : '选择文件夹'}
                      </button>
                      {exportFolder && folderPermission !== 'granted' ? (
                        <button
                          type="button"
                          className="pg-btn"
                          onClick={() => void handleAuthorizeFolder()}
                        >
                          重新授权
                        </button>
                      ) : null}
                      {exportFolder ? (
                        <button
                          type="button"
                          className="pg-btn"
                          onClick={() => void handleClearExportFolder()}
                        >
                          清除
                        </button>
                      ) : null}
                    </div>
                    <div className="pg-note">
                      在离线库点击「导出」时直接写入该文件夹；重启浏览器后按需点「重新授权」。
                    </div>
                  </div>
                </div>
                {folderNotice ? <div className="pg-status">{folderNotice}</div> : null}

                <div className="pg-actions">
                  <button type="button" className="pg-btn primary" onClick={openLibrary}>
                    打开离线视频库
                  </button>
                  <button
                    type="button"
                    className="pg-btn danger"
                    disabled={!offlineStats || offlineStats.count === 0}
                    onClick={() => void clearAllOfflineVideos()}
                  >
                    清除全部离线视频
                  </button>
                </div>
              </section>
            ) : null}

            {section === 'privacy' ? (
              <section className="pg-card">
                <h2>隐私与关于</h2>
                <p className="pg-card-desc">
                  SubJump 是纯本地运行的浏览器扩展，没有自有后端服务器与账号体系。
                </p>
                <div className="pg-toggle-list">
                  <div className="pg-toggle-row" style={{ cursor: 'default' }}>
                    <span className="pg-toggle-copy">
                      <span className="pg-toggle-label">字幕与词典数据</span>
                      <span className="pg-toggle-note">
                        仅在本地解析当前视频字幕，内置英汉词典完全离线运行。
                      </span>
                    </span>
                  </div>
                  <div className="pg-toggle-row" style={{ cursor: 'default' }}>
                    <span className="pg-toggle-copy">
                      <span className="pg-toggle-label">翻译与 API Key</span>
                      <span className="pg-toggle-note">
                        仅在开启双语翻译时将文本发送给你选择的引擎（默认 Google），Key 仅存本地浏览器存储。
                      </span>
                    </span>
                  </div>
                  <div className="pg-toggle-row" style={{ cursor: 'default' }}>
                    <span className="pg-toggle-copy">
                      <span className="pg-toggle-label">离线视频缓存</span>
                      <span className="pg-toggle-note">
                        所有视频与字幕均存放在本机 IndexedDB，随时可在「离线与存储」一键清除。
                      </span>
                    </span>
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        </div>

        <footer className="pg-footer">
          SubJump v{browser.runtime.getManifest().version} · 非 Google / YouTube 官方产品 · 仅处理当前页面已加载的字幕
        </footer>
      </main>
    </div>
  );
}
