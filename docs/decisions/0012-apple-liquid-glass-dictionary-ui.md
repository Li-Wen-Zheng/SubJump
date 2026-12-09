# 0012 · 悬停词典卡片苹果液态玻璃（Liquid Glass）视觉升级

- **状态**：已解决
- **日期**：2026-12-09
- **相关文件**：
  - 词典悬浮卡片组件：[extension/src/ui/DictHoverCard.tsx](../../extension/src/ui/DictHoverCard.tsx)
  - 词典液态玻璃样式表：[extension/src/ui/dict-styles.ts](../../extension/src/ui/dict-styles.ts)
- **相关 ADR / 决策记录**：[0007-ui-layout-perf-and-modular-agents-docs.md](./0007-ui-layout-perf-and-modular-agents-docs.md)

---

## 1. 问题提出

用户反馈当前悬停查词卡片在 YouTube 播放器上方视觉偏厚重、呈不透明深色矩形贴片（含独立灰色标题栏「词典释义」），在明亮视频画面上方显得突兀且缺乏通透层次感，希望将其优化为具有苹果玻璃质感（macOS / visionOS Liquid Glass）的轻盈通透 UI。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 背景材质 | 仅将 `--sj-bg` 替换为半透明 `rgba` + 简单 `blur(12px)` | 在高亮纯白视频画面上白字对比度骤降、观感发灰发浑，且缺少玻璃折边与高光立体感 | **五层光学液态玻璃体系**：`blur(32px/34px) saturate(195%~210%) brightness(0.84/1.05)` + 倾斜玻璃渐变底色 + `mask-composite` 定向折射高光描边（`::before`）+ 指针跟随柔光漫反射（`::after`）+ 多层环境阴影与顶部高光内唇 |
| 卡片结构 | 保留独立的「词典释义」顶部标题条 | 占据近三分之一卡片高度、割裂通透玻璃平面，在词条为空或未就绪时显得空旷笨重 | **一体化 macOS Look Up 布局**：去除冗余标题条，词头（`lemma`）作为视觉主角置于左上，右上放置圆形玻璃发音/关闭按钮，元信息行收敛音标胶囊、原形来源与「已暂停」微光胶囊 |
| 指向锚点 | 添加 CSS 旋转方块三角形小箭头 | 独立旋转方块与卡片主体叠加 `backdrop-filter` 会在 Chrome 产生明显的双重模糊接缝与锯齿 | **无接缝悬浮 + 词心定向缩放原点**：保持干净的 20px 大圆角悬浮玻璃片，动态计算 `placement` 与 `originX` 写入 `transformOrigin`，让入场弹性动效直接从悬停单词处自然绽放 |
| 主题令牌管理 | 依赖 `styles.ts` 中的 `--sj-glass-*` 变量 | `page-styles.ts`（离线视频库页）未映射 `--sj-glass-*`，会导致离线库与 YouTube 页效果割裂 | 在 `dict-styles.ts` 内自包含浅色默认令牌与 `DARK_DICT_TOKENS` 单一来源，同时兼容 Shadow DOM（`.sj-root[data-theme="dark"]`）与扩展页面（`:root[data-theme="dark"]` 及系统暗色媒体查询） |

---

## 3. 排查与研究过程

1. **现状排查**：
   - 检查 [DictHoverCard.tsx](../../extension/src/ui/DictHoverCard.tsx) 与 [dict-styles.ts](../../extension/src/ui/dict-styles.ts)，确认 `.sj-dict-card` 使用完全不透明的 `background: var(--sj-bg)`，无 `backdrop-filter` 与高光描边；`.sj-dict-head` 使用不透明 `--sj-surface` 形成厚重标题栏。
   - 检查 [mount.tsx](../../extension/src/ui/mount.tsx)、[styles.ts](../../extension/src/ui/styles.ts) 与 [page-styles.ts](../../extension/src/ui/page-styles.ts)，确认 `#subjump-ui-global` 宿主与 `.sj-root`（`display: contents`）不会阻断 `position: fixed` 子元素的 `backdrop-filter` 采样，且 `DICT_HOVER_CSS` 同时服务于 YouTube 在线视频页与离线视频库页。
2. **亮/暗背景可读性与真实渲染验证**：
   - 使用 Playwright 无头 Chromium（2× DPR）直接加载 `dict-styles.ts` 样式，在「用户原图高亮机场画面」「高饱和彩色视频」「暗色字幕侧栏」「浅色渐变背景」四种真实场景下渲染并截图对比；
   - 确认暗色玻璃通过 `brightness(0.84)` 适度压低高亮背景刺眼度，在白色视频区域上方依然保持清晰字形与通透色彩折射；随后对浅色玻璃微调透明度（`0.78 → 0.58 → 0.66`）与 `blur(34px) saturate(210%)`，使其在亮色模式下同样具备通透冰晶质感。

