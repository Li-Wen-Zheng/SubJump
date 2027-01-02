# 0022 - Android 平板端 120Hz 适配、底部手势避让、视频字幕快捷字号与全链路性能优化

- **日期**：2026-12-31
- **版本**：`SubJump Tablet 0.2.1` (`versionCode = 3`)
- **关联记录**：[0021-android-tablet-kotlin-app.md](./0021-android-tablet-kotlin-app.md)
- **影响范围**：`android/app/*`、`android/bridge/src/index.ts`（不涉及 Chrome 扩展 `packages/*`、`extension/*`）

---

## 1. 问题提出

将 `SubJump Tablet 0.2.0` 首次通过 USB ADB 部署至用户真机 **OPPO Pad Air 5 (`OPD2501`, Android 16, 2800×1980 7:5, 360 DPI, 120Hz)** 后，用户反馈了 4 个直接影响日常观影与精听体验的问题：

1. **底部导航手势白条遮挡控制栏按钮**：ColorOS 全面屏底部返回桌面手势指示条与 `ControlDock` 底部按钮（播放/下一句/倍速/循环）下缘重叠。
2. **缺少视频内字幕字号快捷调节**：右侧快捷设置浮层仅支持调侧栏字号，无法快捷调节视频画面内双语字幕大小。
3. **120Hz 高刷适配不足**：实机进入视频播放页后左上角系统刷新率指示器从 `120` 掉至 `60`。
4. **整体交互偏卡顿**：拖动列表、点击按钮与视频播放时体感不够丝滑。

---

## 2. 初始假设与备选方案

### 初始假设
- 底部重叠：根容器缺少 `navigationBarsPadding()` 且未启用 Edge-to-Edge。
- 120Hz 掉频：Activity 窗口未向 Display/Window 请求最高刷新率模式，且 Android 15/16 默认开启 `isFrameRatePowerSavingsBalanced`。
- 卡顿：Debug 包未开启 R8/ART 优化 + 高频播放状态触发 Compose 全树重组 + `CueCard` 使用 `FlowRow` 生成大量独立 `Text` 子节点 + 网页侧 120Hz 空转 RAF 与大量 CSS `:has()` 选择器。

### 备选方案对比
1. **字幕卡片渲染**：
   - 方案 A：保留 `FlowRow(20~35 个 Text)` 仅加 `remember` 优化 → 仍会在滚动和切换视频时频繁创建/测量数百个 Composable，难以稳住 120Hz（8.33ms/帧预算）。
   - 方案 B（采用）：重构为单 `Text` + `AnnotatedString` + `TextLayoutResult` 点击命中 + `drawBehind` 跨行连续短语虚线下划线，单屏节点数从 400+ 降至 ~15 个。
2. **真机部署构建类型**：
   - 方案 A：继续推 Debug APK → Compose 处于未裁剪/未内联的调试模式，主线程耗时比 Release 慢 3~5 倍。
   - 方案 B（采用）：为 `release` buildType 配置 `signingConfig = signingConfigs.getByName("debug")` 并启用 R8 + 资源压缩 + ART Profile，既能保留已有登录态无痛覆盖安装，又获得完整 Release 运行时性能。

---

## 3. 排查与研究过程

通过 USB ADB 对真机 `CUD6V495AU5X8DXO` 进行实时采样，定位全部根因：

1. **窗口 Insets 诊断 (`dumpsys window windows`)**：
   - 真机系统报告 `navigationBars` 底部高度为 `36px`（360 DPI 下 `16dp`），而 `MainActivity.kt` 根容器仅设置了 `.statusBarsPadding()`，未消费 `navigationBarsPadding()`。
2. **刷新率投票诊断 (`dumpsys display` & `dumpsys SurfaceFlinger`)**：
   - 屏幕 `supportedModes` 中 `id=1` 为 `120.00Hz`；原窗口 `preferredDisplayModeId=0`，`requestedFrameRate=0.00Hz (Category::High -> 90Hz)`。
   - 通过 `javap` 查验 Android 36 SDK `Window` API，确认存在 `setFrameRateBoostOnTouchEnabled(true)` 与 `setFrameRatePowerSavingsBalanced(false)`。
