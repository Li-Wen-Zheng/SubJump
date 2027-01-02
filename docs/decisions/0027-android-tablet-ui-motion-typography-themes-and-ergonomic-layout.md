# 0027 · Android 平板端多主题视觉引擎、120Hz 交互动效、杂志级双语排版与人性化分栏布局重构（v0.3.2）

- **日期**：2027-01-02
- **状态**：已实施并真机实测验证（OPPO Pad Air 5 / `OPD2501` / Android 16 / `v0.3.2` `versionCode=8`）
- **关联记录**：
  - [0025-android-tablet-route-c-app-shell-sqlite-and-perf.md](./0025-android-tablet-route-c-app-shell-sqlite-and-perf.md)
  - [0026-android-tablet-comprehensive-audit-fixes-and-ux-polish.md](./0026-android-tablet-comprehensive-audit-fixes-and-ux-polish.md)
- **影响范围**：`android/app/*`、`android/bridge/src/index.ts`（仅 Android 平板端，未涉及浏览器扩展 `packages/*` 或 `extension/*`）

---

## 1. 问题提出

在 `v0.3.1` 完成基础功能补齐后，针对用户在大尺寸 120Hz 平板上的长期精听阅读场景进行深度体验审视，原有的 UI 视觉、动效、排版、配色及人体工学布局存在以下明显瓶颈：

1. **色彩单一且缺乏日夜场景适配**：全局写死唯一的高反差纯黑纯白（`#09090B` + `#FAFAFA`），多处组件散落硬编码深色色值；夜间低蓝光暖色伴读、长时间冷静护眼阅读以及白天强光防屏幕镜面反光的亮色纸感场景均无法满足；已收藏生词与卡拉 OK 逐词高亮同为白色半透明底，难以一眼区分。
2. **大屏人体工学布局刚性**：
   - 横屏观看固定死「左视频 + 右字幕」，左手持握平板或右手持手写笔做笔记时极易遮挡画面或误触。
   - 底部 `ControlDock` 将 13 个平铺按钮拉满整条底边，主控区缺乏视觉聚合；竖屏/窄分屏下所有按钮挤在单行横向滚动条内，滚去点辅助开关时「播放/暂停/上下句」会滚出屏幕；YouTube 原生进度条自动隐藏后缺乏常驻可拖拽时间轴。
   - 查词弹窗 `InspectorDialog` 采用整列单滚动容器，词典义项较多时底部「加入复习本」按钮被顶出可视区，且原句未展示中文译文对照与目标词高亮。
3. **双语排版视觉噪音与盲听痛点**：
   - 右侧字幕列表在每一张非活跃卡片右上角重复印出「✨ 拆搭配」（同屏重复出现 8 次以上），干扰沉浸式阅读；时间戳与计数器未使用等宽数字（`tnum`），秒数跳动时产生水平微抖。
   - 侧栏仅有「全显译文 / 全关译文」二态，缺乏适合听力训练的「侧栏译文遮罩（单句轻触偷看）」模式。
4. **120Hz 交互动效层次不足**：分段选择器（复习 Tab、滚动模式、断句档位等）仅为静态背景色切换，缺少物理滑块跟随；3D 闪卡翻转阻尼偏慢且无牌堆层叠纵深感；设置页控件堆砌为两块长列表，缺乏实时排版预览与分区视觉引导。

---

## 2. 初始假设与备选方案

- **多主题架构与 GPU 绘制阶段联动方案**：
  - 方案 1：使用常规 `CompositionLocal` 传递配色，每次在 `@Composable` 层读取后传入子组件 —— 改动侵入大，且 `SubtitlePanel` 中大量为 120Hz 零重组设计的 `Modifier.drawBehind` 闭包属于非 `@Composable` 作用域，直接迁移易引入额外重组。
  - **方案 2（采用）**：构建 `SubJumpPalette` 语义化调色板模型，`SubJumpColors` 内部由 Compose Snapshot `mutableStateOf` 驱动；在 `SubJumpTheme` 首帧同步直赋目标主题杜绝冷启动闪屏，运行期切换时通过 `animateColorAsState`（`SubJumpMotion.ColorSpring`）驱动全量语义 Token 平滑插值。这样 `@Composable` 树与 GPU `drawBehind` 绘制阶段均可自动感知快照变化实现 120Hz 液态无缝变色，并同步通过 WebExtension 桥接注入 CSS 变量联动网页端与视频内字幕高亮色。
