# 0033 - 安卓平板查词浮窗自由拖拽缩放改字号、多免费翻译引擎、分类设置、极限性能与动效升级

- 日期：2027-01-02
- 状态：已实施并完成实机验证（`com.subjump.tablet` `0.3.8`，`versionCode = 14`）
- 关联记录：[0032-android-ptr-fix-compact-lookup-ai-breakdown-and-glide-srs.md](./0032-android-ptr-fix-compact-lookup-ai-breakdown-and-glide-srs.md)
- 影响范围：仅 `E:\SubJump\android`（未触碰 Chrome/Edge 插件源码 `packages/*`、`extension/*`）

---

## 1. 问题提出

在完成 0.3.7 版本的紧凑侧栏查词、逐词拆解与 Glide 复习系统后，用户针对安卓平板版提出 4 项进阶体验升级需求：

1. **查词与 AI 精读小窗口自由操控**：支持自由拖拽移动位置、拖拽调整窗口大小、实时调节窗内字号，并能持久保存与一键复位；
2. **新增多款免费机器翻译引擎**：除 Google 免费翻译与自定义 AI API 外，补充多款免配置、免费、稳定的机器翻译引擎；
3. **全面整理设置分类**：原设置页与视频页快捷设置弹窗（`QuickMotionPopover`）将大量选项平铺堆砌，拥挤难找，需要按功能清晰分类；
4. **整体性能极限优化 + 顶级动效体系升级**：在 120Hz 平板上尽量消除重组与布局抖动，同时参考业界前沿设计体系（Apple WWDC *Fluid Interfaces*、Material 3 Expressive 物理弹簧）打造更丰富、顺滑且可分档控制的交互动效。

---

## 2. 初始假设与备选方案

### 2.1 查词浮窗拖拽与缩放
- **方案 A（采用）**：全屏 `Dialog(usePlatformDefaultWidth = false)` 内使用 `BoxWithConstraints` 管理屏幕安全边界；位移使用延迟读取 lambda `Modifier.offset { IntOffset(...) }`（跳过 Composition，仅执行 Placement）并配合 `Animatable` + `VelocityTracker` 实现带惯性与边缘橡皮筋回弹的 120Hz 拖拽；支持左下/右下双底角拖拽缩放并实时显示尺寸胶囊，顶部提供 `A- / % / A+` 字号调节与一键复位按钮，几何参数按归一化比例持久化到 `SettingsStore`（横竖屏切换不越界）。
- **方案 B（放弃）**：使用固定 `Alignment` + `padding` 或 `AlertDialog` 居中弹窗，难以实现 1:1 跟手拖拽与自由尺寸调整。

### 2.2 免费机器翻译引擎选型
- 对常见免 Key 接口进行实时连通性与多语种（`zh-CN` / `zh-TW` / `en` / `ja`）批量实测：
  - `edge.microsoft.com/translate/auth`：已返回 404（微软已关闭该非官方接口），放弃；
  - `api.mymemory.translated.net`：匿名 IP 极易触发 429 限流，放弃；
  - `lingva.ml` / 公开镜像：403/502/503 不稳定，放弃；
  - **实测通过并采用（5 款免费引擎 + 1 款 AI API）**：
    1. **Google 免费翻译**（`translate.googleapis.com` `gtx` + `clients5.google.com` 限流自动容灾）；
    2. **必应微软翻译**（`www.bing.com/translator` 会话 Cookie/Token 缓存 + `ttranslatev3`，实测返回 `usedLLM: true`，中文极其自然）；
    3. **火山翻译**（`translate.volcengine.com/crx/translate/v1`，字节跳动神经翻译，国内直连低延迟）；
    4. **彩云小译**（`api.interpreter.caiyunai.com/v1/translator`，原生 JSON 数组批量翻译）；
    5. **Yandex 翻译**（`browser.translate.yandex.net/api/v1/tr.json/translate`，原生多 `text` 参数批量翻译）；
    6. **已配置的 AI API**（保留用户自配 DeepSeek / OpenAI / Gemini / Ollama）。

### 2.3 设置分类与架构
- **设置页（`SettingsScreen`）**：横屏平板采用左栏 6 分类导航（`外观与动效`、`布局与浮窗`、`字幕与阅读`、`翻译与 AI`、`播放与精听`、`复习、缓存与快捷键`）+ 右侧聚焦详情区；竖屏切换为顶部横向胶囊分类栏，切换时带方向感知的弹簧 `AnimatedContent`。
- **视频页快捷设置弹窗（`QuickMotionPopover`）**：由 580dp 长列表重构为 4 分类滑块标签页（`外观` | `字幕` | `翻译` | `精听`），内置免费翻译引擎一键热切。

