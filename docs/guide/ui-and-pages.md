# UI 体系与四大界面指南（`extension/src/ui/` & Pages）

返回总索引：[AGENTS.md](../../AGENTS.md) · 运行时逻辑见：[extension-runtime.md](extension-runtime.md)

---

## 1. 宿主挂载与视觉隔离（`extension/src/ui/`）

在线视频页通过 **三个独立 Shadow DOM host** 实现零样式污染挂载（由 `mount.tsx` 创建、`layout.ts` 动态定位）：
- `#subjump-ui-overlay`：挂入播放器容器（`#movie_player`），渲染底部单句双语字幕。
- `#subjump-ui-sidebar`：默认嵌入右栏（YouTube `#secondary-inner`），影院模式下与 `#full-bleed-container` 横向并排停靠右侧，不可用时退回右侧浮层，全屏时切为玻璃态抽屉。
- `#subjump-ui-global`：承载词典悬停卡、Toast、加载胶囊与错误弹窗，随 `fullscreenElement` 同步切换。

| 文件 | 核心职责 |
| :--- | :--- |
| `mount.tsx` | 创建 3 个 Shadow host，挂载单棵 React 根并通过 `createPortal` 分发 |
| `layout.ts` | `SubjumpUiLayout`：隐藏 YouTube 原生字幕、动态对齐播放器高度与全屏抽屉切换 |
| `state.ts` | `SubjumpUiState` 与轻量订阅仓库 `Store<T>` |
| `actions.ts` | `SubjumpActions` 动作契约（由 `controller.ts` 实现并注入 UI） |
| `App.tsx` | `SubjumpApp` 根壳、`Sidebar`（头部/紧凑单行媒体栏/控制坞/可折叠快捷键条）、`SidebarSubtitleList`（`React.memo` 隔离虚拟列表与 60fps FLIP 滚动）、`CueRow`（`React.memo` 隔离逐词重渲染）、`ErrorPanel` |
| `scroll-motion.ts` | `useSubtitleScrollMotion`：在线侧栏与离线视频库共享的 60/120fps GPU FLIP 滚动引擎，支持 6 套可切换动效（默认 `deadzone` 舒适区静稳跟随） |
| `Overlay.tsx` | 播放器内单句双语字幕（支持 `text-wrap: balance` + 贴合最宽行宽度收紧） |
| `SettingsPopover.tsx` | 侧栏三分栏快捷设置浮层（`显示` / `学习` / `工具`，内置 6 套侧栏滚动动效实时切换），支持 Shadow DOM `composedPath` 点击外部与 `Esc` 关闭 |
| `controls.tsx` | 跨界面复用原语：`SlidingSegmented`（流体滑块分段器，支持 `sj`/`pg` 双前缀）、`GlassSwitch`（支持 `sidebar`/`page` 变体）、`CueText`、`renderSearchHighlighted` |
| `DictHoverCard.tsx` | `useHoverDict` 悬停防抖状态机、`InteractiveCueWords` 词级拆分与 `DictHoverCard` 视口自适应释义浮卡 |
| `glass.ts` | 玻璃态按钮指针扫光（直接写 `--sj-mx`/`--sj-my` 不触发 React 重渲染）、一次性图标脉冲动画 `triggerButtonPulse`、滑块进度 `rangePctStyle` |
| `theme.ts` | `detectSystemTheme`、`useResolvedTheme`（支持 `auto`/`light`/`dark`）与扩展页根主题同步 `useDocumentThemeSync` |
| `icons.tsx` | 统一 `24x24` 线性 SVG 图标库 |
| `styles.ts` | Shadow DOM 内部样式（共享玻璃态扫光规则 + 深浅双主题令牌） |
| `page-styles.ts` | 扩展页面公共样式（Popup / Options / Library 共用，`DARK_PAGE_TOKENS` 单一来源避免复制） |
| `dict-styles.ts` | 词典悬停词与释义卡片样式（由 `styles.ts` 与 `page-styles.ts` 共同拼入） |

---

## 2. 三大扩展页面（`extension/src/entrypoints/`）

| 页面 | 文件 | 布局与核心交互 |
| :--- | :--- | :--- |
| **Popup 弹窗** | `popup/App.tsx` | 348px 紧凑面板：顶部品牌+设置入口 → 实时站点状态条 → 2×2 快捷开关磁贴 → 全局自动跳广告开关条 → 2 列下载操作 → 最近 5 条离线视频直达 |
| **Options 设置页** | `options/App.tsx` | 左侧粘性分类导航栏（6 组：播放与字幕 / 视觉与词典 / 翻译引擎 / 快捷键 / 离线与存储 / 隐私与关于）+ 右侧聚焦卡片；内置实时字幕预览画布、支持 `Ctrl+S` 保存与动态域名权限申请 |
| **Library 离线库** | `library/App.tsx`<br>`library/LibraryPlayer.tsx`<br>`library/styles.ts` | 列表态支持关键字搜索与全局拖拽导入本地视频+字幕；播放态采用全视口左右分栏、`@tanstack/react-virtual` 虚拟化字幕流 + `React.memo` 单行隔离、断点续播、音视频分轨同步、在线样式全量对齐与同步显示浮层 |

---

## 3. UI 性能与维护红线

1. **禁止在 60fps / 逐词更新路径重渲染整列字幕**：在线侧栏（`CueRow`）与离线库（`LibCueRow`）均通过 `React.memo` + 仅对当前句传递真实 `activeWordIndex` / `passedWordCount` 保证每次跳词只更新 1 行。
2. **禁止破坏 `scripts/smoke.mjs` 契约选择器**：保持 `#subjump-ui-overlay`、`#subjump-ui-sidebar`、`#subjump-ui-global`、`.sj-sidebar`、`.sj-row`、`.sj-overlay`、`.sj-overlay-original`、`.sj-overlay-translation`、`.sj-toast` 以及页面文案 `SubJump 设置`、`字幕跳句`。
3. **新增公共控件或格式化逻辑**优先放入 `extension/src/ui/controls.tsx` 或 `extension/src/shared/format.ts`，禁止在多页面重复拷贝。