- **横屏左右手分栏互换时的 GeckoView 保活方案**：
  - 方案 1：在 `Row` 中用 `if (subtitleOnLeft)` 分支分别声明 `AndroidView` —— 切换瞬间旧分支销毁、新分支重建，导致 GeckoView `SurfaceView` 黑屏闪烁甚至断流。
  - **方案 2（采用）**：使用 Compose `movableContentOf<WebStageState>` 封装 `PersistentWebViewHost` 及过渡骨架层。切换「左视频·右字幕」与「左字幕·右视频」时，底层 `AndroidViewHolder` 与 `GeckoView` 实例在布局槽位间无损平移，视频与音频 **0 帧中断、0 黑屏闪烁**。

---

## 3. 排查与研究过程

1. **硬编码色值清扫与亮暗双模适配**：逐一排查 `SubtitlePanel.kt`、`SplitDragHandle.kt`、`SkeletonPlaceholders.kt` 等文件，将所有硬编码深色值收敛为 `PopoverSurface`、`Scrim`、`CuePastText`、`CueUpcomingText`、`CueTranslationActive`、`SavedWordBg`、`SpeakingWordBg`、`ShimmerBase/Highlight` 等语义 Token；当切换到亮色主题 `PAPER`（暖纸晴光）时，自动切换 Material3 `lightColorScheme` 并通过 `WindowCompat.getInsetsController` 动态将 Android 状态栏与导航栏图标切为深墨色。
2. **Kotlin/Compose 编译期约束验证**：
   - `androidx.compose.runtime.movableContentOf` 最多支持 4 个泛型入参，将网页舞台的 7 个状态字段收敛为不可变 `WebStageState` 单参数值对象后一次编译通过。
   - 修复了 YouTube SPA 路由切换瞬态 `document.title == "YouTube"` 覆盖「继续精听」真实视频标题的问题，并在 `ReviewScreen` 渲染层对 `v0.3.0` 遗留词条释义做展示级分号去重。

---

## 4. 最终方案

### 4.1 六套精调主题引擎与网页桥接色彩同步
- [Models.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/model/Models.kt) & [Theme.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/Theme.kt)：新增 `AppColorTheme` 六套主题：
  1. **曜石极简（`OBSIDIAN`）**：纯粹黑银高对比沉浸暗色；
  2. **深海冰蓝（`OCEAN`）**：深空海军蓝底 + 清透冰蓝强调色（`#58A6FF`）；
  3. **松石森绿（`EMERALD`）**：暗夜森林绿底 + 翡翠薄荷绿强调色（`#34D399`）；
  4. **琥珀暖夜（`AMBER`）**：夜间低蓝光暖褐底 + 琥珀暖金强调色（`#F59E0B`）；
  5. **星云暮紫（`VIOLET`）**：深邃暗紫底 + 星云紫强调色（`#A78BFA`）；
  6. **暖纸晴光（`PAPER`）**：温润米白纸感亮色画布（`#F3EFE6`）+ 深墨强调色，适配日间教室/窗边防反光护眼。