### 2.4 极限性能优化与动效策略
- 避免盲目堆砌 `@Stable`/`@Immutable` 包装集合（Kotlin 2.3 Strong Skipping 已默认启用引用跳过），聚焦真正造成 120Hz 掉帧的 6 个热点：
  1. 根容器 `SubJumpAppRoot` 过度订阅高频 `StateFlow`；
  2. `SkeletonPlaceholders` 每帧在 Composition 中重新创建 `Brush` 触发 120fps 全树重组；
  3. 进度条与分段滑块在动画中使用 `fillMaxWidth(fraction)` / `offset(Dp)` 导致每帧触发 Measure/Layout；
  4. `SubJumpStyle.AccentGradient` 每次读取都分配新的 `Brush` 对象；
  5. `PersistentWebViewHost` 在任意父级重组时无条件调用 `geckoView.requestLayout()`；
  6. `savedTermsLower` 在主线程 Composition 中重复遍历构建集合。
- 动效采用 **Material 3 Expressive 空间/效果弹簧分离原则** + **Apple Fluid Interfaces 速度交接与可中断物理模型**，并提供 `MotionProfile`（`丰富灵动` / `均衡顺滑` / `精简专注`）供用户按偏好自由调节。

---

## 3. 排查与研究过程

1. **接口实测**：使用 PowerShell 对 10 余个公开/免费翻译接口执行实测，验证了 `bing.com/ttranslatev3`（需带 `Referer`、`Origin` 与会话 Cookie）、`translate.volcengine.com/crx/translate/v1`、`api.interpreter.caiyunai.com/v1/translator`、`browser.translate.yandex.net` 及 `clients5.google.com/translate_a/t` 在简繁中/英/日多语种和批量场景下均稳定返回。
2. **Compose 性能瓶颈排查**：通读 `MainActivity.kt`、`SubtitlePanel.kt`、`ControlDock.kt`、`MotionTokens.kt`、`SkeletonPlaceholders.kt` 与 `Theme.kt`，发现 `MotionTokens.kt` 此前存在 `.coerceAtLeast(0.92f)` 阻尼强截断导致弹簧几乎失去物理回弹，同时发现多处动画值在 Composition/Layout 阶段读取。
3. **首轮实机截屏复盘**：首轮实机拖拽缩放 `InspectorDialog` 时发现两个细节问题——(a) 窗口拉高后底栏 `加入复习 | 问 AI` 未紧贴窗口底部；(b) `VelocityTracker` 直接使用局部 `change.position` 在随手指移动的节点内会导致速度计算失真。随后通过透传 `fillHeight` 并在拖拽中累计增量 `totalDragX/Y` 彻底修复。

---

## 4. 最终方案

### 4.1 数据模型、持久化与多免费翻译引擎
- [Models.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/model/Models.kt)：扩展 `SubtitleTranslateEngine` 至 6 款引擎（5 免费 + 1 AI）；新增 `MotionProfile`；在 `AppSettings` 中新增 `motionProfile`、`inspectorFontScale`、`inspectorWidthDp`、`inspectorHeightDp`、`inspectorPosXFrac`、`inspectorPosYFrac`。
- [SettingsStore.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt)：持久化上述全部字段并做安全区间钳制。
- [AiApiClient.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/network/AiApiClient.kt)：实现 Google（含 `clients5` 容灾）、必应微软（`Mutex` 保护 + 7 分钟 Token/Cookie 缓存 + 401 自动刷新）、火山、彩云、Yandex 五款免费机器翻译引擎及 `testTranslateEngine()`；优化 OkHttp `ConnectionPool(8, 5min)` 与 `Dispatcher(maxRequestsPerHost = 8)`；无 AI Key 查词降级时复用用户选定的免费引擎。

### 4.2 自由拖拽、缩放、改字号的查词/AI 精读浮窗
- [InspectorDialog.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)：
  - 顶部居中拖拽横条 + 整条标题栏支持 120Hz 跟手拖拽、惯性滑动、边缘橡皮筋阻力与安全区回弹，双击或点击 `↺` 弹簧复位；
  - 左下角与右下角双 32dp 触控缩放手柄，拖拽时实时显示 `宽 × 高 dp` 悬浮胶囊，拉高时内容区自动撑满、底栏始终贴底；
  - 顶栏内置 `A- / % / A+` 字号缩放器（80%–145%），同步按比例缩放词头、音标、词典释义、例句与 AI Markdown 全文；
  - 集成零重组 `AiThinkingShimmer` 加载骨架、GPU 滑块模式切换与收藏成功 `CelebrationBurstOverlay` 粒子微动效。

