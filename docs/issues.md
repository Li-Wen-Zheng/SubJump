# 问题与修复记录

## 1. 扩展刷新后仍运行旧代码（构建目录与发布解压目录不同步）

- **日期**：2026-12-06
- **现象**：修改代码并执行 `npm.cmd run build` 后，在 `chrome://extensions` 点击刷新扩展，页面依然没有生效。
- **根因**：
  1. `npm.cmd run build` 仅输出到 `extension/.output/chrome-mv3`，不会更新 `release/subjump-<version>-chrome`（以及 `.zip` 发布包）；若浏览器从 `release/subjump-<version>-chrome` 加载未打包扩展，刷新后仍加载旧构建。
  2. MV3 扩展重新加载后，已打开的视频标签页不会自动重注入新版 content script，需刷新视频页。
- **处理**：
  - 发布/测试解压目录时同步执行 `npm.cmd run zip` 并将 `extension/.output/chrome-mv3` 同步到 `release/subjump-0.1.0-chrome`。
  - 每次重载扩展后刷新目标视频页面（F5）。

---

## 2. 跨行拆句割裂与跳句高亮回退

- **日期**：2026-12-06
- **现象**：
  1. YouTube 等字幕为控制单屏长度，常将同一句拆成多条独立时间段（Cue），导致侧栏跳句和机翻上下文被割裂。
  2. 点击下一句或跳句后，视频已停在目标时间点附近，但侧栏高亮偶发退回上一句。
- **根因**：
  1. 解析器按原始事件逐条生成 `Cue`，未在进入 `CueIndex` 前做合句归并。
  2. `SubjumpController.seekToIndex` 仅偏移 `cue.start + 0.01s` 并立即调用 `runTick()`；在 MSE 播放器帧对齐或 `seeking` 未完成时，`video.currentTime` 可能略小于 `cue.start`，导致 `highlightIndexAt` 回退到上一句。
- **处理**：
  - 在 `packages/core/src/cues.ts` 新增 `mergeSentenceCues`（基于句末标点、停顿间隔、时长与视觉长度上限合并，保留词级时间戳），并在设置中新增默认开启的 `mergeSentences`（「智能合并断句」）开关。
  - 在 `extension/src/content/controller.ts` 中调整跳转偏移并在 `seekToIndex` / `runTick` 增加 `pendingSeek` 保护窗口；同时在 `extension/src/ui/App.tsx` 为虚拟列表增加 `state.cues` 变化时的重新测量，在 `extension/src/ui/styles.ts` 将视频浮层行数限制从 2 行放宽到 4 行。
