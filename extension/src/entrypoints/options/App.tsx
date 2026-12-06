import { useEffect, useMemo, useState } from 'react';
import { DOWNLOAD_QUALITY_OPTIONS, type DownloadQuality } from '@subjump/core';
import { browser } from 'wxt/browser';
import { engineOrigin } from '@/translate/engines';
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
  pickExportFolder,
  queryDirectoryPermission,
  requestDirectoryPermission,
  supportsDirectoryPicker,
} from '@/shared/fs-access';
import {
  DEFAULT_SHORTCUTS,
  ENGINE_LABELS,
  SHORTCUT_ACTIONS,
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
import { mapBuiltinLanguage } from '@/shared/languages';
import type { BackgroundRequest, BackgroundResponse, RemoteEngineId } from '@/shared/protocol';
import { PAGE_STYLES } from '@/ui/page-styles';
import { handleGlassPointerMove, rangePctStyle } from '@/ui/glass';
import { useDocumentThemeSync } from '@/ui/theme';

interface TranslatorLike {
  translate(text: string): Promise<string>;
  destroy?(): void;
}

interface TranslatorConstructor {
  availability?(options: {
    sourceLanguage: string;
    targetLanguage: string;
  }): Promise<string>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: EventTarget & { addEventListener(type: string, cb: (event: Event) => void): void }) => void;
  }): Promise<TranslatorLike>;
}

function getTranslatorConstructor(): TranslatorConstructor | null {
  const candidate = (window as unknown as { Translator?: TranslatorConstructor }).Translator;
  return candidate ?? null;
}

function Check({
  label,
  checked,
  onChange,
  note,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  note?: string;
}) {
  return (
    <div>
      <label className="pg-check">
        <input
          className="pg-switch-input"
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="pg-switch" aria-hidden="true">
          <span className="pg-switch-thumb" />
        </span>
        <span>{label}</span>
      </label>
      {note ? <div className="pg-note">{note}</div> : null}
    </div>
  );
}