3. **卡顿与 CPU Profiling (`dumpsys gfxinfo` & `top`)**：
   - 优化前真机 `gfxinfo`：中位帧耗时 **10ms**（已超过 120Hz 的 8.33ms 预算）、90 分位 **23ms**、95 分位 **31ms**、99 分位 **129ms**，`Slow UI thread: 419`、`Slow issue draw commands: 309`、`Missed Vsync: 181`。
   - 代码审查确认 5 个叠加瓶颈：
     1. `SubJumpAppRoot` 顶层收集 `playback`（每 350ms 随 `currentTime` 更新）和 `wordProgress`，引发整棵 UI 树与全部可见 `CueCard` 高频重组；
     2. 每张 `CueCard` 用 `FlowRow` 套 20~35 个独立 `Text` Composable，并挂 5 个常驻 `animate*AsState`；
     3. `ControlDock` 播放按钮的 `rememberInfiniteTransition` 每帧强制 120fps 重绘整窗；
     4. `SubJumpViewModel.updateSettings` 每次滑块微调都重发全套 `setStudyMode`（触发网页 `window.scrollTo` + `resize` 事件）；
     5. `android/bridge/src/index.ts` 中 120Hz RAF 每帧重复查 DOM 并无条件写 `dataset.bg`，同时全局 CSS 包含 15+ 条高回溯开销的 `:has(...)` 选择器。

---

## 4. 最终方案

1. **120Hz 高刷与底部导航栏安全避让**：
   - `MainActivity.kt`：启用 `enableEdgeToEdge`（透明深色状态栏/导航栏）、关闭 `isNavigationBarContrastEnforced`，在 `onCreate`/`onResume` 调用 `applyHighRefreshRate()` 锁定同分辨率最高刷新率 `Display.Mode`（`120Hz`），并在 Android 15+ 开启 `setFrameRateBoostOnTouchEnabled(true)` + `setFrameRatePowerSavingsBalanced(false)`。
   - 根容器全屏 `#09090B` 背景铺底，内容区加 `.statusBarsPadding().navigationBarsPadding().displayCutoutPadding()`；`ControlDock` 底部再加 `6dp` 内留白，彻底避开手势白条；`themes.xml` 系统栏色统一为 `#FF09090B`。
2. **视频内字幕字号三处同步快捷调节**：
   - `Models.kt` / `SettingsStore.kt`：新增并持久化 `overlayFontSizePx`（默认 `20f`，范围 `14..34 px`）。
   - `ControlDock.kt`：在「视频字幕」旁新增紧凑 `字号 20` 按钮，点击就地弹出微型调节卡（`A-`/`A+`/滑块/`小/中/大/特大` 预设/底板/毛玻璃开关），单栏原网页模式也可直接调节。
   - `SubtitlePanel.kt`（`QuickMotionPopover`）与 `SettingsScreen.kt`：同步补齐「视频字幕字号」与 `A-`/`A+` 步进微调，弹窗背景提纯并支持纵向滚动。
   - `YouTubeWebViewController.kt` & `android/bridge/src/index.ts`：`setOverlayConfig` 透传 `fontSizePx`，通过 `--sj-ov-en-size` / `--sj-ov-zh-size` CSS 变量即时缩放并贴合气泡宽度。
3. **全链路性能优化（Compose + ViewModel + Bridge + R8 Release）**：
   - `SubJumpViewModel.kt`：将高频时间流拆离为独立 `playbackTimeSec: StateFlow<Double>`，`playback` 仅在低频结构字段变化时 emit；`subtitlesLoaded` 大 JSON 移至 `Dispatchers.Default` 后台解析；`updateSettings` 按字段 diff 精确下发命令。
   - `MainActivity.kt` & `ControlDock.kt`：移除顶层 `wordProgress` 订阅与播放键空转呼吸动画，时间显示下沉至独立 `PlaybackClockText`。
   - `SubtitlePanel.kt`：`CueCard` 彻底由 `FlowRow(N个Text)` 重构为单 `Text` + `AnnotatedString` + 跨行连续短语虚线下划线 + `TextLayoutResult` 精准点词；仅当前活跃句订阅 `wordProgressFlow`（且仅提词模式订阅 `currentTimeFlow`）。
   - `android/bridge/src/index.ts`：移除全部重型 CSS `:has()` 选择器改用增量 `data-sj-chk` 标记清理（学习播放模式下跳过）；缓存 `player`/`video` DOM 引用；RAF 节流至 ~30Hz 且所有 DOM 属性写入加脏检查；`playback` IPC 仅在整秒或状态变化时发送；`trySkipAd()` 非广告期零全页扫描；`frosted` 模糊半径优化为 `8px` + `contain: layout style`。
   - `android/app/build.gradle.kts`：升级至 `0.2.1` (`versionCode = 3`)，为 `release` 配置 debug keystore 签名，支持 `assembleRelease -Pabi=arm64-v8a` 产出 R8 全优化真机包。

