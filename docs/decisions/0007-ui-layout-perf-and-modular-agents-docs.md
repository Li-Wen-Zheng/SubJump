# 0007 · 全界面菜单排版深度优化、代码去重提速与模块化 AGENTS 文档体系

- **状态**：已解决
- **日期**：2026-12-08
- **相关文件**：
  - 文档索引：[AGENTS.md](../../AGENTS.md)、[core-and-contract.md](../guide/core-and-contract.md)、[extension-runtime.md](../guide/extension-runtime.md)、[ui-and-pages.md](../guide/ui-and-pages.md)、[scripts-and-workflow.md](../guide/scripts-and-workflow.md)
  - 公共原语：[format.ts](../../extension/src/shared/format.ts)、[download.ts](../../extension/src/shared/download.ts)、[controls.tsx](../../extension/src/ui/controls.tsx)、[icons.tsx](../../extension/src/ui/icons.tsx)
  - 在线视频页 UI：[App.tsx](../../extension/src/ui/App.tsx)、[Overlay.tsx](../../extension/src/ui/Overlay.tsx)、[SettingsPopover.tsx](../../extension/src/ui/SettingsPopover.tsx)、[styles.ts](../../extension/src/ui/styles.ts)
  - 三大扩展页：[page-styles.ts](../../extension/src/ui/page-styles.ts)、[popup/App.tsx](../../extension/src/entrypoints/popup/App.tsx)、[options/App.tsx](../../extension/src/entrypoints/options/App.tsx)、[library/App.tsx](../../extension/src/entrypoints/library/App.tsx)、[library/LibraryPlayer.tsx](../../extension/src/entrypoints/library/LibraryPlayer.tsx)、[library/styles.ts](../../extension/src/entrypoints/library/styles.ts)
- **相关 ADR / 决策记录**：[0003-library-fullscreen-split-layout.md](./0003-library-fullscreen-split-layout.md)、[0005-library-font-size-and-playback-resume.md](./0005-library-font-size-and-playback-resume.md)

---

## 1. 问题提出

用户提出整体工程与体验深度升级需求：
1. 全面优化 SubJump 菜单布局与科学排版，提升四大界面（视频内侧栏与浮层、Popup、Options 设置页、Library 离线视频库）的流畅度与易用性；
2. 清理跨文件的冗余代码与重复样式，降低单文件体积与运行时重渲染开销；
3. 重构 `AGENTS.md`，细分项目目录与每个文件职责，并通过链接拆分为独立子 MD 文件，避免所有说明塞进 `AGENTS.md` 导致每次对话读取消耗过高 Token。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 侧栏设置浮层 | 保留单列长滚动，仅加分割线 | 15+ 项控制仍占满侧栏高度，视觉拥挤且需要频繁滚动，缺乏逻辑边界 | 改为「显示 / 学习 / 工具」三分栏卡片浮层，并支持 Shadow DOM 安全的外部点击与 `Esc` 关闭 |
| 设置页（Options）导航 | 单页滚动 + 锚点跳转 | 19 项播放与视觉配置混排导致页面过长、视觉噪音大，且混杂开关与下拉框 | 左侧粘性 6 分类导航栏（窄屏自动切横向胶囊）+ 右侧聚焦卡片 + 实时字幕预览画布 + `Ctrl+S` 保存 |
| 离线库字幕流性能 | 保持全量 DOM 渲染 + 局部 `useMemo` | 长视频（1000+ 句）在 60fps 逐词高亮下依然会挂载上千 DOM 节点并反复协调 | 复用已安装的 `@tanstack/react-virtual` 实现虚拟化滚动 + `React.memo` 隔离单行逐词更新 |
| `AGENTS.md` 组织方式 | 把所有文件说明直接写入根目录 `AGENTS.md` | 每次对话默认全量加载，会显著抬高常驻上下文 Token 成本 | `AGENTS.md` 严控精简（~55 行），仅放强制规范与模块索引表，按域拆入 `docs/guide/*.md` 4 篇子文档按需读取 |

---

## 3. 排查与研究过程

