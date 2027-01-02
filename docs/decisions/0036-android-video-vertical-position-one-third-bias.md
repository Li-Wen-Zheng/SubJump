# 0036 - Android 平板视频上下留白比例默认上 1/3 下 2/3 并支持设置调节

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.12` (`versionCode = 18`)
- 影响范围：仅 `E:\SubJump\android`（不动浏览器插件）

## 1. 标题与元信息

本记录归档安卓平板端 `0.3.12` 新增的横竖屏视频画面纵向留白比例配置：将默认视频上下留白由居中 `1:1`（`50% / 50%`）调整为 **上 `1/3`、下 `2/3`**（`33.33% / 66.67%`），为底部双语字幕层腾出更充裕的无遮挡黑边区域，并在设置页与快捷设置弹窗中支持自由调节。

## 2. 问题提出

在平板横屏（左 62% 视频）与竖屏（上方视频）分栏模式下，16:9 视频画面上下通常存在留白黑边，默认上下等分居中。用户希望改为**上面占 1/3、下面占 2/3** 作为默认布局，并可在设置中按个人习惯自由调整。

## 3. 初始假设与备选方案

- **备选方案 A**：在 Kotlin/Compose 层通过 `offset` 或顶部/底部 `Spacer` 压缩 `GeckoView` 容器。
  - 缺点：会裁剪或偏移 YouTube 原生进度条与 `#subjump-player-overlay` 底部字幕层，且无法感知视频实际宽高比（当视频本身为竖屏或铺满高度时会产生多余黑边）。
- **备选方案 B（采用）**：在 [index.ts](../../android/bridge/src/index.ts) 中直接对 `video.html5-main-video` 应用纯 CSS `object-fit: contain; object-position: center var(--sj-video-pos-y, 33.33%)`（同时同步 `.ytp-cued-thumbnail-overlay-image` 的 `background-position`），全屏态自动恢复 `center center`。
  - 优点：CSS 规范中 `object-position: center Y%` 对 `object-fit: contain` 的替换元素恰好将剩余纵向留白按 `Y% : (100 - Y)%` 精确分配；当 `Y = 33.33%` 时严格等于“上 1/3、下 2/3”；当无纵向留白时自动归零无裁切；横竖屏天然通用、纯 GPU 合成零重排成本；且 `#subjump-player-overlay` 仍保持在播放器底部，刚好落入下方的 `2/3` 黑边区。

## 4. 排查与研究过程

1. 定位 [index.ts](../../android/bridge/src/index.ts) 第 1127–1136 行 `html.subjump-study-mode #movie_player video.html5-main-video` 样式，确认其原本已使用 `object-fit: contain` 铺满 `#movie_player`。
2. 核查原生设置下发链路：`AppSettings.videoVerticalBias` → `SettingsStore` → `SubJumpViewModel.pushOverlayConfig()` → `YouTubeWebViewController.setOverlayConfig()` → `index.ts` `setOverlayConfig()` 更新 `document.documentElement.style.setProperty('--sj-video-pos-y', ...)`，可在播放过程中实时生效而无需重载页面。

## 5. 最终方案

1. **Web 桥接层（[index.ts](../../android/bridge/src/index.ts)）**：
   - 为 `video.html5-main-video` 添加 `object-position: center var(--sj-video-pos-y, 33.33%) !important`，为预加载封面 `.ytp-cued-thumbnail-overlay-image` 添加对应 `background-position`；全屏状态（`.ytp-fullscreen` / `:fullscreen`）自动恢复 `center center`。
   - 扩展 `setOverlayConfig` 接收 `videoVerticalBias`（`0..1`）并实时写入 `--sj-video-pos-y`；通过 `npm.cmd run android:bridge` 重新生成 `subjump-bridge.js`。
2. **数据模型与持久化**：
   - [Models.kt](../../android/app/src/main/java/com/subjump/tablet/model/Models.kt)：`AppSettings` 新增 `videoVerticalBias: Float = 1f / 3f`。
   - [SettingsStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt)：新增持久化键 `video_vertical_bias` 及 `[0.0f, 1.0f]` 边界约束。
   - [YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt) 与 [SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)：将 `videoVerticalBias` 接入 `setOverlayConfig` 实时同步链路。
3. **设置与快捷设置 UI**：
   - [SettingsScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)（`布局与浮窗` → `视频与字幕分栏`）：新增「视频上下留白分配（横竖屏通用）」，提供「靠顶 15% / 上 1/3 / 居中 1:1 / 偏下 2/3」四档快捷按钮与 `0%–100%` 精细滑动条（靠近 `1/3`、`1/2`、`2/3` 自动磁吸）。
   - [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)（快捷设置 → `外观`）：同步提供「靠顶 / 上 1/3 / 居中 / 偏下」四档实时切换。
4. **版本与单元测试**：
   - [build.gradle.kts](../../android/app/build.gradle.kts)：升级至 `versionCode = 18`、`versionName = "0.3.12"`。
   - [SubJumpViewModelHelpersTest.kt](../../android/app/src/test/java/com/subjump/tablet/viewmodel/SubJumpViewModelHelpersTest.kt)：补充 `videoVerticalBias` 默认值 `1/3` 断言。

## 6. 验证结果

- `npm.cmd run android:bridge`：重新打包 `subjump-bridge.js` 成功。
- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：编译、单元测试与 Release 混淆打包通过。
- `adb install -r`：覆盖安装 `0.3.12` (`versionCode = 18`) 至已连接平板。

## 7. 经验与后续风险

- 使用 CSS `object-position` 分配 `object-fit: contain` 的留白，比外层位移容器更贴合视频真实比例：不同宽高比视频（16:9、21:9、4:3）均能自动按精确比例分配上下留白，不会出现黑边溢出或遮挡播放器控件。
- 后续若用户希望横屏与竖屏各自独立设置不同的纵向留白比例，可沿用 `SubtitleSizes` 的横竖屏双字段模式平滑扩展。
