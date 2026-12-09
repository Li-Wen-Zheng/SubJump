# 0013 · 默认侧栏滚动动效切换为「舒适区静稳跟随」与全仓深度排错、性能优化及冗余代码清理

- **状态**：已解决
- **日期**：2026-12-09
- **相关文件**：
  - 核心引擎与测试：[packages/core/src/scroll-motion.ts](../../packages/core/src/scroll-motion.ts)、[packages/core/src/translate/cache.ts](../../packages/core/src/translate/cache.ts)、[packages/core/src/parsers/youtube.ts](../../packages/core/src/parsers/youtube.ts)、[packages/core/src/cues.ts](../../packages/core/src/cues.ts)、[packages/core/src/md5.ts](../../packages/core/src/md5.ts)、[packages/core/src/export/subtitles.ts](../../packages/core/src/export/subtitles.ts)、[packages/core/test/scroll-motion.test.ts](../../packages/core/test/scroll-motion.test.ts)、[packages/core/test/parsers.test.ts](../../packages/core/test/parsers.test.ts)、[packages/core/test/translate.test.ts](../../packages/core/test/translate.test.ts)
  - 运行时与后台：[extension/src/entrypoints/background.ts](../../extension/src/entrypoints/background.ts)、[extension/src/entrypoints/youtube-main.content.ts](../../extension/src/entrypoints/youtube-main.content.ts)、[extension/src/content/controller.ts](../../extension/src/content/controller.ts)、[extension/src/content/youtube-state.ts](../../extension/src/content/youtube-state.ts)、[extension/src/player/adapter.ts](../../extension/src/player/adapter.ts)、[extension/src/media/video-downloader.ts](../../extension/src/media/video-downloader.ts)、[extension/src/media/folder-export.ts](../../extension/src/media/folder-export.ts)、[extension/src/translate/engines.ts](../../extension/src/translate/engines.ts)、[extension/src/dict/service.ts](../../extension/src/dict/service.ts)、[extension/src/main/rpc.ts](../../extension/src/main/rpc.ts)
  - 存储与协议：[extension/src/storage/settings.ts](../../extension/src/storage/settings.ts)、[extension/src/storage/offline-videos.ts](../../extension/src/storage/offline-videos.ts)、[extension/src/shared/protocol.ts](../../extension/src/shared/protocol.ts)
  - UI 与页面：[extension/src/ui/mount.tsx](../../extension/src/ui/mount.tsx)、[extension/src/ui/layout.ts](../../extension/src/ui/layout.ts)、[extension/src/ui/scroll-motion.ts](../../extension/src/ui/scroll-motion.ts)、[extension/src/ui/state.ts](../../extension/src/ui/state.ts)、[extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)、[extension/src/ui/DictHoverCard.tsx](../../extension/src/ui/DictHoverCard.tsx)、[extension/src/ui/controls.tsx](../../extension/src/ui/controls.tsx)、[extension/src/ui/SettingsPopover.tsx](../../extension/src/ui/SettingsPopover.tsx)、[extension/src/entrypoints/options/App.tsx](../../extension/src/entrypoints/options/App.tsx)、[extension/src/entrypoints/library/App.tsx](../../extension/src/entrypoints/library/App.tsx)、[extension/src/entrypoints/library/LibraryPlayer.tsx](../../extension/src/entrypoints/library/LibraryPlayer.tsx)
  - 文档与配置：[docs/guide/ui-and-pages.md](../guide/ui-and-pages.md)、[package.json](../../package.json)
- **相关 ADR / 决策记录**：[0011-sidebar-60fps-gpu-scroll-effects.md](./0011-sidebar-60fps-gpu-scroll-effects.md)、[0009-remove-bilibili-keep-youtube.md](./0009-remove-bilibili-keep-youtube.md)、[0007-ui-layout-perf-and-modular-agents-docs.md](./0007-ui-layout-perf-and-modular-agents-docs.md)

---

## 1. 问题提出