对全仓 UI、工具函数与样式逐一审计，发现 6 处核心体验与冗余瓶颈：
1. **侧栏快捷菜单（`ui/App.tsx`）**：
   - `.sj-popover` 将 15 项设置平铺为单列，且「自动跳过广告」夹在「译文悬停显示」与「译文在原文上方」之间，分组错乱；同时缺少点击外部与 `Esc` 关闭能力。
   - `.sj-media-bar` 4 个控件在窄侧栏下易折行成混乱双行；底部 `.sj-shortcuts` 常驻占用 46px+ 垂直阅读空间。
   - 非全屏下收起侧栏后，右上角 `.sj-player-mini` 没有「展开字幕栏」按钮，用户只能靠快捷键或 Popup 恢复。
   - `translatedCount` 每次渲染都执行全量 `reduce`，且逐词高亮触发时可视区 20+ 条 `.sj-row` 全部重渲染。
2. **Popup 弹窗（`popup/App.tsx`）**：7 个按钮塞进 2 列网格，第 7 个按钮「自动跳广告」孤零零挂在第 4 行；开关与一次性动作混排，主次不清。
3. **Options 设置页（`options/App.tsx`）**：920 行单页，第 1 卡片塞进 19 个异构控件，调整字幕样式时无法实时预览最终效果。
4. **离线视频库（`library/App.tsx`）**：单文件高达 1,747 行（内联 360 行 CSS），字幕列表无虚拟化、RAF 循环每帧无条件调用 `setPaused` / `setPlaybackRate`，且视频内字幕层未对齐 `overlayBgMode` / `overlayBgOpacity` / `overlayWordHighlight` / `overlayBlurTranslation` / `overlayTranslationFirst` 等设置，`toggleOverlay` 快捷键为空实现。
5. **跨文件代码与样式重复**：
   - `formatTime` / `formatDuration` 重复实现 3 次；`triggerBlobDownload` 与 `shared/download.ts` 重复；倍速切换 `RATES` 重复 2 次；
   - `page-styles.ts` 中深色主题 22 行 CSS 变量在 `:root[data-theme="dark"]` 与 `@media (prefers-color-scheme: dark)` 间整段复制；
   - `styles.ts` 中玻璃态径向扫光 `::after` 规则重复编写 4 次；
   - 离线库弹窗范围滑块类名一度误用 `.pg-field` 而非 `.pg-range`（实现阶段即时修正并统一在 `page-styles.ts` 中提供 `.pg-range`）。
6. **冒烟测试契约检查**：查阅 `scripts/smoke.mjs`，确认需 100% 保留 `#subjump-ui-*`、`.sj-sidebar`、`.sj-row`、`.sj-overlay*`、`.sj-toast` 以及 `SubJump 设置` / `字幕跳句` 文本标记。

---

## 4. 最终方案

### 4.1 共享基础层与冗余消除
- 新增 [extension/src/shared/format.ts](../../extension/src/shared/format.ts)：统一 `formatTime`、`siteLabel`、`PLAYBACK_RATES`、`nextPlaybackRate`、`compactShortcut`。
- 升级 [extension/src/shared/download.ts](../../extension/src/shared/download.ts)：导出通用 `downloadBlob`，`downloadText` 基于其复用。
- 新增 [extension/src/ui/controls.tsx](../../extension/src/ui/controls.tsx)：沉淀跨 Shadow DOM 与扩展页面的 `SlidingSegmented`（`sj`/`pg` 双前缀）、`GlassSwitch`（`sidebar`/`page` 变体）、`CueText` 与 `renderSearchHighlighted`。
- 合并 `styles.ts` 四处重复的玻璃态扫光规则；`page-styles.ts` 抽出 `DARK_PAGE_TOKENS` 单一来源。

### 4.2 在线视频页 UI 重构与提速
- 拆分 [extension/src/ui/Overlay.tsx](../../extension/src/ui/Overlay.tsx)：右上角微控条增加分割线与「展开字幕栏」按钮（`PanelRightIcon`）。
- 拆分 [extension/src/ui/SettingsPopover.tsx](../../extension/src/ui/SettingsPopover.tsx)：「显示 / 学习 / 工具」三分栏卡片布局，采用 `event.composedPath()` 兼容 Shadow DOM 外部点击关闭 + `Esc` 关闭。
- 重构 [extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)：
  - `CueRow` 使用 `React.memo`，仅向当前句传入实时 `activeWordIndex` / `passedWordCount`，逐词高亮只重渲染 1 行；
  - `translatedCount` 用 `useMemo` 缓存；
  - 单行悬停新增「一键复制本句」按钮（支持双语复制 + 绿色对勾反馈）；
  - 媒体栏整合为单行防换行结构（`[清晰度 ▾ | 下载视频]` 组合胶囊 + `字幕` + `离线库`）；
  - 底部快捷键条默认折叠为 1 行核心 4 键，点击右侧按钮平滑展开全部快捷键。

