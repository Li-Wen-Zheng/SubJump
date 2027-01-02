# 0024 - 平板端视频下移裁切与右侧字幕点句双次触发根治（v0.2.3）

- **日期**：2026-12-31
- **关联记录**：[0023-android-tablet-balanced-split-120hz-motion-skeleton.md](./0023-android-tablet-balanced-split-120hz-motion-skeleton.md)
- **版本**：SubJump Tablet `0.2.3`（`versionCode = 5`，`arm64-v8a` Release APK）
- **影响范围**：`android/bridge/src/index.ts`、`android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt`、`android/app/src/main/java/com/subjump/tablet/ui/theme/MotionTokens.kt`、`android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt`、`android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt`、`android/app/build.gradle.kts`

---

## 1. 问题提出

在 OPPO Pad Air 5（`OPD2501`，`2800×1980`，`360 DPI`，120Hz）升级至 `0.2.2` 后，用户真机反馈三个问题：

1. **视频整体下移且底部被挡住**：学习分栏左侧视频上方出现一条灰绿色横条，视频本体向下偏移，底部 YouTube 进度条与控制栏被底部的 `ControlDock` 裁切遮挡（仅露出一半红点）。
2. **右侧点击字幕跳转有时需要点两下**：在右侧字幕栏点击某句字幕准备跳转时，第一次点击偶尔无效，需要再点一次才真正跳转。
3. **整体稳定性与防回归要求**：在根治上述两个问题的同时，排查其他边界隐患并做好细节打磨，确保不引入新 BUG。

---

## 2. 初始假设与备选方案

### 问题一（视频下移裁切）

- **假设 A**：Compose 侧 `GeckoView` 或 `ControlDock` 高度计算有误，导致 `SurfaceView` 越界到 `ControlDock` 后方。
- **假设 B**：Android `GeckoView` 尺寸正确，但 YouTube 网页内部 `ytd-page-manager` 的 `margin-top: var(--ytd-masthead-height, 56px)` 与播放器祖先容器的 `contain / transform / filter` 形成了 `position: fixed` 包含块，把 `#movie_player` 整体下推了 56 CSS px，同时顶部的 `#cinematics` 环境光画布暴露出来。
- **备选方案**：
  - 方案 1（不推荐）：用 JS 给 `#movie_player` 写死负 `top` 偏移——无法兼容不同视频页/原网页切换，且易与 YouTube 动态布局打架。
  - 方案 2（采用）：在 `html.subjump-study-mode` 作用域下将 `--ytd-masthead-height / --ytd-toolbar-height / --ytd-mini-guide-width` 归零、隐藏 `#cinematics` 环境光、用动态祖先标记 `[data-sj-player-ancestor="1"]`（兼容 ShadowRoot 宿主）清除 `#movie_player` 所有祖先容器的 `margin / padding / transform / filter / contain / content-visibility / will-change`，再将 `#movie_player` 以 `position: fixed; inset: 0; width: 100%; height: 100%` 严丝合缝锚定到视口。切回「原网页」时仅需移除 `html.subjump-study-mode`，零内联残留。

### 问题二（右侧点字幕有时需点两下）

- **假设 A**：`InteractiveCueText` 的 `detectTapGestures` 命中区域判断有误，导致部分点击落空。
- **假设 B**：`0023` 引入的 `listState.animateScrollBy(delta, SubJumpMotion.SilkScroll)`（`stiffness = 128f`，默认 `visibilityThreshold = 0.01f` px）在每次切句后让 `LazyListState.isScrollInProgress` 持续 `true` 长达约 1 秒；Compose `Scrollable` 看到 `isScrollInProgress == true` 时会触发 `startDragImmediately = true`，把用户的第一次轻触当成「打断惯性滚动的拖拽」，不仅吃掉 `onClick`，还误发 `DragInteraction.Start` 弹出「回到当前句」。
- **假设 C**：异步 seek 期间，若用户先手动滚走再点句，或 GeckoView MSE seek 时 `video.currentTime` 尚未收敛/按 20ms 音频帧量化回弹到前一句边界，会导致旧句高亮回弹。
- **备选方案**：
  - 方案 1（不彻底）：仅调快 `SilkScroll` 刚度——滚动期间点击依然会被 `animateScrollBy` 吃掉，且会损失 120Hz 丝滑感。
  - 方案 2（采用）：
    1. 将 `smoothGlideToCue` 从阻塞态 `listState.animateScrollBy` 改为基于 `Animatable(0f)` + `listState.dispatchRawDelta(step)` 的非阻塞 120Hz 帧同步滑移，并给 `SilkScroll` 设定 `stiffness = 165f, visibilityThreshold = 0.75f`：程序化跟手滚动期间 `isScrollInProgress` 始终为 `false`，用户随时单点任意字幕卡片都能 100% 一次命中，且绝不会误触 `DragInteraction.Start`。
    2. 同步补齐 `SubJumpViewModel.seekToCue` 乐观状态同步、桥接层 `seekToCue` + 安全偏移（`+0.035s` 限幅）+ 650ms `pendingSeekGuard` 防旧帧回弹，以及 `CueCard` 内统一 `InteractiveCueText` 组合槽位避免 `isActive` 翻转时重建 `pointerInput`。

