# 0023 — 平板端三档智能断句、120Hz 丝滑跟滚与 Q 弹动效、防闪烁骨架屏及深度性能排错

- **日期**：2026-12-31
- **版本 / 范围**：SubJump Tablet `0.2.2` (`versionCode = 4`)、`@subjump/core`（新增 `mergeBalancedCues`）、Chrome 扩展同步编译打包 (`release/subjump-0.3.1-chrome`)
- **关联记录**：[0021-android-tablet-kotlin-app.md](0021-android-tablet-kotlin-app.md)、[0022-android-tablet-120hz-perf-and-overlay-size.md](0022-android-tablet-120hz-perf-and-overlay-size.md)

---

## 1. 问题提出

在 OPPO Pad Air 5（120Hz、7:5 大屏）持续深度试用后，用户提出五项体验升级与排错诉求：
1. **智能断句缺少中等档位**：现有「完整整句合并」在长难句场景下容易形成过长字幕块，需要增加一档**按长度与逗号**切分的中等档位。
2. **右侧字幕切换生硬**：切换当前句时直接 `animateScrollToItem` 速度偏快、焦点卡片边框/指示条存在硬切与水平位移，缺少 120Hz 液态跟滚的流畅感。
3. **全站交互偏硬**：播放/暂停主按钮、底栏按钮、顶栏图标、快捷浮层、设置芯片、复习翻卡和查词弹窗需要更 Q 弹的弹簧手感，并完整适配 120Hz。
4. **冷启动与切页闪烁**：刚打开 App 获取数据前存在白闪、Shorts/广告短暂冒出再隐藏、进视频页短暂露出桌面评论侧栏、以及字幕列表加载与译文流式到达时的跳动感，希望先优雅占位、数据到位后再平滑让位。
5. **深度性能与隐藏 Bug 排查**：再次审计全仓性能开销与潜在内存/状态 Bug。

---

## 2. 初始假设与备选方案

- **断句实现位置**：
  - *方案 A*：仅在 `android/bridge/src/index.ts` 内临时写一份逗号切分逻辑。缺点：无法复用 `packages/core` 完备的词级时间戳精确切分与单元测试体系。
  - *方案 B（采纳）*：在 `packages/core/src/cues.ts` 抽象复用 `splitCueByRanges`，新增 `mergeBalancedCues` 并补全 Vitest 单测；Android 端与桥接层升级为三档枚举 `SentenceMergeMode`（`off` / `balanced` / `sentence`），默认启用 `balanced`。
- **右侧 120Hz 丝滑切句**：
  - *方案 A*：继续使用 `LazyListState.animateScrollToItem`。缺点：无法自定义弹簧阻尼曲线，滚动偏急促。
  - *方案 B（采纳）*：计算可见/邻近目标项像素差，改用 `LazyListState.animateScrollBy(delta, animationSpec = SubJumpMotion.SilkScroll)`（`dampingRatio = 0.90f, stiffness = 128f`）实现 Apple Music 歌词级 120Hz 液态跟滚；同时将 `CueCard` 所有焦点样式（背景、边框、3dp 左侧指示条、微缩放、操作按钮淡入）收敛为单个 GPU 弹簧变量 `activeProgress`，消除 0dp↔3dp 指示条引发的水平重排。
- **防闪烁骨架屏**：
  - 在 `content.js` 的 `document_start` 同步注入关键暗色与去 Shorts/广告 `<style>`，阻断脚本加载前的首帧白闪；在 Compose 顶层增加 `StartupHomeSkeletonOverlay`（冷启主页骨架）、`WatchStageSkeletonOverlay`（进视频过渡占位）、`SubtitlePanelSkeleton`（字幕列表骨架）与 `TranslationLinePlaceholder`（定高译文占位条），配合 `homeReady` / `watchEntering` / `watchReady` 信号及安全兜底超时平滑淡出。

---

## 3. 排查与研究过程（深度审计发现的隐藏 Bug 与性能瓶颈）

