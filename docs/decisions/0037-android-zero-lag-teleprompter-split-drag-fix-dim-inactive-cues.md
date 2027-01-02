# 0037 - Android 平板字幕句内进度条零延迟、分栏拖动条跟手修复与非当前字幕暗淡聚焦

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.13` (`versionCode = 19`)
- 影响范围：仅 `E:\SubJump\android`（不动浏览器插件）

## 1. 标题与元信息

本记录归档安卓平板端 `0.3.13` 的三项核心体验修复与增强：消除字幕栏当前句下方进度条长达 1 秒以上的滞后延迟、根治视频与字幕间分栏拖动条不跟手及偶发弹跳 Bug，以及为字幕滚动栏新增默认开启的「非当前字幕暗淡聚焦」效果。

## 2. 问题提出

1. **字幕下方进度条总是慢一拍**：在连续滚动模式下，当前句底部的进度条常常滞后音频约 1 秒左右才动，播放结束后仍未走完。
2. **中间分栏拖动条不跟手且会弹到其他地方**：拖动视频与字幕之间的分隔条时，有时明显不跟手，松手或触碰边缘/多指误触时甚至会突然跳到其他位置。
3. **字幕栏非当前句暗淡效果**：希望字幕滚动栏中除当前播放句外的其他字幕默认保持暗淡，只有轮到该句播放时才点亮恢复正常颜色。

## 3. 初始假设与备选方案

### 3.1 字幕下方进度条延迟
- **初始假设**：原以为只是 `animateFloatAsState` 动画偏慢。
- **实际根因（两层叠加）**：
  1. [index.ts](../../android/bridge/src/index.ts) 中 `pushPlaybackState()` 仅在 `wholeSecond !== lastSentSecond`（每整 1 秒）、切句或暂停变化时才向原生端发送 `currentTime`，导致 `currentTimeFlow` 在句内每 1000ms 才跳变一次；
  2. [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt) 中的 `TeleprompterProgressBar` 又对这个 1Hz 信号套了一层 `spring(dampingRatio = 1f, stiffness = 90f)`（约 600ms 衰减时间），两层叠加造成最高 ~1.6 秒延迟。
- **最终方案**：无需将桥接 IPC 暴力提升至 60Hz 消耗电量，而是在 `TeleprompterProgressBar` 内用 `withFrameNanos` 实现 **120Hz 线性帧时钟外推**：每次收到 `currentTimeFlow` 锚点（切句瞬间 <32ms 到达 + 每秒同步）立即校准 `anchorTime/anchorNanos`，播放时按 `playbackRate` 在绘制层 `graphicsLayer` 中以 120Hz 零重组推进 `scaleX`，暂停时瞬时定格。

### 3.2 分栏拖动条不跟手与弹跳 Bug
- **排查根因（三处叠加）**：
  1. [SplitDragHandle.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt) 原先用 `detectHorizontalDragGestures` / `detectVerticalDragGestures` 累加相对 `dragAmount`；当手指拖过 `minRatio/maxRatio` 边界再折返时，因每帧都被 `coerceIn` 截断导致指位与基准线脱节漂移；且平板手掌/多指误触或 touch-slop 释放时 `dragAmount` 会突发大跳变，造成拖动条“弹到别处”。
  2. 独立的第二个 `pointerInput { detectTapGestures(onDoubleTap) }` 与拖拽手势竞争事件。
  3. `SplitDragGuideOverlay` 用 `widthPx * ratio` 绘制预览线，而 `Row` 实际扣除 `18dp` 手柄宽后按 `(widthPx - 18dp) * ratio + 9dp` 布局，导致松手瞬间位置跳变。
- **最终方案**：重写为单指针 `awaitEachGesture` + `awaitFirstDown` + `drag(down.id)`，结合 `onGloballyPositioned { positionInWindow() }` 实时计算手指在舞台容器内的**绝对坐标比例**（严格锁死单指 `down.id` 免疫掌压/多指，免疫边界漂移，内置无冲突双击复位），并将 `SplitDragGuideOverlay` 预览线对齐至松手后的精确像素中心。

### 3.3 非当前字幕暗淡聚焦
- **方案**：新增持久化配置 `dimInactiveCues: Boolean = true`（默认开启，支持在设置页与快捷设置中随时开关），在所有滚动模式（`SPRING` / `TELEPROMPTER` / `DEADZONE`）下生效：非当前句柔和暗淡至 `alpha = 0.36f`，仅当前播放句（以及单句循环/正在选词句）以 `1.0f` 全亮呈现，配合 `stiffness = 420f` 无过冲弹簧实现干脆的聚光灯切换。

## 4. 排查与研究过程

1. 审计 [index.ts](../../android/bridge/src/index.ts) 第 2148–2260 行 `pushPlaybackState()` 与 `syncRafLoop()`，确认 30Hz rAF 循环仅在整秒变化时派发 `playback` 事件。
2. 审计 [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt) 第 950–1010 行及第 2411–2436 行，定位 `TeleprompterProgressBar` 的 `stiffness = 90f` 弹簧延迟及原 `depthAlpha` 仅在 `SPRING` 模式生效且对比度过弱（相邻句 `0.78f`）。
3. 审计 [SplitDragHandle.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt) 与 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 分栏布局，定位相对增量漂移、双 `pointerInput` 竞争与预览线偏移三处根因。

## 5. 最终方案

- [SplitDragHandle.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt) & [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：升级为单指绝对窗口坐标追踪 + 像素级对齐预览线 + 内置双击复位，手柄触控区增宽至 `20dp`；透传 `stageOriginInWindowPx`、`playback.paused`、`playback.playbackRate`。
- [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)：
  - 重写 `TeleprompterProgressBar` 为 `withFrameNanos` 120Hz 零延迟线性帧时钟；
  - 接入 `settings.dimInactiveCues` 全模式暗淡聚焦（非当前句 `0.36f`，当前句 `1.0f`），并在快捷设置「字幕」页添加开关。
- [Models.kt](../../android/app/src/main/java/com/subjump/tablet/model/Models.kt)、[SettingsStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt)、[SettingsScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)：新增并持久化 `dimInactiveCues = true`，在「设置 → 字幕与阅读」暴露开关。
- [build.gradle.kts](../../android/app/build.gradle.kts) & [SubJumpViewModelHelpersTest.kt](../../android/app/src/test/java/com/subjump/tablet/viewmodel/SubJumpViewModelHelpersTest.kt)：升级至 `0.3.13` (`versionCode = 19`) 并补充默认值单测。

## 6. 验证结果

- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：全部单元测试、Kotlin 编译与 R8 Release 打包通过。
- `adb install -r`：覆盖安装 `0.3.13` (`versionCode = 19`) 至已连接平板。

## 7. 经验与后续风险

- 对于低频心跳（如 1Hz）驱动的高频视觉进度条，不应叠加低刚度弹簧（必然滞后），而应使用基于单调时钟 `withFrameNanos` 的本地线性插值 + 锚点校准，既零延迟又零 IPC 负担。
- 拖拽分割线务必使用**单指针 ID 锁定 + 绝对容器坐标映射**，切忌累加相对 `dragAmount`，否则在越界折返与平板掌压误触场景必然出现漂移或瞬移。

## 后续修复（2027-01-02 · `0.3.14` / `versionCode = 20`）

- **用户反馈**：`TeleprompterProgressBar` 基于 `withFrameNanos` 线性外推的改动存在异常，要求退回字幕下方进度条实现。
- **改动**：完整回退 [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt) 中 `TeleprompterProgressBar` 与 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 的 `isPaused`/`playbackRate` 透传至原稳定实现；保留 `SplitDragHandle` 单指绝对坐标修复与 `dimInactiveCues` 非当前字幕暗淡聚焦功能；版本号更新为 `0.3.14` (`versionCode = 20`)。

## 后续修复（2027-01-02 · `0.3.15` / `versionCode = 21`）

- **用户澄清**：上一条“退回”指 `0.3.13` 中字幕进度条往前走过头后、在 1 秒锚点到达时**往回弹退**再继续往前走的 Bug（根因：本地时钟外推略快于真实视频时间，收到整秒 `currentTime` 锚点时被强行拉回）。
- **根治方案**：
  - [index.ts](../../android/bridge/src/index.ts)：在播放态按 ~20Hz（每 48ms）发送超轻量 `{ type: 'timeTick', currentTime }`（毫秒 3 位精度）并在 `wordProgress` 附带 `currentTime`，零多余状态拷贝。
  - [SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)：`timeTick` 与 `wordProgress` 直接写入独立 `_playbackTimeSec`（`PlaybackClockPill` 按整秒 `derivedStateOf` 仍仅 1Hz 重组，不触发任何多余布局）。
  - [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)：`TeleprompterProgressBar` 直接由 20Hz 真实 `<video>.currentTime` 驱动，采用 `Animatable` + `tween(55ms, LinearEasing)` 平滑线性推进，并加入单调保护（仅真实向后拖动/重播 ≥ 0.35s 时回弹，正常播放绝对不会倒退），既零延迟又不倒退。