---

## 3. 排查与研究过程

1. **真机截屏与像素级测量**：
   - 通过 `adb shell dumpsys activity com.subjump.tablet` 确认 `ViewFactoryHolder`、`GeckoView`、`MagnifiableSurfaceView` 的实际视图边界精确为 `[0, 77] - [1736, 1820]`（高 `1743 px`），排除了 Compose 布局越界假设。
   - 对真机截图 `subjump_bug_now.png` 逐行采样像素：`y = 77..179`（高 `102 px`，折合 `56 CSS px`）为灰绿色 `#cinematics` 环境光，`y = 179` 才出现 `#movie_player` 的纯黑顶边；视频中心位于 `y = 1049.5`，恰好等于 `179 + 1743 / 2 = 1050.5`，导致播放器底边落至 `y = 1922`（超出 `1820` 底部 `102 px`），把 `.ytp-chrome-bottom` 整个挤出视口。假设 B 100% 确证。
2. **真机复现右侧点句双次触发**：
   - 通过 `adb` 先点选一句字幕触发 `SilkScroll`，350ms 后在滚动尾段轻触下一句字幕并截屏 `subjump_tap_test.png`：观察到**第二次轻触完全没有跳转，反而右侧底部弹出了「回到当前句」胶囊**。
   - 直接证实 Compose `LazyColumn` 在 `animateScrollBy` 期间把用户的轻触劫持成了 `DragInteraction.Start`，吞掉点击并误暂停自动跟随。假设 B 100% 确证。
3. **顺带排查到的其他边界隐患**：
   - `index.ts` 中 `navigateHome()` 设置的 900ms `leavingWatchUntil` 未区分 `videoId`，若用户秒回首页后立刻点进新视频，会被短暂拦截；改为仅屏蔽同一个 `leavingVideoId`。
   - `handleVideoSurfaceTap` 单击显示控制条延迟（280ms）略小于双击判定窗口（380ms），在 280~380ms 之间双击会先闪一下控制条；统一对齐为单击 310ms / 双击 340ms。
   - `QuickMotionPopover` 展开时点击外部列表不会自动收起；补充半透明点击遮罩层，点外部即可收起。
   - `yt-navigate-start` 预锁学习模式增加 `/shorts/` 前缀覆盖。

---

## 4. 最终方案

1. **视频居中与防裁切（`android/bridge/src/index.ts`）**：
   - 在 `html.subjump-study-mode` 中将 `--ytd-masthead-height / --ytd-toolbar-height / --ytd-mini-guide-width` 置为 `0px`，隐藏 `#cinematics` 系列环境光节点与 `.ytp-gradient-top`。
   - 静态 CSS + 动态 `markPlayerAncestors()`（向上遍历至 `document.body` 并兼容 ShadowRoot，给祖先打标 `data-sj-player-ancestor="1"`）统一清除祖先容器的 `margin / padding / top / left / transform / filter / backdrop-filter / perspective / contain / content-visibility / will-change / clip-path / border-radius`，同时在 `applyDomClasses()`、`bindVideoElement()`、`yt-navigate-finish` 和 850ms O(1) 巡检中保持同步。
   - 将 `#movie_player` 锚定为 `position: fixed; inset: 0; width: 100%; height: 100%; max-width: 100%; max-height: 100%`，并在 `requestAnimationFrame` 后触发一次 `resize` 同步 `.ytp-chrome-bottom` 进度条热区。