### 4.3 分类设置页与 4 标签快捷设置弹窗
- [SettingsScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)：重构为 6 大分类分栏工作台（横屏左栏+右详情，竖屏顶胶囊+详情），内置 5 款免费引擎卡片与「测试当前翻译引擎」实测按钮、动效档位控制、查词浮窗复位、拆分清晰的播放精听开关以及结构化手势/快捷键徽章表。
- [SubtitlePanel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)：将 `QuickMotionPopover` 重构为 `外观 | 字幕 | 翻译 | 精听` 4 分类标签弹窗，支持不离视频一键切换免费翻译引擎。

### 4.4 极限性能优化与顶级动效升级
- [MainActivity.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt) & [SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)：拆分 `PageLoadingBarHost`、`ToastOverlayHost`、`InspectorOverlayHost`、`ReviewOverlayHost`、`SettingsOverlayHost` 五大状态隔离宿主，消除根树高频重组；`savedTermsLower` 移至 `Dispatchers.Default` 后台派生；修复 `PersistentWebViewHost` 仅在 `layoutNonce` 真实变化时调用 `requestLayout()`；升级屏幕切换为空间层次弹簧过渡、Toast 为灵动岛式顶部弹落。
- [Theme.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/Theme.kt)、[MotionTokens.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/MotionTokens.kt) & [SubJumpIcons.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/SubJumpIcons.kt)：在 `SubJumpPalette` 中预计算梯度 `Brush`（零帧分配）；重构 `SubJumpMotion` 真正区分空间弹簧与效果弹簧并适配 3 档 `MotionProfile`；`SubJumpSegmentedControl` 升级为纯 `graphicsLayer` 零布局滑动与弹性拉伸；新增 120Hz `Canvas` 零空转开销的 `CelebrationBurstOverlay`。
- [SkeletonPlaceholders.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SkeletonPlaceholders.kt)：重构为仅在 `drawBehind` 阶段读取动画进度的 `Modifier.shimmerFill()`（加载骨架重组次数降至 0）。
- [ControlDock.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)、[HomeAppShell.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt)、[SplitDragHandle.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt) & [ReviewScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt)：进度条全面改为 GPU `scaleX`（零 relayout）；底部控制栏新增方向轻推/逆时针旋转/翻转等触感图标微动效；时间轴拖拽提示随手指横移；首页导航栏新增弹簧高亮指示条与图标回弹；复习页新增 5 点动态日分进度胶囊（`DailyScorePipsBadge`）、卡片弹簧切换与通关/毕业粒子微庆祝；列表补齐 `contentType`。

---

## 5. 验证结果

1. **JVM 单元测试**：`.\gradlew.bat testDebugUnitTest` 全部通过（含新增的 5 款免费引擎语言映射与 `MotionProfile` 单元测试，见 [SubJumpViewModelHelpersTest.kt](file:///E:/SubJump/android/app/src/test/java/com/subjump/tablet/viewmodel/SubJumpViewModelHelpersTest.kt)）。
2. **Release 构建**：`.\gradlew.bat assembleRelease -Pabi=arm64-v8a`（含 R8 压缩与 `lintVitalRelease`）构建成功，产物版本号 `0.3.8 (versionCode = 14)`。
3. **OPPO Pad 实机验收（`CUD6V495AU5X8DXO`）**：
   - 分类设置页左侧 6 分类清晰无拥挤，切换动画丝滑；
   - 实机点击「必应微软翻译」+「测试当前翻译引擎」成功返回 `必应微软 可用（1345 ms）：掌握一门语言需要练习。`，并在真实 YouTube 视频中顺利批量翻译整片双语字幕；
   - 快捷设置弹窗 4 分类标签整洁明了，可一键切换翻译引擎；
   - 查词浮窗实机完成 `A+` 放大至 `120%`、拖拽移至视频区左上角、拖拽右下角放大并拉高（底栏牢固贴底）以及一键复位全流程验证。

---

## 6. 经验与后续风险

- **免费翻译接口的长期可用性**：必应、火山、彩云、Yandex、Google 均为公开或客户端接口，未来可能随服务商风控策略调整。当前设计已内置 5 套独立引擎并支持设置页/视频页一键热切与连通性实测，最大程度降低单点失效风险。
- **Compose 拖拽手势速度测量**：对使用 `Modifier.offset` 自身位移的组件，`VelocityTracker` 必须累计 `dragAmount` 作为绝对位移输入，不可直接传入节点局部 `change.position`，否则会出现惯性方向错乱。
- **边界约束**：本次所有改动严格限定在 `E:\SubJump\android` 与本决策文档，未改动任何浏览器插件代码。