### 4.3 Popup、Options 与离线库科学布局升级
- **Popup**（[popup/App.tsx](../../extension/src/entrypoints/popup/App.tsx)）：顶部新增设置齿轮入口；状态卡升级为带状态灯的紧凑面板；下方拆分为「2×2 快捷开关磁贴 + 独立全局自动跳广告开关条 + 2 列媒体下载按钮 + 最近 5 条离线视频」。
- **Options**（[options/App.tsx](../../extension/src/entrypoints/options/App.tsx)）：双栏粘性侧边导航（6 大分组，带当前状态摘要）；「视觉与词典」内置 `SubtitlePreview` 实时字幕预览画布；全局开关统一为左说明右玻璃开关的 `.pg-toggle-list`；支持 `Ctrl+S` / `Cmd+S` 保存。
- **Library**（[library/App.tsx](../../extension/src/entrypoints/library/App.tsx)、[library/LibraryPlayer.tsx](../../extension/src/entrypoints/library/LibraryPlayer.tsx)、[library/styles.ts](../../extension/src/entrypoints/library/styles.ts)）：
  - 拆出独立 `LibraryPlayer` 与 `styles.ts`，主文件从 1,747 行精简至 ~440 行；
  - 字幕流引入 `@tanstack/react-virtual` 虚拟化 + `LibCueRow` `React.memo` 隔离；
  - RAF 循环对 `paused` / `playbackRate` 增加相等性判断避免无效状态写入；
  - 离线字幕层完整对齐背景模式、透明度、词级高亮样式、双语上下顺序与译文悬停模糊；支持手动滚动暂停跟随 +「回到当前句」浮标；修复 `toggleOverlay` 快捷键并升级 `Aa` 滑块显示浮层。

### 4.4 低 Token 成本的模块化 `AGENTS.md` 体系
- 精简 [AGENTS.md](../../AGENTS.md) 仅保留 3 条强制工作区规范与 1 屏项目模块索引表；
- 新建 4 篇按需读取的细分文档：
  - [docs/guide/core-and-contract.md](../guide/core-and-contract.md)
  - [docs/guide/extension-runtime.md](../guide/extension-runtime.md)
  - [docs/guide/ui-and-pages.md](../guide/ui-and-pages.md)
  - [docs/guide/scripts-and-workflow.md](../guide/scripts-and-workflow.md)

---

## 5. 验证结果

1. **ESLint 检查**（`npm.cmd run lint`）：0 errors, 0 warnings。
2. **TypeScript 类型检查 + 单元测试 + 生产构建**（`npm.cmd run compile`）：
   - `packages/core`、`packages/contract`、`@subjump/extension` 全部 `tsc --noEmit` 通过；
   - Vitest 9 个测试文件、**85/85** 用例全部通过；
   - WXT 生产构建在 3.15s 完成，总包大小 4.49 MB（含 3.08 MB 离线词典）。
3. **打包与本地未打包目录更新**（`npm.cmd run zip`）：
   - 生成 `release/subjump-0.2.0-chrome.zip`（3.47 MB）与 `release/subjump-0.2.0-edge.zip`；
   - 自动清空并重新解压到 `E:\SubJump\release\subjump-0.2.0-chrome`。

---

## 6. 经验与后续风险

- **Shadow DOM 外部点击监听**：在 Shadow Root 内挂载浮层时，`document` 上监听 `pointerdown` 会因事件重定向看不到真实内部节点，必须通过 `event.composedPath()` 判断触发点是否位于浮层或触发按钮内部。
- **CSS 选择器作用域**：在扩展页内将 `<input type="range">` 脱离 `.pg-field` 包装使用时，需显式添加 `.pg-range` 类以复用统一滑块样式。
- **后续可选项**：本次未执行依赖外网视频页的 `npm.cmd run smoke` 浏览器实测，用户可在 `chrome://extensions` 刷新扩展后，分别在 YouTube / B 站视频页、Popup、设置页与离线视频库完成实机视觉验收。
