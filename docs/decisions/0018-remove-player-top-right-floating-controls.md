# 0018 · 移除播放器右上角微控条与全屏「展开字幕栏」浮标

- **状态**：已解决
- **日期**：2026-12-27
- **相关文件**：
  - [extension/src/ui/Overlay.tsx](../../extension/src/ui/Overlay.tsx)
  - [extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)
  - [extension/src/ui/styles.ts](../../extension/src/ui/styles.ts)
- **相关 ADR / 决策记录**：[0007-ui-layout-perf-and-modular-agents-docs.md](./0007-ui-layout-perf-and-modular-agents-docs.md)、[0017-hide-sidebar-host-on-idle-pages.md](./0017-hide-sidebar-host-on-idle-pages.md)

---

## 1. 问题提出

用户在全屏观看 YouTube 视频时，画面右上角常驻两个悬浮控件（侧栏收起时的微控条 `.sj-player-mini` 与全屏「展开字幕栏」按钮 `.sj-fab`）且彼此重叠、遮挡画面，要求彻底移除，不再显示。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 保留其一或改为悬停渐显 | 仅删除 `.sj-fab` 或仅在鼠标移动到右上角时渐显 | 用户明确要求「不要再有了」，且收起侧栏 / 全屏看片时希望画面保持纯净无浮动按钮 | 彻底移除 `.sj-player-mini` 与 `.sj-fab` 及其对应 CSS，用户仍可通过快捷键或扩展 Popup 随时切换侧栏与字幕 |

---

## 3. 排查与研究过程

1. 定位截图右上角红框元素：
   - [extension/src/ui/Overlay.tsx](../../extension/src/ui/Overlay.tsx) 中的 `.sj-player-mini`（`top: 12px; right: 12px`），在 `!state.sidebarVisible` 时渲染字幕开关、译文开关、单句循环、播放/暂停与展开侧栏图标；
   - [extension/src/ui/App.tsx](../../extension/src/ui/App.tsx) 中的 `.sj-fab`（`top: 14px; right: 14px`），在 `fullscreen && !state.sidebarVisible` 时渲染「展开字幕栏」胶囊按钮；
   - 全屏收起侧栏时两者在右上角完全重叠。
2. 检查全仓引用与 `scripts/smoke.mjs` 契约选择器：两者均未被冒烟测试或其他页面依赖，可安全移除。

---

## 4. 最终方案

1. **[extension/src/ui/Overlay.tsx](../../extension/src/ui/Overlay.tsx)**：删除 `.sj-player-mini` 工具条及其不再使用的图标/格式化导入与 `actions` prop，仅保留播放器底部字幕层（`.sj-overlay`）。
2. **[extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)**：移除全屏 `.sj-fab`「展开字幕栏」按钮及传给 `Overlay` 的 `actions` prop。
3. **[extension/src/ui/styles.ts](../../extension/src/ui/styles.ts)**：清理不再使用的 `.sj-player-mini`、`.sj-mini-sep`、`.sj-mini-btn`、`.sj-mini-expand` 与 `.sj-fab` 样式规则。

---

## 5. 验证结果

- `npm.cmd run lint`：通过（0 errors）。
- `npm.cmd run compile`：`typecheck` 通过、`vitest` 11 个测试文件 / 92 项测试全部通过、`wxt build` 构建成功。
- `npm.cmd run zip`：已重新生成 `release/subjump-0.3.0-chrome.zip`、`release/subjump-0.3.0-edge.zip` 并解压更新至 `release/subjump-0.3.0-chrome`。

---

## 6. 经验与后续风险

- **经验**：播放器内悬浮控件容易与全屏观看沉浸感冲突，且不同 Shadow host（`overlay` 与 `global`）各自定位在右上角极易互相重叠。
- **后续风险**：移除右上角浮标后，用户在收起侧栏或全屏模式下需通过快捷键（默认 `S` 切换侧栏、`O` 切换字幕层）或浏览器工具栏 Popup 重新展开侧栏；如后续有强需求可考虑仅在设置中作为默认关闭的可选项提供。
