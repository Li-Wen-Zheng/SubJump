# 0053 - Android 右侧字幕切换缓动曲线与设置页左侧导航动效优化

- **日期**：2027-01-02
- **状态**：已实施并验证
- **涉及模块**：
  - `android/app/src/main/java/com/subjump/tablet/model/Models.kt`
  - `android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt`
  - `android/app/src/test/java/com/subjump/tablet/viewmodel/TabletExperienceTest.kt`
- **相关记录**：[0052-android-glide-inspired-mobile-motion.md](0052-android-glide-inspired-mobile-motion.md)

---

## 1. 问题提出

用户反馈 Android 平板端存在两处交互生硬点：
1. **视频播放页右侧字幕栏切换生硬**：当前切句滚动偏快且收尾急停，希望改为「快入缓出」等更自然的缓动效果，并在设置中提供多种可切换的切换曲线/速度档位。
2. **设置页左侧分类导航切换窗口缺少动效**：横屏分栏设置页点击左侧不同分类项时，选中态背景与左侧高亮条直接瞬移，右侧内容区切换幅度偏小、动效感知弱。

---

## 2. 初始假设与备选方案

### 字幕切换动效
- **方案 A**：直接把 `ScrollMotionMode`（按需滚动 / 逐句居中 / 连续滚动）改造成缓动曲线选项。
  - 缺点：混淆了「何时/滚到哪里（定位策略）」与「以什么速度曲线滚（缓动曲线）」两个正交维度，用户无法组合使用（例如「逐句居中 + 丝滑舒缓」或「按需滚动 + 快入缓出」）。
- **方案 B（采用）**：新增独立的 `ScrollEasingStyle` 枚举与持久化配置项，默认 `FAST_IN_SLOW_OUT`（快入缓出），提供 4 套手感区分度明显的预设（快入缓出 / 丝滑舒缓 / 物理弹簧 / 利落迅捷），同时同步到左侧高亮指示条 `marker`，并在设置页「字幕与阅读」及播放页快捷设置「字幕」标签下均可一键切换。

### 设置页左侧分类切换动效
- **方案 A**：仅对每个 `CategorySidebarItem` 开启 `animateColors = true` 做颜色淡入淡出。
  - 缺点：仍缺乏空间连续性，跨多行跳转时没有“选中胶囊滑动过去”的物理跟随感。
- **方案 B（采用）**：在左侧导航栏底层增加一个 GPU 合成层驱动的滑动选中胶囊 + 左侧高亮条（通过 `onGloballyPositioned` 记录各分类项 `y` 与 `height`，首次布局 `snapTo` 防闪烁，后续切窗用 `SubJumpMotion.SlidePillFloat` 驱动 `graphicsLayer { translationY }`）；配合图标微弹缩放、文字颜色过渡、顶部当前分类徽章 `AnimatedContent` 切换，以及右侧详情页基于 `CubicBezierEasing(0.16f, 1.0f, 0.30f, 1.0f)` 的方向性快入缓出滑动与缩放过渡。

---

## 3. 排查与研究过程

1. 检查 `SubtitlePanel.kt` 中的 `glidePixels`：原先固定使用 `tween(140..350ms, easing = FastOutSlowInEasing)`（即 `CubicBezierEasing(0.4f, 0f, 0.2f, 1f)`），起步慢（0.4 缓入）、总时长偏短（单句约 220ms），且左侧高亮条 `marker` 固定使用 `tween(195)`，与列表滚动脱节，导致视觉上显得生硬急停。
2. 检查 `SettingsScreen.kt` 中的左侧导航栏：每个 `CategorySidebarItem` 设置了 `animateColors = false`，左侧 3dp 高亮条采用 `height(if (selected) 22.dp else 0.dp)` 瞬切；右侧 `AnimatedContent` 位移仅 `it / 14` 且时长约 180–220ms，视觉反馈偏弱。

---

## 4. 最终方案

1. **新增 `ScrollEasingStyle` 模型与持久化**：
   - 在 `Models.kt` 新增 `ScrollEasingStyle` 枚举（`FAST_IN_SLOW_OUT` 快入缓出、`SILK_GLIDE` 丝滑舒缓、`SPRING_ELASTIC` 物理弹簧、`CRISP_SNAP` 利落迅捷），在 `AppSettings` 中默认使用 `ScrollEasingStyle.FAST_IN_SLOW_OUT`。
   - 在 `SettingsStore.kt` 中通过 `scroll_easing_style` 键完成读写持久化。