- [index.ts](file:///E:/SubJump/android/bridge/src/index.ts)、[YouTubeWebViewController.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt) & [SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)：桥接新增 `setThemePalette(...)`，动态写入 `--sj-web-canvas`、`--sj-web-accent`、`--sj-ov-word-bg`、`--sj-ov-word-line`，使 YouTube 筛选胶囊与视频画面内逐词卡拉 OK 高亮同步跟随当前主题色。

### 4.2 120Hz 交互动效体系升级
- [MotionTokens.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/MotionTokens.kt)：新增 120Hz 物理滑块分段控件 `SubJumpSegmentedControl`（选中胶囊在选项间带弹簧阻尼平滑滑移）及 `CardFlip3D`、`SlidePillDp` 动效参数。
- [MainActivity.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：全屏覆盖页（复习本/设置页）升级为 Shared-Axis 缩放 + 纵向弹簧滑入过渡；查词弹窗加入上浮入场与朗读喇叭微弹反馈；新增 `H` 物理键盘快捷键一键开关侧栏译文遮罩。

### 4.3 人性化布局与杂志级双语排版
- [HomeAppShell.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt)：左侧悬浮感胶囊导航栏与顶栏均提供一键「主题」快速切换菜单；搜索框支持直接粘贴/输入任意 YouTube 视频链接秒进精听模式，并内置空态一键「粘贴」胶囊；「继续精听」升级为带 16:9 播放徽标、相对学习时间与双层字重排版的媒体卡片。
- [ControlDock.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)：顶部边缘集成常驻可点击/可水平拖拽的 **120Hz 时间轴进度条**（拖拽时浮现实时时间戳气泡）；横屏重构为左导航岛（含一键「左右」分栏互换）、中核心播放胶囊岛、右精听工具岛三段式人体工学布局；竖屏/窄屏重构为「上层常驻播放主控 + 下层精听开关带」双层拇指坞，彻底解决主控按钮滚出屏幕问题。
- [SubtitlePanel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt) & [SplitDragHandle.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt)：
  - 消除非活跃卡片上的重复操作按钮噪音，仅在当前句/循环句通过 GPU 透明度与缩放平滑显影操作组；全局时间戳、句号与计数器统一启用 `TabularNumTextStyle`（`tnum`）消除数字跳动抖动；已收藏生词采用独立暖色荧光底纹 + 下划线标记。
  - 新增 **侧栏译文「刮刮乐」遮罩模式**（顶栏眼睛图标开关，开启后轻触单句遮罩条即可独立偷看/收起该句译文）。
  - 侧栏「外观、布局与动效控制中心」浮层集成六色主题实时切换、左右分栏方向切换与 `50% / 58% / 62% / 70%` 比例预设。
- [InspectorDialog.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)：重构为「固定头部 + 可滚动词典释义区 + 固定底栏操作区」，底部「循环此句」与「收藏到复习本」永不滚出视野；视频原句卡片新增目标词主题色高亮与中文译文双语对照。
- [ReviewScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt) & [SettingsScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)：
  - 复习本新增「待复习 / 巩固中 / 已掌握」记忆掌握度统计胶囊、词库四维排序（最新收藏/最早到期/易忘优先/字母 A-Z）、拟真层叠牌堆 + 3D 翻转抬升（`sin` Z 轴微抬）闪卡，以及红/琥珀/翠绿/主题色四色语义化 SM-2 记忆评分按钮。
  - 设置页重构为四大图标分区卡片，顶部配备六套交互式迷你字幕预览主题卡片、左右手分栏偏好与「实时双语字幕排版预览框」。

---

## 5. 验证结果

1. **编译、类型检查与单元测试**：
   - `npx.cmd tsc -p E:\SubJump\android\bridge\tsconfig.json --noEmit` 与 `npm.cmd run android:bridge` 零错误通过（产物 `subjump-bridge.js` `71.7 KB`）。
   - [SubJumpViewModelHelpersTest.kt](file:///E:/SubJump/android/app/src/test/java/com/subjump/tablet/viewmodel/SubJumpViewModelHelpersTest.kt) 新增 `appColorTheme_cyclesAndResolvesLightAndDarkPalettes` 单测并全部通过。
   - `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a --no-daemon` **零警告** `BUILD SUCCESSFUL`（`v0.3.2` / `versionCode = 8`）。
2. **OPPO Pad Air 5（`OPD2501`）真机实测**：
   - `adb install -r` 安装成功，冷启动 `TotalTime = 453ms`，屏幕左上角稳定显示绿色 `120` 刷新率标识。
   - 真机多主题与布局截屏核验通过：
     - 切换「暖纸晴光」亮色主题时，画布呈温润护眼米白纸感，系统顶部状态栏与底部手势条自动转为深墨色高对比图标；切换「深海冰蓝」「星云暮紫」等暗色主题时，全界面与视频内卡拉 OK 逐词高亮同步无缝变色。
     - 视频播放页点击底栏「左右」按钮，左侧字幕栏与右侧视频画面通过 `movableContentOf` 瞬间互换且视频播放零黑屏零中断；3D 闪卡正反面目标词高亮、四色 SM-2 评分按钮及快捷控制浮层均工作正常。
   - `adb logcat -d -s AndroidRuntime:E DEBUG:F` 全程零异常、零崩溃。

---

## 6. 经验与后续风险

- **经验沉淀**：
  - 在 Jetpack Compose 中，利用 Snapshot `State` 承载语义主题调色板，可以同时兼顾常规 `@Composable` 组件与高性能 `Modifier.drawBehind` GPU 绘制闭包的实时 120Hz 变色，无需牺牲零重组滚动性能。
  - 涉及重型原生视图（如 GeckoView `SurfaceView`）的动态布局槽位调换（如左右手分栏翻转）必须使用 `movableContentOf`，避免视图树销毁重建引发解码器或 Surface 闪烁。
- **后续风险与演进建议**：
  - 当前「暖纸晴光」亮色主题下，为保证 YouTube 网页自身深色 DOM 组件不出现白底白字冲突，内嵌网页推荐流维持暗色影院画廊质感、原生壳层与右侧字幕精读区采用暖纸亮色；后续若推进纯原生 YouTube Data Feeds，可进一步实现推荐流卡片的完整纸感亮色统一。