逐文件审计 `packages/core`、`android/bridge`、`android/app` 后定位到 6 处具体性能/正确性问题：
1. **翻译缓存键遗漏断句档位（正确性 Bug）**：`SubJumpViewModel.translationCacheKey` 原仅含 `videoId|trackId|targetLang`，同视频切换 `关闭 / 适中 / 完整` 后字幕总条数改变，却命中了旧档位的按索引翻译缓存，导致中文字幕错位。同时 `translationCache` 为无界 `HashMap`，长时间观看会持续占内存。
2. **主线程滚动时同步运行正则与短语匹配（性能瓶颈）**：`CueCard` 原在 `LazyColumn` 组合阶段同步调用 `buildCueLayoutModel` + `SubDictPhraseMatcher.matchTokens`，且 `matchTokens` 对每个词都会分配临时数组/拼接字符串，未先按短语首词过滤。
3. **`CueCard` 布局跳动与条件状态槽位重建（动效/性能 Bug）**：原 `CueCard` 左侧指示条使用 `width(if (isActive) 3.dp else 0.dp)`，切句时整张卡片文本向右偏移 3dp 触发重排；`useDepthLayer` 内部条件调用 `animateFloatAsState` 会在手动滑动切换 `autoFollowPaused` 时反复销毁重建动画节点。
4. **`ReviewScreen` 每帧失效缓存（性能 Bug）**：`val now = System.currentTimeMillis()` 直接写在 Composable 体内并作为 `remember(filteredByCategory, now)` 的 key，导致任意重绘都全量重过滤与重排序词库。
5. **120Hz 拖动字号滑块高频写盘（I/O 瓶颈）**：滑块拖拽每帧触发 `SettingsStore.update` 写入全部 18 个 `SharedPreferences` 键，未对相同状态短路且未取整量化。
6. **桥接层重复同步重排与空闲 DOM 轮询**：`fitOverlayWidth()` 在强制读 `offsetWidth` 后再次调用 `getComputedStyle()`；`sweepPageClutter()` 每 800ms 无条件扫 DOM。

---

## 4. 最终方案

1. **三档智能断句 (`packages/core` + Bridge + Android)**：
   - `packages/core/src/cues.ts` 新增 `mergeBalancedCues`（默认 `maxVisualLength = 78`、`minClauseVisualLength = 28`、`maxGapSeconds = 0.75s`、`maxDurationSeconds = 6.5s`）：遇到达到舒适前缀长度的逗号/分号/冒号/破折号自动断开，跳过数字千分位逗号（如 `10,000`）与时间冒号（`12:30`），不孤立句首短语（如 `Well,`），对超长无标点 ASR 字幕按连词或词边界均衡切分并完整保留词级时间戳；在 `packages/core/test/cues.test.ts` 新增 4 组单测。
   - `Models.kt` / `SettingsStore.kt` / `SubtitlePanel.kt` / `SettingsScreen.kt` / `YouTubeWebViewController.kt` / `SubJumpViewModel.kt` / `android/bridge/src/index.ts` 统一升级为三档 `SentenceMergeMode`（`关闭 / 适中 / 完整`，默认 `适中`），兼容迁移旧版布尔设置。
2. **120Hz 丝滑跟滚与全局 Q 弹弹簧动效**：
   - 新增 `ui/theme/MotionTokens.kt`（定义 `BouncyPress`、`JuicyHero`、`SnappyPop`、`SilkScroll`、`FocusCard`、`ModalEnter` 与 `bouncyClickable` / `BouncySurface`，附轻触觉反馈 `CLOCK_TICK`）。
   - `SubtitlePanel.kt` 实现 `smoothGlideToCue`（基于 `animateScrollBy` + `SilkScroll` 弹簧的像素级 120Hz 液态滑动）；`CueCard` 改用单变量 `activeProgress` + `drawBehind` 绘制左侧圆角指示条（0 布局位移）；`TeleprompterProgressBar` 增加平滑弹簧插值。
   - `ControlDock.kt` 重写 `SpringPlayPauseButton`（`0.86f` 按压回弹 + `AnimatedContent` 图标形变切换 + 切态回弹）与 `DockButton`（上一句/下一句方向弹跳、重播/循环弹簧旋转、激活态 Q 弹 pop）；同步为 `FloatingHomePill`、`SettingsScreen`、`ReviewScreen`、`InspectorDialog` 及视频内字幕弹入动画统一接入 Q 弹弹簧。
