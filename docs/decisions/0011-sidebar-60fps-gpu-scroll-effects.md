# 0011 · 字幕侧栏 60/120fps GPU FLIP 滚动引擎与 6 套可切换动效体系

- **状态**：已解决
- **日期**：2026-12-09
- **相关文件**：
  - 核心物理原语与动效枚举：[packages/core/src/scroll-motion.ts](../../packages/core/src/scroll-motion.ts)、[packages/core/src/index.ts](../../packages/core/src/index.ts)、[packages/core/test/scroll-motion.test.ts](../../packages/core/test/scroll-motion.test.ts)
  - 共享 GPU 滚动 Hook：[extension/src/ui/scroll-motion.ts](../../extension/src/ui/scroll-motion.ts)
  - 设置与状态链路：[extension/src/storage/settings.ts](../../extension/src/storage/settings.ts)、[extension/src/ui/state.ts](../../extension/src/ui/state.ts)、[extension/src/ui/actions.ts](../../extension/src/ui/actions.ts)、[extension/src/content/controller.ts](../../extension/src/content/controller.ts)
  - 在线视频页 UI：[extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)、[extension/src/ui/SettingsPopover.tsx](../../extension/src/ui/SettingsPopover.tsx)、[extension/src/ui/styles.ts](../../extension/src/ui/styles.ts)
  - 设置页与离线视频库：[extension/src/entrypoints/options/App.tsx](../../extension/src/entrypoints/options/App.tsx)、[extension/src/ui/page-styles.ts](../../extension/src/ui/page-styles.ts)、[extension/src/entrypoints/library/LibraryPlayer.tsx](../../extension/src/entrypoints/library/LibraryPlayer.tsx)、[extension/src/entrypoints/library/styles.ts](../../extension/src/entrypoints/library/styles.ts)
- **相关 ADR / 决策记录**：[0007-ui-layout-perf-and-modular-agents-docs.md](./0007-ui-layout-perf-and-modular-agents-docs.md)

---

## 1. 问题提出

用户反馈 YouTube 右侧 SubJump 字幕栏在自动跟随滚动时体感发卡、不到 60 帧，并希望先提供多种高刷顺滑滚动效果的对比网页；体验 6 套 GPU 动效后，用户拍板「6 套全部做上，默认使用方案 E（涟漪级联波浪），其余可在设置中随时切换」。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 滚动驱动方式 | 继续调用 `virtualizer.scrollToIndex({ behavior: 'smooth' })` 仅做微调 | 原生平滑滚动在滚动途中会被虚拟列表动态高度测量（`resizeItem`）反复打断，且 Windows Chrome 下 `scrollTop` 整数像素步进在减速尾段有明显顿挫 | **FLIP 增量 `translate3d` GPU 合成滚动引擎**：切句时一次性更新 `scrollTop` 至目标锚点，并用 `deltaY` 通过 `translate3d` 做零跳变亚像素物理动画，滚动全程零虚拟列表重渲 |
| 高亮指示器动画 | 继续对 `.sj-active-indicator` 的 `height` 做 CSS 过渡 | 每帧触发 Layout + Paint，在 YouTube 高负载视频页下显著掉帧且与滚动曲线脱节 | 全面零 Layout 合成：卡片模式使用伪元素 `opacity/scale`；滑轨与聚光窗使用 `translate3d + scaleY`；舒适区胶囊挂在视口级 `.sj-list-stage` 使用 `clip-path`（兼容万句长视频且零超大纹理） |
| 物理算法放置位置 | 全部写在 `extension/src/ui/` 内 | 无法被根级 Vitest（`packages/**/test/**/*.test.ts`）直接覆盖单元测试 | 纯 TS 物理积分、死区与级联延迟计算及动效目录沉淀到 `packages/core/src/scroll-motion.ts`，`extension/src/ui/scroll-motion.ts` 仅负责 React Hook 与 DOM 合成 |
| 动效落盘范围 | 仅改造在线 YouTube 侧栏 | 离线视频库（`LibraryPlayer`）同样使用 `@tanstack/react-virtual` 且与设置页共享视觉设置，体验会割裂 | 在线侧栏与离线视频库共享同一套 `useSubtitleScrollMotion` 与 `sidebarScrollEffect` 设置 |