用户明确提出两项要求：
1. 将「舒适区稳」（`deadzone` / 舒适区静稳跟随）设为 SubJump 的默认侧栏滚动特效；
2. 对整体项目做一次彻底的全仓审查，在**保证功能 100% 完整**的前提下，系统排查潜藏 BUG、消除运行时性能瓶颈并移除冗余/死代码。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 默认动效切换与旧配置兼容 | 仅修改 `DEFAULT_SCROLL_EFFECT = 'deadzone'`，不处理存量存储 | `background.ts` 在安装/更新时会回写 `subjump.settings.v1`，存量用户本地已落盘旧默认值 `'cascade'`，刷新扩展后不会自动切到新默认 | 沿用 `rate15MigratedToV` 的幂等迁移模式，新增 `scrollEffectMigratedToDeadzone` 一次性迁移标志：将旧默认 `'cascade'` 升级为 `'deadzone'`，保留已选择其他动效或迁移后主动切换为 `'cascade'` 的用户偏好 |
| 译文就地更新与 `React.memo` 隔离冲突 | 每次译文到达都浅拷贝整份 `state.cues` 数组 | `Sidebar` 依赖 `prevCuesRef !== state.cues` 递增 `cuesEpoch`，替换数组引用会重置虚拟列表键与滚动引擎 epoch，导致跳动 | 保持 `state.cues` 引用稳定；在 `SubjumpUiState` 引入 `translationRevision`（按批次微任务合并），并将 `cue.translation` / `cue.translating` 作为原始 prop 显式透传给 `CueRow`，兼得「译文实时刷新」与「60fps 跳词零额外重渲」 |
| 播放器轮询与 DOM 监听优化 | 保持全局常驻 60fps `rAF` 与 `#movie_player` 全子树 `MutationObserver` | 视频暂停、首页或无字幕态仍空转主线程；YouTube 进度条与字幕高亮高频触发回调并执行 10 次全页选择器查询 | 改为播放态按需驱动 `rAF`（暂停/空闲 0% CPU，并在 `syncYouTubePlayerState` 兜底检测 `<video>` 替换）；`MutationObserver` 精确拆分监听 `#movie_player` 自身 `class` 与 `.ytp-subtitles-button` 属性 |
| 译文缓存持久化与大流分块缓冲 | 维持每次 `cache.set()` 全量复制 5000 条对象与每次分片拼接 `new Uint8Array` | 批量翻译 300 句可制造 300 万次对象属性拷贝，且正序截断 2MB 会误删最新译文；大视频下载分块存在 $O(N^2)$ 内存拷贝 | `TranslationCache` 新增 `onDirty` + 逆序保鲜 `exportRecentEntries()`（仅在防抖落盘时导出一次）；SW 与 Content 下载端均改用固定 512KB 复写缓冲区 |

---

## 3. 排查与研究过程

通读 `packages/core`、`packages/contract`、`extension/src` 全部源码及测试脚本，通过静态导出扫描与逐模块链路追踪，定位出 **16 项真实缺陷**、**13 项显著性能瓶颈**与 **9 处冗余/死代码**：