---

## 4. 最终方案

### 4.1 卡片结构与交互升级（`extension/src/ui/DictHoverCard.tsx`）
- **一体化 Hero 布局**：移除厚重标题栏，顶部左置 `20px` 词头 `lemma`，右置 `28×28` 圆形液态玻璃发音按钮（`.sj-dict-sound-btn`）与关闭按钮（`.sj-dict-close-btn`）。
- **可点击音标胶囊与微光状态条**：新增 `.sj-dict-phonetic-pill` 按钮，支持直接点击美式音标朗读发音并与发音按钮同步高亮；同排收纳 `原形自 xxx` 与带发光圆点的 `已暂停` 玻璃胶囊。
- **词心锚定与零重渲染指针高光**：
  - `useLayoutEffect` 同步计算 `placement`（`top` / `bottom`）与相对卡片的水平锚点 `originX`，写入 `transformOrigin` 并在 `ready` 后触发方向感知弹性入场；
  - `onPointerMove` 直接向卡片和交互按钮写入 `--sj-mx` / `--sj-my`（复用 `handleGlassPointerMove`），零 React 重渲染实现细腻玻璃扫光。
- **加载态与空态打磨**：查词中展示双行磨砂骨架流光（`.sj-dict-skeleton`），词库未收录或服务未就绪时展示内嵌磨砂提示容器（`.sj-dict-empty`）。

### 4.2 苹果液态玻璃样式体系（`extension/src/ui/dict-styles.ts`）
- **多层光学材质**：深浅双主题均配备高饱和磨砂背滤、倾斜玻璃高光底面、`::before` 定向折射描边（`mask-composite: exclude`）、`::after` 表面漫反射光晕及多层悬浮阴影。
- **语义化词性玻璃徽章**：为 `名`（蓝）、`动`（翠绿）、`形`（紫）、`副`（琥珀）配置低饱和半透明玻璃色标，提升多词性扫读效率。
- **声波反馈与字幕词高亮**：朗读态 `.sj-dict-sound-btn.is-speaking` 增加纯 `transform/opacity` GPU 扩散光环；播放器字幕词悬停态（`.sj-dict-word:hover`）同步升级为无重排磨砂光晕胶囊；完整覆盖 `prefers-reduced-motion: reduce`。

---

## 5. 验证结果

1. **真实 Chromium 视觉截图验收**：在用户截图原图（高亮白色背景）、多彩视频、暗色字幕侧栏与浅色模式四象限下验证，暗/浅玻璃折射、高光描边、骨架屏、空态与文字对比度均表现理想。
2. **ESLint 检查**（`npm.cmd run lint`）：0 errors, 0 warnings。
3. **TypeScript 类型检查 + 单元测试 + 生产构建**（`npm.cmd run compile`）：
   - `packages/core`、`packages/contract`、`@subjump/extension` 全部通过 `tsc --noEmit`；
   - Vitest **10/10** 测试文件、**84/84** 用例全部通过；
   - WXT 生产构建在 2.53s 完成（总包 4.09 MB）。
4. **打包与本地扩展目录更新**（`npm.cmd run zip`）：
   - 生成 `release/subjump-0.2.1-chrome.zip`（3.35 MB）与 `release/subjump-0.2.1-edge.zip`；
   - 自动清空并重新解压到 `E:\SubJump\release\subjump-0.2.1-chrome`。

---

## 6. 经验与后续风险

- **避免嵌套 `backdrop-filter`**：Chromium 下若子元素与带 `backdrop-filter` / `overflow: hidden` 的父容器同时启用背滤，内层采样会失效且拖慢合成；因此背滤统一落在 `.sj-dict-card` 根壳，内部按钮与胶囊使用高光渐变与细边模拟玻璃折光。
- **避免高度跳变时过渡 `top`**：卡片在 `placement="top"` 且加载完成后高度增长时，若对 `top` 施加 CSS 过渡会短暂遮挡下方悬停单词；保持定位瞬时贴合、仅对内容与初显施加弹性动效可彻底规避遮挡。
- **测试提示**：若重载扩展后直接悬停旧标签页里的字幕，Chrome 会因内容脚本上下文失效返回「词库服务未就绪」；在 `chrome://extensions` 刷新扩展后需同步刷新 YouTube 页面即可正常查词。