---

## 5. 验证结果

- **Bridge 构建与类型检查**：`npx.cmd tsc -p android/bridge/tsconfig.json --noEmit` 与 `npm.cmd run android:bridge` 0 错误通过（`subjump-bridge.js` 48.5 KB）。
- **Android 单元测试与 R8 Release 构建**：`.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a --no-daemon` 全部通过（含 `lintVitalRelease`、`minifyReleaseWithR8`、`compileReleaseArtProfile`），产出 `app-release.apk` **184.52 MB**。
- **OPPO Pad Air 5 真机实测对比**：
  - **离线词典加载**：`5926ms` → **`763ms`**（**7.8× 提速**，`SubDict v0.4.1: 91610 entries, 2275 phrases`）。
  - **帧耗时 (`dumpsys gfxinfo`)**：99 分位 `129ms` → **`48ms`**，95 分位 `31ms` → **`22ms`**，90 分位 `23ms` → **`17ms`**，`Missed Vsync`: `181` → **`3`**。
  - **120Hz 图层投票 (`dumpsys SurfaceFlinger` & `dumpsys window`)**：`MainActivity` 与 `GeckoView SurfaceView` 双图层均确认 `120.00 Exact`、`preferredRefreshRate=120.00001`、`preferredDisplayMode=1`、`frameRateBoostOnTouch=true`；交互期间 `BufferQueueProducer` 实测跑至 `90~104 fps`，静止时自动降至 ~3 fps 零空转。
  - **真机截屏验收**：底部控制栏完整上移避开手势白条，`字号 20` 快捷按钮与视频内/右侧双语字幕逐词高亮均正常显示，覆盖安装完整保留 Google 登录态。

---

## 6. 经验与后续风险

- **ColorOS 系统级应用刷新率白名单**：即便 App 与双 Surface 图层均已明确投票 `120.00 Exact`，ColorOS 在「智能切换」刷新率模式下仍会在停手 3 秒 (`touchTimer=3000ms`) 后对未单独授权的视频类窗口降频至 `60Hz`。需提示用户在系统 `设置 → 显示与亮度 → 屏幕刷新率 → 应用特定刷新率` 中为 `SubJump` 开启 120Hz，即可连播片静止时也保持全程 120Hz。
- **后续演进**：`release` buildType 目前复用 debug keystore 便于真机无缝覆盖升级；未来正式对外分发前应切换为独立签名的 release keystore（通过 `local.properties` / 环境变量读取，不入库）。

---

## 7. 后续修复（真机实测交互细节调优）

在 OPPO Pad Air 5 真机试用后，针对用户反馈完成了 4 项交互修复并再次编译 R8 `arm64-v8a` Release 包覆盖验证：

1. **修复右侧字幕无法自动跟随滚动**：定位根因为 `SubtitlePanel.kt` 原先监听 `listState.isScrollInProgress`，导致 `animateScrollToItem` 自身滚动时也会误触发 `autoFollowPaused = true` 锁死跟随。改为仅监听 `listState.interactionSource` 的真实用户拖拽事件 `DragInteraction.Start` 才暂停跟随，并在切换视频/重载字幕时自动复位，同时收紧舒适区至 `[12%, 64%]`。
2. **视频画面双击播放/暂停**：在 `android/bridge/src/index.ts` 的 `#movie_player` 捕获阶段接管视频画布区域（放行进度条、按钮与字幕点词层），实现**双击切换播放/暂停**（屏蔽 YouTube 原生双击全屏/快进）、**单击显隐播放器进度条**。
3. **新增「智能拼接断句」开关（默认开启）**：在 `Models.kt`、`SettingsStore.kt`、`SettingsScreen.kt`、`SubtitlePanel.kt` 快捷面板及桥接脚本新增 `smartSentenceMerge`（默认 `true`），桥接层缓存 `rawDedupedCues`，开关切换时零网络请求毫秒级重算并刷新双端字幕。
4. **精简底部控制栏**：移除 `ControlDock.kt` 中单独新增的 `字号` 按钮，统一收口到右侧字幕栏顶部的快捷设置浮层与完整设置页中。