### 3.1 排查出的关键 BUG
1. **侧栏译文更新被 `React.memo` 静默吞掉（高危）**：`controller.ts` 就地修改 `cue.translation` / `cue.translating` 而未变更 `cue` / `state.cues` 引用；`SidebarSubtitleList` 与 `CueRow` 被 `React.memo` 拦截，且 `translatedCount` / `visibleRows` 仅依赖 `[state.cues]`，导致非当前句（甚至暂停时的当前句）译文到达/失败/重试后界面不刷新、`layoutSignature` 不更新、搜索找不到新译文。
2. **取消后台视频下载导致 Promise 永久挂起（高危）**：`OfflinePortWriter.abort()` 仅发送 `abort` 并主动调用 `port.disconnect()`；Chrome 扩展 API 中主动断开不会触发本端 `onDisconnect`，且未调用 `rejectAll(abortError())`，导致 `downloadVideoToOffline` 永久卡在下载态。
3. **`toggleTranslation` / `toggleAutoPause` 等开关存在同步状态竞态（高危）**：未同步写回 `this.settings` 就立即调用 `prioritizeTranslations()` 或等待 `runTick()`，导致点击开启译文后在 `storage.onChanged` 返回前直接被旧值拦截跳过。
4. **离线库双击/按钮开启单句循环会立即自我取消（高危）**：`LibraryPlayer.tsx` 的 `handleRowLoop` 在 `setLoopCueId((prev) => ...)` 更新器内部调用 `seekToIndex(index, true)`，而 `seekToIndex` 又调度 `setLoopCueId(null)`，直接覆盖刚刚开启的循环态；且关闭循环未重新武装 `AutoPause`。
5. **在线侧栏单句循环与 `AutoPause` 冲突**：`toggleLoopCurrent`/`toggleLoopAt` 先 `autoPause.reset()` 再调用 `seekToIndex()`，后者立刻重新武装了 `autoPause`；且 `toggleLoopAt` 关闭循环时未恢复武装。
6. **译文缓存 2MB 截断方向反了**：`trimCacheEntries` 从 LRU 头部（最旧条目）正序截取，超限时丢弃的是**最新译文**而非最旧译文。
7. **切视频未重置 `title` 与 `videoUrl`**：`loadVideo()` 未清空 `title`，导致从视频 A 切到关闭字幕的视频 B 时，下载视频 B 会沿用视频 A 的标题。
8. **设置页无法退格修改「原文语言代码」+ 切页后快捷键监听残留**：`onChange` 中 `value.trim() || 'en'` 导致删空立即弹回 `en`；点击录键后切换左侧分组未退出 `listening` 状态。
9. **自定义 HTTP API 默认模板为非法 JSON + DeepL 区域码报错 + OpenAI JSON 兜底未捕错**：默认 `body` 中 `{{text}}` 缺少引号，而 `fillTemplate` 剥离了 `JSON.stringify` 外层引号；DeepL `source_lang` 直接发 `EN-US`/`ZH-CN` 易被拒；`engineOrigin` 面对非法 URL 误申请 `https://*/*`。
10. **后台中止下载与分块写入并发竞争**：`background.ts` 收到 `abort` 后立即并发执行 `deleteVideoChunks`，可能与在途 `saveOfflineChunk` 竞态遗留孤儿分片。
11. **离线库直达播放可能使用 `DEFAULT_SETTINGS` 锁死初始开关**：`LibraryApp` 在 `loadSettings()` 完成前即挂载 `LibraryPlayer`；且进度条与计数器混用原始 `record.cues.length` 与 `cueIndex.length`。
12. **本地视频导入失败遗留孤儿分片 & IDB 缺少 `onversionchange`/`onblocked` 处理 & `.srt` 导出缺少 `writable.abort()`**。
13. **`DomPlayerAdapter.seek` 在 `duration` 为 `NaN` 时误减 `0.05s`，`getDuration` 可能返回 `NaN`**。
14. **YouTube XML 解析器 `decodeEntities` 遗漏十进制/十六进制数字实体（如 `&#x27;`、`&#8212;`）**。
15. **侧栏拖拽调宽与词典朗读存在监听器/定时器泄漏**：`App.tsx` 缺少 `pointercancel` 与卸载清理；`DictHoverCard.tsx` 的 `speakWordClient().finally()` 在关闭/卸载后仍调度未清理的 `setTimeout`。
16. **滚动引擎 `ResizeObserver` 未尊重 `prefers-reduced-motion`；恢复跟随未重置 `indReady`/`lensReady` 导致胶囊从旧位置飞入**。

### 3.2 排查出的性能瓶颈与冗余代码
- **YouTube 整页高频强制回流**：`SubjumpUiLayout` 订阅整个 Store，每秒 5~10 次逐词更新触发 `getBoundingClientRect()` 全页回流与 20+ 项内联样式重写；3 个 Shadow Root 重复解析 3 份 1633 行 `UI_STYLES`。
- **主线程空转与选择器风暴**：`controller.ts` 与 `LibraryPlayer.tsx` 均常驻 60fps `rAF`；`DomPlayerAdapter.getVideo()` 每帧执行 `document.querySelector`；`startYouTubeWatcher` 对整个 `#movie_player` 开启 `subtree: true` 监听 `style` 变动，且非广告时段每 80~600ms 运行 10 次全页广告选择器查询。
- **GPU 滚动引擎布局抖动**：`scroll-motion.ts` 在 `applyDepthVisuals` 与 `cascade` 循环内交替读取 `offsetTop`/`offsetHeight` 并写入 `style.transform`/`style.opacity`。
- **死代码与重复逻辑**：`background.ts` 内约 180 行从未被调用的 `subjump:yt-innertube-streams` 整条链路；残留的 B 站网页全屏 `[data-screen="full"]` 检查与 800ms `fullscreenInterval`；写入 4 次却从未被读取的 `hasWordTimestamps`；未使用的 `preferBackgroundFetch`、`readTracksFromResponse`、`rpc.sleep`、`activeWord`；重复定义的 `THEME_OPTIONS`/`BG_MODE_OPTIONS`/`HIGHLIGHT_OPTIONS`、YouTube 行时间收束逻辑与 16 组重复设置 setter。

