# 0019 · YouTube 影院模式字幕侧栏并排停靠右侧

- **状态**：已解决
- **日期**：2026-12-27
- **相关文件**：
  - [extension/src/ui/layout.ts](../../extension/src/ui/layout.ts)
  - [extension/src/ui/styles.ts](../../extension/src/ui/styles.ts)
- **相关 ADR / 决策记录**：[0017-hide-sidebar-host-on-idle-pages.md](./0017-hide-sidebar-host-on-idle-pages.md)

---

## 1. 问题提出

在 YouTube 影院模式（Theater Mode）下，YouTube 会把 `#secondary-inner` 移到播放器正下方，导致 SubJump 字幕栏跟着掉到视频下面，用户无法边看视频边浏览字幕列表；用户希望影院模式下字幕栏固定停靠在视频右侧并排显示。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 浮层覆盖右侧 | 在影院模式直接走 `applySidebarFloating`（`position: fixed; right: 0`） | 会直接盖住影院视频右侧画面以及播放器右下角的字幕/设置/影院/全屏按钮，且向下滚动看评论时会遮挡页面右栏 | 将 `#subjump-ui-sidebar` 挂载到 `#full-bleed-container` 右侧，采用 Flex 横向并排布局让播放器与字幕栏各占左右，零遮挡且随页面自然滚动 |
| 注入全局 `<style>` 覆盖布局 | 仅通过 `<style>` 标签写 `#full-bleed-container` 样式 | 页面 CSP 可能拦截 `<style>`，且不同版本 YouTube 节点样式优先级不一致 | 直接操作 `#full-bleed-container` 与 `#player-full-bleed-container` 内联样式，并记录原始属性值，退出影院模式/收起侧栏/全屏/卸载时完整还原 |

---

## 3. 排查与研究过程

1. 影院模式下 YouTube 会在 `ytd-watch-flexy`（或 `ytd-watch-grid`）上设置 `theater` 属性（且非 `fullscreen`），播放器位于 `#full-bleed-container` -> `#player-full-bleed-container` 中，而 `#secondary-inner` 被推到 `#columns` 下方。
2. 原 [extension/src/ui/layout.ts](../../extension/src/ui/layout.ts) 中 `syncSidebarDocked()` 只要检测到 `#secondary-inner` 宽高有效就直接插入，未区分影院模式，因此字幕栏被塞进视频下方。
3. 将 `#full-bleed-container` 设为 `display: flex; flex-direction: row; align-items: stretch`、`#player-full-bleed-container` 设为 `flex: 1 1 0%; min-width: 0; width: auto`，再将 `#subjump-ui-sidebar` 以 `flex: 0 0 auto; width: ${sidebarWidth}px; height: 100%` 挂入 `#full-bleed-container` 末尾：
   - 字幕栏与影院播放器顶部/底部完全齐平，不遮挡顶部导航栏与播放器右下角控制按钮；
   - 拖拽 `.sj-resizer` 调整侧栏宽度时可实时联动缩放播放器宽度；
   - 切换进入/退出影院模式或改变宽度后主动触发一次 `window.dispatchEvent(new Event('resize'))`，确保 YouTube 原生 `<video>` 与底部进度条立刻重新计算尺寸。

---

## 4. 最终方案

1. **[extension/src/ui/layout.ts](../../extension/src/ui/layout.ts)**：
   - 新增 `isTheaterMode()` 与 `theaterContainers()` 识别 YouTube 影院模式及其 `#full-bleed-container` / `#player-full-bleed-container`；
   - 新增 `syncSidebarTheater()`，以 Flex 并排方式将 `#subjump-ui-sidebar`（`data-mode="theater"`）挂载到播放器右侧，并在首次进入或宽度变化后通知播放器 `resize`；
   - 新增 `saveAndApplyStyle()` / `restoreTheaterLayout()`，在退出影院模式、收起侧栏、进入全屏、离开视频页或卸载时无残留还原原始内联样式；若影院容器不可用则回退到 `applySidebarFloating()`，不再掉到视频下方。
2. **[extension/src/ui/styles.ts](../../extension/src/ui/styles.ts)**：
   - 为 `:host([data-mode="theater"]) .sj-sidebar` 复用无圆角右侧贴边样式，并保留左侧 `.sj-resizer` 拖拽改宽能力。

---

## 5. 验证结果

- `npm.cmd run lint`：通过（0 errors）。
- `npm.cmd run compile`：`typecheck` 通过、`vitest` 11 个测试文件 / 92 项测试全部通过、`wxt build` 构建成功。
- `npm.cmd run zip`：已重新生成 `release/subjump-0.3.0-chrome.zip`、`release/subjump-0.3.0-edge.zip` 并解压更新至 `release/subjump-0.3.0-chrome`。

---

## 6. 经验与后续风险

- **经验**：在 YouTube 影院模式中直接利用 `#full-bleed-container` 做 Flex 左右分栏，并配合 `window` `resize` 事件通知播放器重排，比 `position: fixed` 浮层更自然，不会遮挡视频画面与播放器右下角控制按钮。
- **后续风险**：若 YouTube 未来重构影院模式 DOM（移除 `#full-bleed-container` 或改变 `#player-full-bleed-container` 父子关系），代码会自动回退到 `applySidebarFloating()` 保证侧栏仍在右侧，届时只需更新 `theaterContainers()` 选择器即可恢复无缝并排。