---

## 3. 排查与研究过程

对 [extension/src/ui/App.tsx](../../extension/src/ui/App.tsx) 与 [extension/src/ui/styles.ts](../../extension/src/ui/styles.ts) 逐行排查，定位到 4 处导致 < 60fps 卡顿的根因：

1. **原生 smooth 与虚拟测量互搏**：`App.tsx` 在 `useLayoutEffect` 依赖 `paddingTop` 并在每次虚拟窗口移动时 `querySelectorAll('.sj-row')` 同步读取 `offsetHeight` 与调用 `virtualizer.resizeItem()`，在滚动动画中途制造强制同步回流并打断浏览器平滑曲线。
2. **非合成属性动画与字重跳变**：`.sj-active-indicator` 同时过渡 `transform` 和 `height`（每帧 Layout+Paint）；`.sj-row.is-current .sj-row-text` 切换 `font-weight: 400 → 600` 在行尾边界触发文本折行与行高抖动。
3. **重渲染粒度过大与持续重绘**：`useVirtualizer` 位于整棵 `Sidebar` 组件内，滚动与每秒 3~5 次逐词高亮更新都会重渲染 Header、下拉选单、Media Bar 与 Dock；底部播放按钮 `.sj-dock-play.is-playing` 无限执行 `box-shadow` 动画持续触发重绘。
4. **交互选型验证**：制作交互对比网页（含 6 套 60/120fps 方案与当前现状对照、实时 FPS 曲线、倍速压测与滚轮接管测试），最终确定全部 6 套上线、默认方案 E（`cascade` 涟漪级联波浪）。

---

## 4. 最终方案

### 4.1 核心物理引擎与动效配置（`packages/core` & `storage/settings.ts`）
- 新增 [packages/core/src/scroll-motion.ts](../../packages/core/src/scroll-motion.ts)：
  - 定义 `SidebarScrollEffect` 联合类型与 6 套完整配置 `SIDEBAR_SCROLL_EFFECTS`，默认 `DEFAULT_SCROLL_EFFECT = 'cascade'`（方案 E · 涟漪级联波浪）；
  - 实现 4 子步半隐式欧拉二阶弹簧 `stepSpring`（60Hz/120Hz/240Hz 表现一致）、帧率无关指数衰减 `stepExpo`、舒适区计算 `computeDeadzoneTarget`、级联微延迟 `computeCascadeDelay`、提词器句内归一化进度 `computeTeleprompterProgress` 与 `normalizeScrollEffect`。
- [extension/src/storage/settings.ts](../../extension/src/storage/settings.ts) 新增持久化字段 `sidebarScrollEffect`（默认 `'cascade'`），`state.ts` / `actions.ts` / `controller.ts` 同步增加 `sidebarScrollEffect`、`setSidebarScrollEffect` 与不触发 React 渲染的 `getPlaybackTime()`。

### 4.2 共享 60/120fps GPU FLIP 滚动 Hook（`extension/src/ui/scroll-motion.ts`）
- 实现 `useSubtitleScrollMotion` 支持全部 6 种动效：
  - **涟漪级联波浪（`cascade`，默认）**：每行独立弹簧，切句时按方向赋予微延迟接力上浮，搭配圆角微光高亮卡与左侧发光柱；
  - **阻尼弹簧景深（`spring`）**：二阶临界阻尼弹簧 + 动量继承 + 距离透明度景深 + 悬浮卡片；
  - **极速磁吸滑轨（`expo`）**：保留经典左侧蓝条与通栏高亮，指数缓动起手极快且高光层纯 `translate3d + scaleY` 帧级同步；
  - **固定聚光灯滚筒（`stage`）**：视口底层固定液态玻璃焦点窗（`.sj-list-stage` 独立层），字幕流平滑滑入并随距离连续缩放点亮；
  - **提词器连续漂移（`teleprompter`）**：`rAF` 直接轮询 `getPlaybackTime()` 实现跨句 $C^0$ 连续亚像素漂移与句内 GPU `scaleX` 进度光丝，暂停时自动停帧零耗电；
  - **舒适区静稳跟随（`deadzone`）**：视口 `[20%, 70%]` 安全区内列表完全静止，仅视口级 `clip-path` 玻璃胶囊丝滑切换，出界后一次性温和换页。