export function OptionsApp() {
  useDocumentThemeSync();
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
          ? {
              ...current,
              shortcuts: { ...current.shortcuts, [listening]: binding },
            }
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

  const save = async (): Promise<void> => {
    if (!settings) return;
    await saveSettings(settings);
    setDirty(false);
    setSaveState('已保存，视频页设置已同步更新。');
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
      // create() 必须在用户手势中直接调用，才能触发语言包下载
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
          '已取消选择。提示：Chrome 不允许直接选择「下载」「桌面」「文档」根目录，请先在里面新建一个子文件夹再选。',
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
      permission === 'granted' ? '已获得写入权限。' : '未获得写入权限，导出时会回退到浏览器默认下载目录。',
    );
  };

  const handleClearExportFolder = async (): Promise<void> => {
    await clearExportFolderHandle();
    setExportFolder(null);
    setFolderPermission('prompt');
    setFolderNotice('已清除导出文件夹。');
  };

  const folderPermissionLabel =
    folderPermission === 'granted'
      ? '已授权写入'
      : folderPermission === 'denied'
        ? '权限被拒绝'
        : '需要重新授权';

  const clearAllOfflineVideos = async (): Promise<void> => {
    if (!window.confirm('清除全部已下载的离线视频与字幕缓存？此操作不可撤销。')) return;
    await clearOfflineVideos();
    setOfflineStats({ count: 0, totalBytes: 0 });
    setSaveState('本地离线视频已全部清除。');
  };

  const shortcutHint = useMemo(() => {
    if (!settings) return '';
    if (settings.shortcutPreset === 'bilibili-safe') {
      return 'B 站安全预设：下一句默认 Alt+→，不占用弹幕 D 键；1.5x 倍速默认 V 键，不占用 YouTube 原生字幕 C 键。';
    }
    return 'LR 兼容预设：A 上一句 / S 重播 / D 下一句 / Q 自动暂停 / R 循环 / Z X V 倍速。';
  }, [settings]);

  if (!settings) {
    return (
      <div className="pg pg-page">
        <style>{PAGE_STYLES}</style>
        <p>正在读取设置…</p>
      </div>
    );
  }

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
              <div className="pg-subtitle">字幕跳句 · 词级同步 · 双语对照</div>
            </div>
          </div>
          <div className="pg-row">
            {dirty ? <span className="pg-dirty-badge">有未保存更改</span> : null}
            {saveState ? <span className="pg-note" style={{ marginTop: 0 }}>{saveState}</span> : null}
            <button className={`pg-btn primary${dirty ? ' is-dirty' : ''}`} onClick={() => void save()}>
              {dirty ? '保存更改' : '保存设置'}
            </button>
          </div>
        </header>

        <section className="pg-card">
          <h2>播放与字幕</h2>
          <p className="pg-card-desc">默认值会应用到新打开的视频页；页面内快捷键可随时切换开关。</p>
          <div className="pg-grid">
            <Check
              label="默认显示视频上的字幕层"
              checked={settings.overlayEnabled}
              onChange={(value) => update({ overlayEnabled: value })}
            />
            <Check
              label="默认显示右侧字幕栏"
              checked={settings.sidebarEnabled}
              onChange={(value) => update({ sidebarEnabled: value })}
            />
            <Check
              label="默认开启句末自动暂停"
              checked={settings.autoPauseEnabled}
              onChange={(value) => update({ autoPauseEnabled: value })}
            />
            <Check
              label="自动跳过视频广告"
              checked={settings.autoSkipAds}
              onChange={(value) => update({ autoSkipAds: value })}
              note="自动点击跳过按钮并静音加速不可跳过的贴片广告；关闭后保留原始广告播放。"
            />
            <Check
              label="智能合并断句（拼成完整句）"
              checked={settings.mergeSentences}
              onChange={(value) => update({ mergeSentences: value })}
              note="把字幕层被拆成多条的同一句话自动拼成一句，译文与跳句更完整；关闭后恢复原始分段。"
            />
            <label className="pg-field">
              <span>原文语言偏好</span>
              <input
                type="text"
                value={settings.sourceLanguage}
                placeholder="en"
                onChange={(event) => update({ sourceLanguage: event.target.value.trim() || 'en' })}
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
            <label className="pg-field">
              <span>侧栏主题外观</span>
              <select
                value={settings.theme}
                onChange={(event) =>
                  update({ theme: event.target.value as Settings['theme'] })
                }
              >
                <option value="auto">跟随系统（推荐）</option>
                <option value="light">浅色</option>
                <option value="dark">深色</option>
              </select>
            </label>
            <label className="pg-field">
              <span>侧栏字幕字号：{settings.sidebarFontSize}px</span>
              <input
                type="range"
                min={12}
                max={24}
                step={1}
                value={settings.sidebarFontSize}
                style={rangePctStyle(settings.sidebarFontSize, 12, 24)}
                onChange={(event) =>
                  update({ sidebarFontSize: Number(event.target.value) })
                }
              />
            </label>
            <label className="pg-field">
              <span>视频内字幕字号：{settings.overlayFontSize}px</span>
              <input
                type="range"
                min={14}
                max={36}
                step={1}
                value={settings.overlayFontSize}
                style={rangePctStyle(settings.overlayFontSize, 14, 36)}
                onChange={(event) =>
                  update({ overlayFontSize: Number(event.target.value) })
                }
              />
            </label>
            <label className="pg-field">
              <span>视频字幕背景风格</span>
              <select
                value={settings.overlayBgMode}
                onChange={(event) =>
                  update({ overlayBgMode: event.target.value as OverlayBgMode })
                }
              >
                <option value="transparent">纯透明描边（不遮挡画面）</option>
                <option value="frosted">轻磨砂玻璃</option>
                <option value="soft-pill">柔暗微底</option>
                <option value="gradient">渐隐底带</option>
              </select>
            </label>
            <label className="pg-field">
              <span>字幕背景浓度：{settings.overlayBgOpacity}%</span>
              <input
                type="range"
                min={0}
                max={85}
                step={1}
                value={settings.overlayBgOpacity}
                style={rangePctStyle(settings.overlayBgOpacity, 0, 85)}
                onChange={(event) =>
                  update({ overlayBgOpacity: Number(event.target.value) })
                }
              />
            </label>
            <label className="pg-field">
              <span>词级高亮样式</span>
              <select
                value={settings.overlayWordHighlight}
                onChange={(event) =>
                  update({ overlayWordHighlight: event.target.value as WordHighlightStyle })
                }
              >
                <option value="soft-tint">柔蓝底块</option>
                <option value="underline">蓝线底标</option>
              </select>
            </label>
            <Check
              label="视频内显示译文"
              checked={settings.overlayShowTranslation}
              onChange={(value) => update({ overlayShowTranslation: value })}
              note="译文可在原文上方或下方显示；译文只从侧栏翻译结果读取。"
            />
            <Check
              label="视频译文悬停显示（练听力）"
              checked={settings.overlayBlurTranslation}
              onChange={(value) => update({ overlayBlurTranslation: value })}
              note="开启后视频内译文默认轻度模糊，鼠标移上去再看。"
            />
            <label className="pg-field">
              <span>视频内双语顺序</span>
              <select
                value={settings.overlayTranslationFirst ? 'translation-first' : 'original-first'}
                disabled={!settings.overlayShowTranslation}
                onChange={(event) =>
                  update({ overlayTranslationFirst: event.target.value === 'translation-first' })
                }
              >
                <option value="original-first">原文在上 · 译文在下</option>
                <option value="translation-first">译文在上 · 原文在下</option>
              </select>
            </label>
            <Check
              label="字幕悬停查词（内置英汉词典）"
              checked={settings.hoverDictEnabled}
              onChange={(value) => update({ hoverDictEnabled: value })}
              note="鼠标移动到视频或侧栏字幕上的英文单词时弹出释义卡片，配色跟随系统主题。"
            />
            <Check
              label="悬停查词时自动暂停视频"
              checked={settings.hoverDictAutoPause}
              onChange={(value) => update({ hoverDictAutoPause: value })}
              note="悬停单词时自动暂停播放，鼠标移开后自动继续播放。"
            />
            <Check
              label="悬停查词自动发音"
              checked={settings.hoverDictAutoPlay}
              onChange={(value) => update({ hoverDictAutoPlay: value })}
              note="弹出单词释义后自动朗读该单词。"
            />
          </div>
        </section>

        <section className="pg-card">
          <h2>翻译</h2>
          <p className="pg-card-desc">
            默认 Google 免费接口；字幕文本只发送给你选择的翻译服务，Key 仅保存在本机。
          </p>
          <div className="pg-grid">
            <Check
              label="开启双语翻译"
              checked={settings.translationEnabled}
              onChange={(value) => update({ translationEnabled: value })}
            />
            <label className="pg-field">
              <span>翻译引擎</span>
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
              <div style={{ alignSelf: 'end', paddingBottom: 8 }}>
                <Check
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
            <button className="pg-btn" onClick={() => void testTranslation()} disabled={testState.kind === 'busy'}>
              测试连接
            </button>
            {settings.engine === 'chrome-builtin' ? (
              <button
                className="pg-btn"
                onClick={() => void downloadLanguagePack()}
                disabled={packState.kind === 'busy'}
              >
                检查 / 下载语言包
              </button>
            ) : null}
            <button className="pg-btn" onClick={() => void clearTranslations()}>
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
            内置翻译需 Chrome 138+ / Edge 支持；语言包下载必须由本页按钮触发。自定义 API 的请求域名会在测试时按需申请权限。
          </div>
        </section>

        <section className="pg-card">
          <h2>快捷键</h2>
          <p className="pg-card-desc">点击按键后按下新组合键；输入框与输入法组合态下不会拦截。</p>
          <div className="pg-grid">
            <label className="pg-field">
              <span>预设</span>
              <select
                value={settings.shortcutPreset}
                onChange={(event) =>
                  update({
                    shortcutPreset:
                      event.target.value === 'lr' ? 'lr' : 'bilibili-safe',
                  })
                }
              >
                <option value="bilibili-safe">B 站安全（下一句 Alt+→）</option>
                <option value="lr">LR 兼容（A/S/D/Q/R）</option>
              </select>
            </label>
            <div className="pg-note" style={{ alignSelf: 'end', paddingBottom: 6 }}>
              {shortcutHint}
            </div>
          </div>

          <table className="pg-table" style={{ marginTop: 12 }}>
            <tbody>
              {SHORTCUT_ACTIONS.map((item) => (
                <tr key={item.action}>
                  <td>{item.label}</td>
                  <td>
                    <button
                      className={`pg-key${listening === item.action ? ' listening' : ''}`}
                      onClick={() => {
                        setShortcutError('');
                        setListening(item.action);
                      }}
                    >
                      {listening === item.action ? '按下按键…' : shortcutToLabel(settings.shortcuts[item.action])}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shortcutError ? <div className="pg-warn">{shortcutError}</div> : null}
          <div className="pg-actions">
            <button
              className="pg-btn"
              onClick={() => update({ shortcuts: { ...DEFAULT_SHORTCUTS } })}
            >
              恢复默认按键
            </button>
            <span className="pg-note">B 站安全预设仅在「下一句」仍为默认 D 时自动改为 Alt+→。</span>
          </div>
        </section>

        <section className="pg-card">
          <h2>离线视频与本地存储</h2>
          <p className="pg-card-desc">
            下载的视频与字幕全部存储在浏览器本地 IndexedDB 中，断网情况下也能在插件离线库中浏览与逐句跳转播放。
          </p>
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
              <span>导出文件夹（可选）</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="pg-note" style={{ marginTop: 0 }}>
                  {exportFolder
                    ? `${exportFolder.name}（${folderPermissionLabel}）`
                    : '未设置，导出时使用浏览器默认下载目录'}
                </span>
                <button
                  className="pg-btn"
                  onClick={() => void handlePickExportFolder()}
                  disabled={!supportsDirectoryPicker()}
                >
                  {exportFolder ? '重新选择' : '选择文件夹'}
                </button>
                {exportFolder && folderPermission !== 'granted' ? (
                  <button className="pg-btn" onClick={() => void handleAuthorizeFolder()}>
                    重新授权
                  </button>
                ) : null}
                {exportFolder ? (
                  <button className="pg-btn" onClick={() => void handleClearExportFolder()}>
                    清除
                  </button>
                ) : null}
              </div>
              <div className="pg-note">
                下载的视频仍只保存在离线库；这里设置的文件夹用于在离线库点击「导出」时直接写入，不会额外复制一份下载。
                浏览器重启后如提示未授权，点击「重新授权」即可。
              </div>
            </div>
          </div>
          {folderNotice ? <div className="pg-status">{folderNotice}</div> : null}
          <div className="pg-note" style={{ marginTop: 0 }}>
            离线视频：{offlineStats === null ? '读取中…' : `${offlineStats.count} 个（共 ${formatBytes(offlineStats.totalBytes)}）`}
          </div>
          <div className="pg-actions">
            <button className="pg-btn primary" onClick={openLibrary}>
              打开离线视频库
            </button>
            <button
              className="pg-btn danger"
              disabled={!offlineStats || offlineStats.count === 0}
              onClick={() => void clearAllOfflineVideos()}
            >
              清除全部离线视频
            </button>
          </div>
        </section>

        <section className="pg-card">
          <h2>隐私说明</h2>
          <p className="pg-card-desc" style={{ marginBottom: 0 }}>
            SubJump 没有自有服务器与账号系统。字幕文本仅用于本地显示；开启翻译时，文本会发送给你在设置中选择的翻译服务（默认 Google）。
            API Key 仅保存在本机浏览器存储中，不写入日志。离线视频与字幕保存在本机，可随时在设置页清除。
          </p>
        </section>

        <footer className="pg-footer">
          SubJump v{browser.runtime.getManifest().version} · 非 Google / 哔哩哔哩官方产品 · 仅处理当前页面已加载的字幕
        </footer>
      </main>
    </div>
  );
}