2. **升级字幕栏滚动与高亮条缓动引擎**：
   - 在 `SubtitlePanel.kt` 中新增 `buildScrollAnimationSpec` 与 `buildMarkerAnimationSpec`：
     - **快入缓出**：`CubicBezierEasing(0.16f, 1.0f, 0.30f, 1.0f)`，`260–560ms` 按距离与倍速自适应；
     - **丝滑舒缓**：`CubicBezierEasing(0.22f, 1.0f, 0.36f, 1.0f)`，`340–680ms` 长尾减速；
     - **物理弹簧**：`spring(dampingRatio = 0.82f, stiffness = 210f * rateScale)`，并在边缘检测中增加方向判断 `(step * delta > 0f)` 以兼容轻微回弹；
     - **利落迅捷**：`CubicBezierEasing(0.18f, 0.90f, 0.25f, 1.0f)`，`145–290ms`；
     - `MINIMAL` 动效档位下自动收敛为 120ms 轻快入缓出。
   - 左侧高亮指示条 `marker` 同步绑定 `settings.scrollEasingStyle`。
   - 在 `QuickMotionPopover`（「字幕」标签页）与 `SettingsScreen`（「字幕与阅读」分组）均新增「字幕切换动效」分段选择器及说明文案。
3. **升级设置页左侧导航与切窗动效**：
   - 横屏左侧分类栏改为底层 GPU 滑动高亮胶囊 + 左侧 3dp 强调条（`graphicsLayer { translationY }` + `SubJumpMotion.SlidePillFloat`），点击不同分类时高亮胶囊物理滑向目标项，并伴随图标 `SnappyPop` 微缩放与文字/图标颜色 `ColorSpring` 平滑过渡。
   - 右侧内容区与竖屏内容区 `AnimatedContent` 均升级为快入缓出曲线（`CubicBezierEasing(0.16f, 1.0f, 0.30f, 1.0f)`）的方向性滑动 + 淡入淡出 + 轻缩放组合；顶部当前分类胶囊同步增加方向性 `AnimatedContent` 过渡。

---

## 5. 验证结果

- 在 `TabletExperienceTest.kt` 新增 `scrollEasingStyleDefaultsAndRoundTripCodes` 单元测试，覆盖默认值、未知/空 code 兜底及全枚举往返解析。
- 执行 `.\gradlew.bat testDebugUnitTest assembleDebug`：编译、全部单元测试与 Debug APK 打包均通过（`BUILD SUCCESSFUL in 25s`）。

---

## 6. 经验与后续风险

- **经验**：在 `LazyColumn` 上用 `Animatable` + `dispatchRawDelta` 实现弹簧滚动时，必须对边缘触底检测加上方向判断（`step * delta > 0f`），否则弹簧轻微超调回拉时可能误触发 `scroll_edge_reached` 提前终止。
- **后续风险**：若未来在 `SettingsCategory` 中动态隐藏或重排左侧菜单项，需确保 `itemBounds` 在布局变化时自动更新（当前通过 `onGloballyPositioned` 监听 `y` 与 `height` 变更，已可自适应）。

---

## 7. 后续修复：消除设置页左侧切窗掉帧（120fps 零重组渲染）

- **现象**：实机安装在平板后，点击设置左侧切换分类时明显掉帧卡顿。
- **根因**：
  1. 初版实现将 `indicatorHeight.value` 与 `mutableStateMapOf` 直接读取在 `SettingsScreen` 的 `BoxWithConstraints` 组合作用域内，导致左侧胶囊动画的每一帧都触发整个 `BoxWithConstraints`（含左侧 6 项及右侧 `AnimatedContent` 整页表单）全量重组与重测；
  2. `CategorySidebarItem` 内 `animateColorAsState` 逐帧在组合阶段读值；
  3. 右侧大尺寸可滚动详情页叠加 `scaleIn` + `scaleOut` 产生额外离屏图层开销。
- **修复**：
  1. 抽离独立组件 `SettingsCategoryRail`，用普通 `FloatArray` 缓存各分类项坐标（无 Snapshot 失效），并将滑动胶囊与左侧 3dp 强调条全部移入 `Modifier.drawBehind`（仅触发 Draw 阶段，**0 重组、0 测量布局**）；
  2. 移除 `CategorySidebarItem` 逐帧颜色重组，保留 GPU `graphicsLayer` 图标微缩放；
  3. 右侧 `AnimatedContent` 改为轻量化固定位移（`26.dp`）快入缓出 `slideInVertically + fadeIn` 过渡，去掉多余离屏缩放层。
- **验证**：`.\gradlew.bat testDebugUnitTest installDebug` 通过并安装至平板（`OPD2501`）。

### 二次深度优化：持久挂载 + 分帧预热彻底消除 UI 线程 150–350ms 卡顿

