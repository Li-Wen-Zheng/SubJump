# 0039 - Android 进度条气泡防遮挡、逐词拆文字居中与低开销实时跟手分栏拖动

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.17` (`versionCode = 23`)
- 影响范围：仅 `E:\SubJump\android`（不动浏览器插件）

## 1. 标题与元信息

本记录归档安卓平板端 `0.3.17` 的三项视觉与交互修复：彻底解决底部播放进度条拖动时时间气泡被视频遮挡的问题、修正右侧字幕卡「逐词拆」文字偏下的垂直对齐，并将横竖屏分栏拖动从“分离预览线”升级为低性能开销的实时跟手分栏调整。

## 2. 问题提出

1. **底部进度条拖动时间气泡被遮挡**：在底部快捷键栏上方的全宽播放进度条上拖动时，上方弹出的时间气泡被上方的视频区域裁切/遮挡看不见。
2. **「逐词拆」三个字偏下未居中**：右侧字幕栏当前句右上角的「逐词拆」胶囊内文字偏向底部，未与图标和按钮框垂直居中。
3. **竖屏分栏拖动条位置错位 & 改为低开销实时跟手**：此前依赖独立遮罩层 `SplitDragGuideOverlay` 绘制预览线与比例标签，竖屏时体验割裂且存在偏移，希望拖动时直接实时看到上下视频与字幕区域同步缩放，同时控制性能开销。

## 3. 初始假设与备选方案

- **进度条时间气泡**：此前使用负 Y 轴 `.offset { IntOffset(pillX, -34.dp) }` 绘制在 `ControlDock` 的 `14dp` 容器内，向上溢出区域被上方 `GeckoView`（`SurfaceView`）覆盖。改为独立的 `Popup(focusable = false, clippingEnabled = false)`，位于独立 Android Window 层，100% 浮于视频层之上、绝不裁切。
- **「逐词拆」文字居中**：原父行高仅 `22dp`，而默认中文字体 `includeFontPadding = true` 叠加 `vertical = 2.5dp` 内边距导致文字下沉。将父行高微调至 `24dp`、按钮锁定 `23dp`（与左侧圆形复制/循环键等高），并为文字设置 `PlatformTextStyle(includeFontPadding = false)` 与 `LineHeightStyle(Center, Trim.Both)`。
- **实时跟手分栏拖动与性能控制**：
  - 放弃全屏暗色遮罩与分离预览线，拖动时直接将 `dragPreviewRatio` 驱动 `Modifier.weight(activeRatio)`，使视频区、分隔条自身与字幕区三者同步实时缩放；
  - 因为分隔条在拖动期间自身会移动，通过 `handleCoords.localToWindow(change.position)` 实时换算手指在物理窗口中的绝对坐标，减去舞台起点后映射为精确 `weight` 比例，1:1 紧贴指尖绝不震荡；
  - **性能开销控制**：(1) 实时拖动按 `>= 0.004f`（约 4–5px 步进）量化节流，避免每像素触发冗余 `SurfaceView` 重建；(2) 拖动期间不写 `SharedPreferences`、不改动 `layoutNonce`（不触发额外 `forceResize()` IPC），仅松手时一次性提交持久化；(3) 取消全屏半透明遮罩重绘，仅在手柄旁弹出极轻量的 `Popup` 比例提示胶囊。

## 4. 排查与研究过程

1. 核查 [ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt) `InteractiveTimelineScrubber` 负偏移气泡在 `SurfaceView` 下方被遮挡的层级问题。
2. 核查 [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt) `CueCard` 元数据行高与 `Text` 默认字体内边距导致的文字下沉。
3. 核查 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) `PersistentWebViewHost` 的 `layoutNonce` 机制，确认保持 `layoutNonce` 指向已提交比例即可在不触发频繁 `requestLayout()` / IPC 的前提下实现低开销实时分栏。

## 5. 最终方案

- [ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)：`InteractiveTimelineScrubber` 拖动时间气泡改用 `Popup` 窗口悬浮显示。
- [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)：修正 `CueCard` 顶栏高度（`24dp`）与「逐词拆」按钮高度（`23dp`）及去字体上下留白居中排版。
- [SplitDragHandle.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt) & [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：移除全屏遮罩 `SplitDragGuideOverlay`，升级为单指 `localToWindow` 实时跟手缩放 + `0.004f` 量化节流 + 松手一次性持久化 + 轻量化 `Popup` 比例胶囊。
- [build.gradle.kts](../../android/app/build.gradle.kts)：升级至 `versionCode = 23`、`versionName = "0.3.17"`。

## 6. 验证结果

- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：全部单元测试、编译与 R8 Release 打包通过。
- `adb install -r`：覆盖安装 `0.3.17` (`versionCode = 23`) 至已连接平板。

## 7. 经验与后续风险

- 凡需要向上溢出覆盖 `AndroidView`（尤其是 `GeckoView` / `SurfaceView`）的提示气泡（进度条时间、倍速微调 HUD、拖动比例胶囊），必须使用 `Popup`，不可使用负值 `Modifier.offset`。
- 实时拖动 `AndroidView` 分栏时，配合 `localToWindow` 坐标换算 + `~4px` 量化阈值 + 仅松手写磁盘，可兼顾 1:1 实时跟手与流畅帧率。