3. **零闪烁启动与占位骨架屏体系**：
   - `content.js` 在 `document_start` 同步注入暗黑与去 Shorts/广告关键 CSS。
   - 新增 `ui/components/SkeletonPlaceholders.kt`（`StartupHomeSkeletonOverlay`、`WatchStageSkeletonOverlay`、`SubtitlePanelSkeleton`、`TranslationLinePlaceholder`），仅在占位期间启用轻光泽动画，数据到位卸载后 0% GPU 占用；`index.ts` 监听 `yt-navigate-start` 提前锁入学习模式并发出 `homeReady` / `watchEntering` / `watchReady` 信号，由 `MainActivity.kt` 平滑淡出过渡。
4. **深度性能优化与 Bug 修复**：
   - `SubDictPhraseMatcher` 新增 `firstWords` O(1) 首词过滤器，跳过 ~70% 无可能构成短语的词元零分配；`SubtitlePanel.kt` 通过 `produceState + Dispatchers.Default` 后台预计算整片 `CueLayoutModel`，120Hz 快速滑动主线程零正则/短语计算。
   - `SubJumpViewModel.kt` 将 `sentenceMergeMode.code` 纳入 `translationCacheKey` 并将 `translationCache` 限制为最大 20 条 LRU。
   - `SettingsStore.update` 增加 `next == prev` 短路；字号滑块取整量化；`ReviewScreen` 修复 `now` 重组失效；`index.ts` 缓存 `BACKDROP_PAD_X` 并在 `requestAnimationFrame` 合批测量宽、`sweepPageClutter` 按元素数量签名 O(1) 短路。

---

## 5. 验证结果

- **核心包与桌面扩展同步构建**：
  - `npm.cmd run compile`：TypeScript 类型检查通过；Vitest `11` 个测试文件 **`96 / 96` 全部通过**（含 `mergeBalancedCues` 新增 4 组测试）；WXT 扩展构建成功。
  - `npm.cmd run zip`：已重新打包并解压同步至 `release/subjump-0.3.1-chrome`。
- **Android Bridge 与 Release APK (`0.2.2`)**：
  - `npx.cmd tsc -p android/bridge/tsconfig.json --noEmit` 与 `npm.cmd run android:bridge` 通过（`subjump-bridge.js` `58.9 KB`）。
  - `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a --no-daemon` 全部通过（单元测试、`lintVitalRelease`、R8 混淆与 ART Profile），产出 `app-release.apk`（`193.5 MB`）。
- **OPPO Pad Air 5 真机验证**：已通过 `adb install -r` 覆盖安装并冷启拉起验证，保留原有 Google 登录态与词库数据。

---

## 6. 经验与后续风险

- **Compose 作用域重载坑**：在 `Row`/`Column` 嵌套的 `Box` 内调用 `AnimatedVisibility` 时需显式使用 `androidx.compose.animation.AnimatedVisibility`，避免 Kotlin 编译器误匹配外层 `RowScope`/`ColumnScope` 扩展函数。
- **桌面扩展同步**：本次扩展了 `packages/core` 的 `mergeBalancedCues`，桌面 Chrome 扩展已按规范重新编译打包，后续也可在桌面端设置页复用该三档断句能力。

---

## 7. 后续风险与观察项

- 若弱网下 YouTube 首页加载超过 2.8 秒，冷启骨架屏会触发安全超时自动让位，随后由顶部 2dp 极简进度条继续承接加载反馈，避免永久遮挡页面。
