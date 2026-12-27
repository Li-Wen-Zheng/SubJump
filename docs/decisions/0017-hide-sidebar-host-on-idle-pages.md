# 0017 · 修复 YouTube 非视频页侧栏宿主隐形遮挡右侧点击区域

- **状态**：已解决
- **日期**：2026-12-27
- **相关文件**：
  - [extension/src/ui/layout.ts](../../extension/src/ui/layout.ts)
  - [extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)
  - [extension/src/content/controller.ts](../../extension/src/content/controller.ts)
- **相关 ADR / 决策记录**：[0007-ui-layout-perf-and-modular-agents-docs.md](./0007-ui-layout-perf-and-modular-agents-docs.md)

---

## 1. 问题提出

用户反馈在 YouTube 首页（`https://www.youtube.com/`）右侧一整列视频卡片区域完全无法点击，怀疑由 SubJump 扩展导致。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 内容脚本匹配范围 | 将 `youtube.content.ts` 的 `matches` 缩窄为 `*://*.youtube.com/watch*` | YouTube 是单页应用（SPA），从首页点击进入 `/watch` 不会重新注入 content script，会导致首次从首页点进视频时扩展完全不启动 | 保持 `*://*.youtube.com/*` 注入，在 UI 布局层严格根据 `state.phase !== 'idle'` 控制宿主容器显隐与交互 |
| 仅改 `pointer-events: none` | 保持 `#subjump-ui-sidebar` 在 `idle` 态 `display: block` 仅关闭 `pointer-events` | 若页面恰巧存在 `#secondary` 容器，嵌入态宿主仍会占据空白高度破坏原页排版 | 在 `phase === 'idle'` 或 `!sidebarVisible` 时统一调用 `hideSidebar()`，同时设置 `display: none` 与 `pointerEvents: 'none'` |

---

## 3. 排查与研究过程

1. 检查 [extension/src/entrypoints/youtube.content.ts](../../extension/src/entrypoints/youtube.content.ts)：扩展在 `*://*.youtube.com/*` 全站注入，在 YouTube 首页、搜索页、频道页等非 `/watch` 页面也会挂载 3 个 Shadow DOM 宿主并启动 `SubjumpUiLayout`。
2. 检查 [extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)：React 渲染层已正确判断 `const showSidebar = state.sidebarVisible && state.phase !== 'idle'`，因此在非视频页（`phase === 'idle'`）不会渲染任何侧栏内容，宿主内部完全透明。
3. 检查 [extension/src/ui/layout.ts](../../extension/src/ui/layout.ts)：`SubjumpUiLayout` 的 `applySidebarFloating`、`syncSidebarDocked`、`syncSidebarFullscreen` **仅判断了 `state.sidebarVisible`，遗漏了 `state.phase !== 'idle'`**。
   - 在 YouTube 首页没有 `#secondary-inner` / `#secondary`，`syncSidebarDocked()` 会自动回退到 `applySidebarFloating()`；
   - 由于 `sidebarEnabled` 默认为 `true`，`#subjump-ui-sidebar` 被设为 `position: fixed; top: 64px; right: 0; bottom: 0; width: ${sidebarWidth}px; z-index: 2147483000; pointer-events: auto; display: block`；
   - 结果在所有非视频页右侧形成一块透明但拦截全部鼠标事件的「隐形墙」，范围与用户截图红框完全吻合。
4. 顺带排查关联路径：
   - `syncOverlay()` 在非 `ready` 态未显式隐藏 `#subjump-ui-overlay`；
   - `App.tsx` 的全屏「展开字幕栏」浮标（`.sj-fab`）未判断 `state.phase !== 'idle'`；
   - `controller.ts` 的 `loadVideo()` 在非视频页会先同步写入一次 `phase: 'loading'` 再改为 `phase: 'idle'`，存在瞬时误触发风险。

---

## 4. 最终方案

1. **[extension/src/ui/layout.ts](../../extension/src/ui/layout.ts)**：
   - 新增 `hideSidebar()`，将 `#subjump-ui-sidebar` 的 `display` 置为 `'none'`、`pointerEvents` 置为 `'none'`、`dataset.mode` 置为 `'hidden'`；
   - 在 `update()` 中统一计算 `shouldShowSidebar = state.sidebarVisible && state.phase !== 'idle'`，为 `false` 时直接调用 `hideSidebar()`；同时在 `applySidebarFloating` / `syncSidebarDocked` / `syncSidebarFullscreen` 内部也保留 `state.phase !== 'idle'` 防御判断；
   - `syncOverlay()` 增加 `state.phase !== 'ready'` 判断，非就绪态隐藏 `#subjump-ui-overlay` 并保持 `pointerEvents: 'none'`。
2. **[extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)**：
   - 全屏「展开字幕栏」浮标条件增加 `state.phase !== 'idle'`。
3. **[extension/src/content/controller.ts](../../extension/src/content/controller.ts)**：
   - `loadVideo()` 先解析 `ctx = this.contextFromLocation()`，非视频页直接进入 `phase: 'idle'`，不再瞬时闪过 `phase: 'loading'`。

---

## 5. 验证结果

- `npm.cmd run lint`：通过（0 errors）。
- `npm.cmd run compile`：`typecheck` 通过、`vitest` 11 个测试文件 / 92 项测试全部通过、`wxt build` 构建成功。
- `npm.cmd run zip`：已重新生成 `release/subjump-0.3.0-chrome.zip`、`release/subjump-0.3.0-edge.zip` 并解压更新至 `release/subjump-0.3.0-chrome`。

---

## 6. 经验与后续风险

- **经验**：当 React 渲染层（`App.tsx`）与宿主容器布局层（`layout.ts`）分拆维护时，显隐条件（特别是 `phase === 'idle'`）必须保持单一事实来源或严格对齐，避免出现「内容未渲染但宿主容器仍 `display: block; pointer-events: auto`」的隐形遮罩 Bug。
- **后续风险**：若未来新增其他全站 SPA 站点支持或新的非视频态 `phase`，需同步检查 `layout.ts` 的 `shouldShowSidebar` 与 `syncOverlay` 条件，确保不会在非播放页残留可点击宿主。