---

## 4. 最终方案

### 4.1 默认侧栏滚动动效切换为「舒适区稳（`deadzone`）」
- [packages/core/src/scroll-motion.ts](../../packages/core/src/scroll-motion.ts)：将 `DEFAULT_SCROLL_EFFECT` 改为 `'deadzone'`，并将 `deadzone`（「舒适区静稳跟随（默认）」/ 短标签「舒适区稳」）置为 `SIDEBAR_SCROLL_EFFECTS` 首项，移除 `'cascade'` 的 `（默认）` 标识。
- [extension/src/storage/settings.ts](../../extension/src/storage/settings.ts)：新增 `scrollEffectMigratedToDeadzone` 一次性迁移标志，存量默认 `'cascade'` 平滑升级为 `'deadzone'`；同步完善 `sourceLanguage`/`targetLanguage` 与布尔开关防御性归一化，修复历史自定义 API `body` 模板缺引号问题，消除 `patchSettings` 重复归一化。
- 更新 [packages/core/test/scroll-motion.test.ts](../../packages/core/test/scroll-motion.test.ts) 与 [docs/guide/ui-and-pages.md](../guide/ui-and-pages.md)。

### 4.2 全仓 BUG 修复与稳定性加固
- **译文实时渲染闭环**：`state.ts` 新增 `translationRevision`；`controller.ts` 通过 `scheduleTranslationFlush()` 按微任务合并单批译文更新；`App.tsx` 将 `translation`/`translating` 显式传给 `CueRow` 并驱动 `translatedCount`、搜索过滤与 `SidebarSubtitleList` 重渲（同时保持非搜索态不重建 `visibleRows`）。
- **下载取消与分块一致性**：`video-downloader.ts` 在 `OfflinePortWriter.abort()` 立即 `rejectAll(abortError())`，补全 `AbortSignal` 预检、可中止重试休眠、`reader.releaseLock()` 与 `probeUrlReadable` 监听回收；`background.ts` 将 `abort`/`disconnect` 分片清理串行挂接在 `chain.finally()` 之后；`offline-videos.ts` 为 `saveLocalMediaToOffline` 增加异常清理与 IDB `onversionchange`/`onblocked` 处理；`folder-export.ts` 为 `.srt` 写入补齐 `writable.abort()`。
- **状态同步、循环与表单修复**：`controller.ts` 统一 `applySettingPatch` 修复同步状态竞态，清空切视频后的 `title`/`videoUrl`，修正 `toggleLoopCurrent`/`toggleLoopAt` 与 `AutoPause` 协同并补齐 `resetTranslations` 刷新；`LibraryPlayer.tsx` 重写 `handleRowLoop` 消除 updater 内嵌套 `setState` 冲突，使用 `cueById` $O(1)$ 查找与 `cueIndex.length` 统一计数，为 `LibCueRow` 加上视频 ID 前缀 key；`LibraryApp` 等待 `loadSettings()` 完成后挂载播放器；`options/App.tsx` 修复 `sourceLanguage` 退格体验与切页清理快捷键录制态。
- **翻译与解析增强**：`engines.ts` 修复 DeepL 源语言基础码裁剪、OpenAI JSON 回退异常包装、自定义 headers 校验与 `engineOrigin` 安全返回；`parsers/youtube.ts` 扩展数字 HTML 实体解码并抽取共享 `buildTimedCuesFromLines()`；`dict/service.ts` 为 `tts.getVoices` 增加 1.5s 超时保护；`player/adapter.ts` 修复 `NaN` 时长下的 `getDuration`/`seek`。