---

## 8. 后续修复（真机实测第三轮：双击触控修复、回首页防卡顿秒切、字幕空闲自动回位、去除底部复习按钮）

继续基于 OPPO Pad Air 5 真机反馈定位并解决 4 个核心体验问题，已重新通过 `tsc`、Bridge 打包、单元测试与 R8 `arm64-v8a` Release 编译并安装实机验证：

1. **修复双击视频仍不暂停（根因：YouTube 触屏 `touchend` 吞掉合成 `click` + `pointer` 事件竞争）**：
   - 原先仅在 `#movie_player` 监听 `click`；在 Android GeckoView 触屏上，YouTube 桌面播放器自身的 `touchstart`/`touchend` 监听器会调用 `preventDefault()` 拦截合成 `click`，且 `pointerup`/`mouseup` 也会独立竞争。
   - 在 `android/bridge/src/index.ts` 改为 **`document` 捕获阶段**统一接管 `touchstart` / `touchmove` / `touchend` / `touchcancel` + `pointerdown` / `pointerup` / `mousedown` / `mouseup` + `click` / `dblclick`（严格放行进度条、设置菜单、按钮与 `#subjump-player-overlay` 点词区，且 `touchstart` 保持 `passive: true` 不影响原网页模式滚动）；双击阈值放宽至 `380ms / 140px` 并增加居中极简黑白播/停反馈徽章 `#subjump-tap-feedback`。
   - 真机实测（160ms 双击视频画面）：底部按钮由 `暂停` 立即切换为 `播放`，稳定生效。
2. **修复从视频回首页卡顿且长时间重新缓存（根因：冷重载 + GeckoView 三次 SurfaceView 重排 + 退出时未停解码）**：
   - 原 `YouTubeWebViewController.loadHome()` 直接调用 `session.loadUri("https://www.youtube.com/")`，强行销毁整个 YouTube Polymer SPA 并重新拉取页面、重建桥接端口与首页数据。
   - 改为 `navigateHomeSpa()` 走桥接 `navigateHome`：立即暂停视频解码与 RAF、隐藏 `ytd-miniplayer`、单帧撤出学习分栏态；若直接从首页进入视频（`homeBackDepth === 1`）优先执行 `history.back()` 复用 YouTube 已缓存的 `ytd-browse` DOM（零网络等待），多跳路径点击 `a#logo` 走 SPA 内部路由，仅在非 YouTube 域名或兜底失败时回退 `loadHomeHard()`。
   - `MainActivity.kt` 将 `SubtitlePanel` 与 `ControlDock` 的显隐改为同帧直接切换，消除 `AnimatedVisibility` 退出动画期间导致的 `GeckoView SurfaceView` `62% → 72.5% → 100%` 多次 GPU 重排与 YouTube 网格重复布局；同时将 `pushSettingsToBridge` 收敛为仅在 `bridgeReady` 时下发一次，避免每次路由切换重复发送 5 条桥接指令。
3. **右侧字幕手动滑动后空闲自动回到当前句**：
   - 在 `SubtitlePanel.kt` 追踪 `DragInteraction.Start` / `Stop` / `Cancel` 与点词交互计数 `userInteractionNonce`；当手动滑动停止且超过 **5 秒**无拖拽/点词操作（且不在搜索或选词组状态）时，自动恢复 `autoFollowPaused = false` 并平滑滚动回当前句。
4. **视频页去掉底部复习按钮**：
   - 从 `ControlDock.kt` 与 `MainActivity.kt` 播放页底部栏移除「复习」按钮（首页右下角悬浮胶囊仍保留「复习」入口），播放页底部控制栏更简洁宽松。