- 用户滚轮/触摸/拖动滚动条接管时调用 `absorbAndStop()`，将残余 `deltaY` 瞬时回写至真实 `scrollTop`，零画面跳动；远距离拖拽进度条时通过 `activeRowMounted` 在目标行挂载首帧精准补齐高亮与对齐；完整支持 `prefers-reduced-motion: reduce`。

### 4.3 侧栏隔离提速与三端设置入口
- **在线侧栏（`App.tsx` / `styles.ts` / `SettingsPopover.tsx`）**：
  - 拆出 `React.memo` 隔离的 `SidebarSubtitleList`（`overscan: 14`），删除 `paddingTop` 触发的全量 `offsetHeight` 同步扫描循环；
  - `.sj-list-stage` 增加 `contain: layout style paint` 图层隔离；固定正文 `font-weight: 500` 消除切句行高跳动；播放按钮呼吸动画改为伪元素 `opacity` 合成；
  - 侧栏快捷设置浮层「显示」分栏新增 2×3 紧凑动效胶囊网格，点击即时生效并实时展示说明。
- **设置页（`options/App.tsx` / `page-styles.ts`）**：「视觉与词典」卡片新增 6 卡网格「侧栏滚动动效（60fps GPU 合成）」选择器。
- **离线视频库（`library/LibraryPlayer.tsx` / `library/styles.ts`）**：同步接入 `useSubtitleScrollMotion` 与全部 6 套动效，显示浮层新增「滚动动效」下拉切换并与在线视频页全局同步。

---

## 5. 验证结果

1. **ESLint 检查**（`npm.cmd run lint`）：0 errors, 0 warnings。
2. **TypeScript 类型检查 + 单元测试 + 生产构建**（`npm.cmd run compile`）：
   - `packages/core`、`packages/contract`、`@subjump/extension` 全部 `tsc --noEmit` 通过；
   - Vitest **10/10** 测试文件、**84/84** 用例全部通过（含新增 `packages/core/test/scroll-motion.test.ts` 7 项物理收敛、60Hz/120Hz 一致性、死区、级联与提词器单测）；
   - WXT 生产构建在 2.49s 完成（总包 4.06 MB）。
3. **打包与本地未打包目录更新**（`npm.cmd run zip`）：
   - 生成 `release/subjump-0.2.1-chrome.zip`（3.35 MB）与 `release/subjump-0.2.1-edge.zip`；
   - 自动清空并重新解压到 `E:\SubJump\release\subjump-0.2.1-chrome`。

---

## 6. 经验与后续风险

- **虚拟列表切句 FLIP 关键点**：切句时务必在 `useLayoutEffect`（绘制前）同步写 `listEl.scrollTop` 并立即施加 `actualJump` 的反向 `translate3d`，配合足够大的 `overscan`（14）才能避免首帧闪烁与边缘露白。
- **万句长视频下的 GPU 纹理安全**：`deadzone` 模式的 `clip-path` 胶囊必须挂在视口级 `.sj-list-stage`（仅 ~600px 高），切不可挂在可能高达十几万像素的虚拟列表 `innerRef` 上，以防触发浏览器最大纹理限制。
- **后续验证建议**：请在 `chrome://extensions` 刷新已加载的 `E:\SubJump\release\subjump-0.2.1-chrome` 后，打开 YouTube 长/短句视频在默认「级联波浪」下测试 60/120fps 顺滑度，并在侧栏快捷设置（滑块图标 → 显示）或完整设置页切换体验其余 5 套动效。