### 4.3 核心性能优化与冗余清理
- **Shadow DOM & 布局零回流**：`mount.tsx` 改用共享 Constructable `CSSStyleSheet`（3 个 Shadow Root 共享单份编译样式表）；`layout.ts` 仅监听 6 个布局相关字段、缓存已应用的样式状态键、接入 `#movie_player` 的 `ResizeObserver`，移除 B 站 `[data-screen="full"]` 查询。
- **按需 `rAF` + 精准监听**：`controller.ts` 与 `LibraryPlayer.tsx` 均改为仅在播放/跳帧期间运行 `rAF`（暂停与空闲态 0% CPU）；`DomPlayerAdapter.getVideo()` 缓存已连接 `<video>`；`startYouTubeWatcher` 拆分为无 `subtree` 的播放器 `class` 监听 + 字幕按钮直连监听；非广告时段仅调用轻量 `tryCloseYouTubeOverlayAd()`。
- **零抖动与零 $O(N^2)$ 拷贝**：`scroll-motion.ts` 全部深度/级联计算实现 DOM 读写分离，修复 `absorbAndStop` 指示器状态重置与减弱动效 `ResizeObserver` 处理；`TranslationCache` 新增 `onDirty` + `exportRecentEntries()` 消除 300 万级对象拷贝并修复截断方向；`background.ts` 与 `video-downloader.ts` 改用 512KB 固定复写缓冲区；`DictHoverCard.tsx` 记忆化 `InteractiveCueWords` 与 `tokenizeSubtitleText` 并修复朗读定时器泄漏；`md5.ts` 与 `export/subtitles.ts` 复用单例 `TextEncoder`；`cues.ts` 消除 `normalizeCues` 二次对象克隆；`youtube-main.content.ts` 定时清理过期 `poTokenCache`。
- **冗余代码清除**：删除 `background.ts` + `protocol.ts` 中约 180 行死代码 `subjump:yt-innertube-streams`；移除 `hasWordTimestamps`、B 站全屏残留、`preferBackgroundFetch`、`readTracksFromResponse`、`rpc.sleep`、`activeWord`；抽取共享选项常量至 `ui/controls.tsx`；用 `applySettingPatch` 精简 `controller.ts` 16 组重复 setter；修正根 `package.json` 过时描述。

---

## 5. 验证结果

1. **ESLint 全仓静态检查**（`npm.cmd run lint`）：`0 errors, 0 warnings`。
2. **TypeScript 类型检查 + 单元测试 + 生产构建**（`npm.cmd run compile`）：
   - `packages/core`、`packages/contract`、`@subjump/extension` 全部通过 `tsc --noEmit`；
   - Vitest **10/10** 测试文件、**85/85** 用例全部通过（更新 `scroll-motion.test.ts` 默认 `deadzone` 校验，新增 XML 数字实体解析与 `TranslationCache.exportRecentEntries` / `onDirty` 单测）；
   - WXT 生产构建在 2.42s 完成，`background.js` 体积缩减至 `28.80 kB`（总包 `4.10 MB`）。
3. **打包与本地未打包扩展目录更新**（`npm.cmd run zip`）：
   - 生成 `release/subjump-0.2.1-chrome.zip`（3.35 MB）与 `release/subjump-0.2.1-edge.zip`；
   - 自动清空并重新解压到 `E:\SubJump\release\subjump-0.2.1-chrome`。
4. **Playwright 端到端真实浏览器冒烟测试**（`npm.cmd run smoke`）：
   - `options.html`、`popup.html` 正常渲染，后台 Google 翻译返回 `{"ok":true,"texts":["大家好，这里是SubJump。"]}`；
   - YouTube 视频页正常挂载 3 个 Shadow Root（`#movie_player` / `#secondary-inner` 嵌入对齐 `top: 68px`，宽 `352px`、高 `495px`），零扩展脚本异常。

---

## 6. 经验与后续风险

- **不可变与就地更新的边界**：在 `React.memo` 虚拟列表场景中，若为了保护 `cuesEpoch` 选择就地更新对象字段，必须配套一个显式修订版本号（如 `translationRevision`）并将变化字段作为原始值 prop 传入行组件，否则 `React.memo` 会完全屏蔽更新。
- **Chrome `port.disconnect()` 语义陷阱**：扩展长连接中主动调用 `port.disconnect()` 不会在本端触发 `onDisconnect` 事件，所有挂起 Promise 必须在 `abort()` 内显式 `reject`，避免上层 `await` 永久死锁。
- **验收提示**：请在 `chrome://extensions` 刷新 `E:\SubJump\release\subjump-0.2.1-chrome` 后刷新已打开的 YouTube 页面；既有旧配置会自动迁移至默认「舒适区稳（`deadzone`）」，后续在设置中切换任意其他动效均可正常持久化保留。