- **实测定位**：通过 `adb shell dumpsys gfxinfo com.subjump.tablet` 实测 GPU P50 仅 `7ms`，但 UI 线程存在大量 `150ms–350ms` 尖峰（`Slow UI thread: 167`）。根因在于 `AnimatedContent` 每次切换左侧分类都会销毁旧页并从头膨胀整页重量级 Material3 组件（5 个 `BoxWithConstraints` 分段器、3 个 `OutlinedTextField`、多个 `FlowRow`/`Slider`/`Switch`），直接在动画第 1 帧阻塞主线程 150–200ms。
- **修复**：
  1. 在 `SettingsScreen.kt` 新增 `SettingsCategoryPaneHost` 替代横屏右侧 `AnimatedContent`：打开设置后延时分帧后台预热其余 5 个分类页（每 55ms 挂载 1 页）并持久保留，切换分类时 **0 节点创建、0 子组合测量**，仅由 GPU `graphicsLayer { alpha; translationY }` 驱动 230ms 快入缓出过渡，非可见页通过 `drawWithContent` 跳过绘制并屏蔽触摸；同时还能保留每个分类的滚动位置。
  2. 在 `SubJumpHaptics.kt` 的 `vibrateHardware` 顶部直接复用 `hasHardwareVibrator(context)` 缓存，避免无马达平板每次点击都触发 `VibratorManager` Binder IPC。

### 三次深度优化：R8 Release 安装、全应用零子组合分段器、切窗零重组隔离与高区分度字幕切句动效

- **实测定位与反馈**：
  1. 此前安装到平板的是 `installDebug`（未经过 R8 优化与 ART Profile 编译的 Compose Debug 包），Compose 在 Debug 模式下存在大量实时插桩与未内联检查，导致整体帧耗时比 Release 包慢 3–5 倍（中位 12ms 超过 120Hz 的 8.3ms 帧预算）；
  2. `SettingsCategoryPaneHost` 中直接传入捕获状态的 `paneContent` Lambda，点击左侧分类时导致全部 6 个已挂载页面同步重组；
  3. 全局高频使用的 `SubJumpSegmentedControl` 内部使用了 `BoxWithConstraints`（触发嵌套 `SubcomposeLayout`），在设置页一屏内产生多达 5 次子组合开销；
  4. 4 套 `ScrollEasingStyle` 曲线过于接近、仅作用于滚动且缺少卡片聚焦联动，肉眼几乎看不出区别。
- **修复**：
  1. **消除 `BoxWithConstraints`**：重构 `MotionTokens.kt` 的 `SubJumpSegmentedControl`，改为普通 `Box` + `Modifier.drawBehind` 直接在 Draw 阶段绘制弹性滑动胶囊，彻底消除全应用分段器的 `SubcomposeLayout` 开销；
  2. **设置页切窗零重组隔离**：在 `SettingsScreen.kt` 拆出 `@Stable` 的 `SettingsPaneProps` / `SettingsPaneCallbacks` 与 `IsolatedSettingsCategoryPane`，每个分类页通过独立 `gatedProps` 状态门控仅在当前激活时同步更新，点击左侧任意分类做到 **0 隐藏页重组、0 节点重建**，并将后台预热间隔放缓至 140ms；
  3. **高辨识度字幕切换动效与视觉编排**：
     - 4 套曲线拉开明显节奏与物理特性：**快入缓出**（440–780ms 极速起步长尾缓停）、**柔云漫滑**（720–1120ms 静谧漂移 + 更柔和暗淡层次）、**灵动回弹**（`dampingRatio = 0.56f` 真实微过冲回弹 + 卡片 1.022x 微弹）、**干脆利落**（130–210ms 零拖尾瞬切）；
     - 升级左侧高亮指示条为**液态拉伸 + 柔光光晕**效果（切换过程中随飞行距离动态拉长，高度自适应当前句）；
     - 同步当前句 `CueCard` 聚焦背景、柔光边框（`AccentBorder`）与微浮雕缩放曲线，并在设置页「字幕与阅读」新增可实时点击预览的 `SubtitleMotionLivePreview`；
  4. **改为安装 Release 包**：使用 `.\gradlew.bat testDebugUnitTest installRelease -Pabi=arm64-v8a` 将带 R8 优化与 `.dm` ART 基线配置文件的 Release APK 安装到平板（`OPD2501 - 16`）。

### 样式回调：恢复当前字幕卡片纯净底面

- 按用户反馈，移除 `CueCard` 与 `SubtitleMotionLivePreview` 当前句新增的 `AccentSoft` 染色底与 `AccentBorder` 发光描边，恢复为原先纯净的 `SurfaceElevated` 底面（循环句仍保留强调描边），保留 4 套切换缓动曲线与液态指示条动效。

### 档位精简：移除「快入缓出」，默认「柔云漫滑」

- 按用户反馈，移除 `ScrollEasingStyle.FAST_IN_SLOW_OUT`，保留 3 套高区分度档位（`SILK_GLIDE` 柔云漫滑 / `SPRING_ELASTIC` 灵动回弹 / `CRISP_SNAP` 干脆利落），并将 `SILK_GLIDE` 设为默认档位（旧值 `fast_in_slow_out` 自动兼容回落至 `SILK_GLIDE`）。