2. **右侧点句一次必中（`MotionTokens.kt`、`SubtitlePanel.kt`、`SubJumpViewModel.kt`、`YouTubeWebViewController.kt`、`index.ts`）**：
   - `SubJumpMotion.SilkScroll` 调整为 `spring(dampingRatio = 0.90f, stiffness = 165f, visibilityThreshold = 0.75f)`。
   - `SubtitlePanel.kt` 新增 `glidePixels()`，使用 `Animatable(0f)` + `listState.dispatchRawDelta(step)` 驱动 120Hz 液态滚动，用独立 `glideJob` 管理取消并在 `DragInteraction.Start` 与 `onJump` 时即时让权；滚动边界自动提前退出避免空转。
   - 统一 `CueCard` 内 `InteractiveCueText` 组合槽位（仅当前活跃句内部条件订阅 `wordProgressFlow`），切换活跃句不再销毁重建 `pointerInput`。
   - `SubJumpViewModel.seekToCue` 立即乐观更新 `activeCueIndex` / `playbackTimeSec` / `wordProgress` 并下发 `seekToCue(cueIndex, safeSec, autoPlay)`；桥接层增加 `safeCueSeekTarget`（避开 MSE 帧边界量化回弹）与 650ms `pendingSeekGuard`（在 `video.seeking` 收敛前屏蔽旧时间戳回传）。
3. **细节打磨**：
   - `QuickMotionPopover` 增加点外部收起遮罩；选词组栏「查词收藏」按钮升级为 `BouncySurface`；点句跳转加入轻触震动反馈（`CLOCK_TICK`）；`leavingVideoId` 精准拦截与单/双击防闪对齐。

---

## 5. 验证结果

- **桥接与类型检查**：
  - `npx.cmd tsc -p E:\SubJump\android\bridge\tsconfig.json --noEmit` 通过。
  - `npm.cmd run android:bridge` 成功生成 `subjump-bridge.js`（`61.2 KB`）。
- **Android 单测与构建**：
  - `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a --no-daemon` `BUILD SUCCESSFUL`（单元测试、`lintVitalRelease`、R8、ART Profile 全部通过）。
- **OPPO Pad Air 5 真机实测（`v0.2.3`）**：
  - `adb install -r` 覆盖安装成功，Google / YouTube Premium 登录态与词库保留。
  - **Bug 1 验证**：截屏确认左侧顶部 102px 灰绿 `#cinematics` 条完全消失，上下黑边完全对称，视频正居中；轻触视频唤出底栏后，YouTube 红色进度条、播放/音量/时间/CC/清晰度/全屏按钮 100% 完整展示在 `ControlDock` 上方，视频双语字幕位于进度条上方且无重叠。
  - **Bug 2 验证**：在视频播放状态下，连续执行两次单点字幕（间隔 200ms，正处于 `SilkScroll` 120Hz 滑移中段），第二次点击直接一次命中跳转至目标句（`00:45`，`15/115`），右侧底部未误弹「回到当前句」，视频字幕、底栏时间与右侧高亮卡片完全同步。
  - **性能与日志**：`dumpsys gfxinfo` 2375 帧掉帧率 `4.88%`（`50th gpu = 5ms`、`90th gpu = 10ms`），绿标 120Hz 稳定运行，`logcat` 零异常、零崩溃。

---

## 6. 经验与后续风险

- **经验 1**：在现代 SPA 网页（尤其是 YouTube）中，单纯给目标元素加 `position: fixed; inset: 0` 并不安全——任何祖先节点只要存在 `contain: layout/paint`、`transform`、`filter` 或 `content-visibility`，就会截获 `fixed` 包含块并把祖先的 `margin-top`（如 `--ytd-masthead-height: 56px`）强加给固定定位元素。采用「CSS 作用域类 + 动态祖先标记」既彻底解决，又完全不污染切换回原网页时的布局。
- **经验 2**：在 Jetpack Compose 中，程序化自动滚动（如歌词/字幕自动跟随）应避免直接使用 `LazyListState.animateScrollBy` 长时间占用 `isScrollInProgress`，否则会触发 `Scrollable` 的 `startDragImmediately`，导致用户轻触被吞并误报拖拽。使用 `Animatable` + `dispatchRawDelta` 是兼顾 120Hz 自定义弹簧物理与「随时一触即点」的更优架构。
- **后续风险**：
  - 若用户在手动快速甩滑（fling）尚未完全停稳的瞬间轻触字幕，仍会遵循 Android 原生列表惯例先刹停 fling，再点击触发跳转（属预期交互）。
  - YouTube 若未来在 Shadow DOM 内部再次更改顶部/环境光节点类名，可通过扩充 `html.subjump-study-mode` 隐藏列表快速适配（`markPlayerAncestors` 已支持穿透 ShadowRoot 宿主）。
