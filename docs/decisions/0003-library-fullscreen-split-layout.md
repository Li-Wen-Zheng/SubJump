# 离线视频播放页改为全屏左右分栏布局

- 状态：已解决
- 日期：2026-12-06
- 相关文件：
  - `extension/src/entrypoints/library/App.tsx`
  - `extension/src/ui/page-styles.ts`（复用全局样式变量，未修改）
- 相关 ADR：无

## 问题提出

用户提供离线视频库播放页截图，要求：

> 这个界面优化成左边是视频，右边是字幕，铺满屏幕。

截图中的现状：

- 播放页仍沿用列表页的 `max-width: 1220px` 居中容器，左右两侧留有大面积空白；
- 视频被 `max-height: 70vh` 限制，无法随窗口高度伸展；
- 右侧字幕栏固定 `height: min(78vh, 720px)`，与左侧视频高度不一致；
- 视频下方仍保留完整的大块信息卡，进一步压缩视频可视区域。

原先虽已是「左视频 + 右字幕」两栏，但整体是一个居中卡片式页面，没有铺满浏览器窗口。

## 初始假设与备选方案

1. **仅把容器 `max-width` 去掉**：窗口变宽后左右栏会拉宽，但视频仍受 `70vh` 和字幕栏 `78vh` 限制，纵向依旧留白，不满足「铺满屏幕」。
2. **全局改成 `100vh` 布局**：会影响视频列表页、导入面板等非播放场景，风险大，否决。
3. **把字幕做成视频右侧浮层 / 可折叠抽屉**：交互变化较大，且用户明确要求左右并排，否否决。
4. **播放页单独加 `is-player` 模式类**，只在播放态启用全屏分栏，其余页面保持原样（最终采用）。

## 排查与研究过程

1. 阅读 `App.tsx` 中 `LIBRARY_STYLES`，定位关键约束：
   - `.lib-page { max-width: 1220px; ... }`
   - `.lib-player-layout { grid-template-columns: minmax(0, 1.55fr) minmax(320px, 420px); align-items: start; }`
   - `.lib-video { max-height: 70vh; }`
   - `.lib-sidebar { height: min(78vh, 720px); }`
   - `.lib-video-info { margin-top: 12px; }`
2. 确认播放页与列表页共用同一个 `<main className="lib-page">`，因此不能直接改基础样式，需要通过状态类区分。
3. 检查全仓引用（`lib-page`、`lib-stage`、`lib-sidebar` 等），确认这些类只用于该入口，无测试或其他入口依赖。
4. 考虑窄屏（`max-width: 960px`）下强行 `100vh` 会把视频压得过小，决定全屏规则仅作用于 `min-width: 961px`，窄屏保持上下堆叠并可滚动。

## 最终方案

### 结构变更（`App.tsx`）

1. `<main>` 增加播放态类：

   ```tsx
   className={`lib-page${selectedId && activeMedia ? ' is-player' : ''}`}
   ```

2. 左栏容器补充类名 `lib-player-main`，用于纵向 flex 排布视频区与信息栏。
3. 把视频标题与元信息包进 `.lib-video-head`，方便在全屏模式下与操作按钮同行排布。

### 样式变更

- 分栏比例：`grid-template-columns: minmax(0, 1fr) clamp(340px, 30vw, 560px)`，`align-items: stretch`，右栏随窗口宽度在 340–560px 间自适应。
- 桌面端（`min-width: 961px`）`.lib-page.is-player`：
  - `max-width: none`、`margin: 0`、`height: 100vh`、`padding: 12px 16px 16px`；
  - 改为纵向 flex，`overflow: hidden`，避免整页滚动；
  - `.lib-player-layout { flex: 1; min-height: 0; }` 吃掉头部以外的全部高度。
- 视频区：
  - `.lib-stage { flex: 1; min-height: 0; }`；
  - 视频改为 `width: 100%; height: 100%; max-height: none; object-fit: contain;`，在保持比例的前提下填满左侧区域，多余空间以黑底 letterbox。
- 信息栏：
  - 全屏态改为单行 flex：`.lib-video-head` 占左侧自适应宽度，`.pg-actions` 靠右，按钮内边距略缩小；
  - 标题单行省略，元信息保留。
- 字幕栏：
  - 全屏态 `height: auto; min-height: 0;`，由 grid 拉伸到与左栏同高；
  - `.lib-sb-list` 增加 `min-height: 0`，保证内部列表在满高容器中正常滚动。
- 窄屏（`max-width: 960px`）继续使用原上下堆叠布局，不启用 `100vh` 全屏规则。

## 验证结果

执行 `npm.cmd run compile`：

- 类型检查通过（core / contract / extension）；
- Vitest：9 个测试文件、85 个用例全部通过；
- WXT build 成功，`library` 入口正常产出。

执行 `npm.cmd run zip`：

- `release/subjump-0.1.0-chrome.zip`、`release/subjump-0.1.0-edge.zip` 生成成功；
- `release/subjump-0.1.0-chrome` 已重新解压为最新代码。

验收结论：桌面端播放页在窗口内呈现「左视频、右字幕」满屏分栏；列表页、导入面板与窄屏布局不受影响。视觉效果需用户在 Chrome 中刷新扩展后最终确认。

## 经验与后续风险

- 列表页与播放页共用容器时，用状态类（`is-player`）做场景隔离，比直接修改公共样式更安全。
- `height: 100%` 的视频依赖 flex 父级 `min-height: 0` 才能正确收缩，后续再调整布局时不要移除该约束。
- 右侧字幕栏宽度使用 `clamp(340px, 30vw, 560px)`，超宽屏下字幕行宽不会过长；若后续增加字幕字号设置，可再评估上限。
- 极矮窗口（如高度 < 500px）时，头部、信息栏与字幕栏会进一步挤压视频高度；当前未做特殊适配，属于已知限制。
- 全屏模式下状态提示条仍会占用纵向空间；若后续需要严格满屏，可将提示条改为浮层 toast。
