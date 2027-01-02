# 0021 · 新增 Android 平板端 Kotlin + Jetpack Compose 独立应用（SubJump Tablet）

- **状态**：已解决
- **日期**：2026-12-31
- **相关文件**：
  - [android/](../../android/)
  - [android/bridge/src/index.ts](../../android/bridge/src/index.ts)
  - [scripts/build-android-bridge.mjs](../../scripts/build-android-bridge.mjs)
  - [android/app/src/main/java/com/subjump/tablet/MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)
  - [android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)
  - [android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt)
  - [android/app/src/main/java/com/subjump/tablet/data/VocabDatabase.kt](../../android/app/src/main/java/com/subjump/tablet/data/VocabDatabase.kt)
  - [android/app/src/main/java/com/subjump/tablet/data/Sm2Scheduler.kt](../../android/app/src/main/java/com/subjump/tablet/data/Sm2Scheduler.kt)
  - [android/app/src/main/java/com/subjump/tablet/network/AiApiClient.kt](../../android/app/src/main/java/com/subjump/tablet/network/AiApiClient.kt)
  - [android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)
  - [android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)
  - [android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)
  - [android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt)
  - [android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)
  - [package.json](../../package.json)
  - [eslint.config.mjs](../../eslint.config.mjs)
  - [.gitignore](../../.gitignore)
- **相关 ADR / 决策记录**：[0020-release-v0.3.1.md](./0020-release-v0.3.1.md)

---

## 1. 问题提出

用户希望在安卓大屏平板（OPPO Pad Air 5）上直接获得独立好用的 YouTube 字幕精听与英语学习工具，要求：
1. 主页保持与 YouTube 原生体验一致；
2. 进入视频播放页后，自动呈现适合平板横屏的分栏界面：**左侧视频 + 右侧双语字幕 + 底部触控控制栏**（倍速、上一句、重播、暂停/播放、下一句、单句循环、句末暂停等）；
3. 支持 **单词 / 词组 / 固定搭配** 的采集与复习功能；
4. 支持灵活接入外部大模型 / 翻译 API，并具备流畅高刷的原生交互与动效体验。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 应用技术栈 | Capacitor（React/TS + WebView 壳）或 Flutter / React Native | Capacitor 全界面挤在 WebView 渲染中，并发视频解码与复杂动画时高刷跟手度不及原生；Flutter/RN 需额外工具链且内存占用更高 | **纯 Kotlin + Jetpack Compose + 原生 WebView**：与系统 60/120Hz 高刷天然契合，动效流畅且不增加额外渲染引擎开销 |
| 视频页字幕与控制栏实现 | 将右侧字幕栏与底部控制栏作为 DOM/CSS 注入 YouTube 网页 | 易受 YouTube 改版 DOM/CSP 影响，且触控滚动与动效表现弱于原生 | **单一持久化 WebView 仅负责 YouTube 主页与视频画面，右侧字幕栏与底部控制栏全部由 Jetpack Compose 原生渲染**，通过 `JavascriptInterface` 双向同步 |
| 字幕解析引擎复用 | 在 Kotlin 中重写 YouTube 字幕解析、滚动去重与智能断句逻辑 | 与 `packages/core` 逻辑重复，维护成本高 | 新增 [android/bridge/src/index.ts](../../android/bridge/src/index.ts)，通过 [scripts/build-android-bridge.mjs](../../scripts/build-android-bridge.mjs) 用 `esbuild` 直接打包 `@subjump/core` 输出 `subjump-bridge.js` 至 Android `assets/` |
| 本地词库存储 | 引入 Room + KSP 注解处理器 | 首次配置需严格对齐 KSP 与 Kotlin 版本且增加编译耗时 | 使用零注解依赖的原生 `SQLiteOpenHelper`（[VocabDatabase.kt](../../android/app/src/main/java/com/subjump/tablet/data/VocabDatabase.kt)）配合协程 `Dispatchers.IO` 与 `StateFlow`，轻量、零版本冲突且编译极快 |

---

## 3. 排查与研究过程

1. **本地构建环境核查**：本机已就绪 `JDK 21`（`F:\Android\jdk21`）、`Android SDK`（`F:\Android\Sdk`，含 `platforms/android-36`、`build-tools/36.0.0`、`platform-tools`）及 `Android Studio`（`F:\Android\Studio`），可直接编译 APK。
2. **Gradle Wrapper 与代理适配**：本机开启系统代理（`127.0.0.1:7897`），而默认 JVM 不会读取 Windows 系统代理，导致 `services.gradle.org` 校验超时。通过两项配置解决：
   - 在 [android/gradle.properties](../../android/gradle.properties) 启用 `systemProp.java.net.useSystemProxies=true`（不硬编码端口，在有无代理环境均可正常工作）；
   - 使用腾讯云 Gradle 镜像 `https://mirrors.cloud.tencent.com/gradle/gradle-8.13-bin.zip` 生成官方 Gradle 8.13 Wrapper，下载耗时仅 ~10 秒。
3. **版本组合与告警清理**：采用 AGP `8.13.2` + Gradle `8.13` + Kotlin `2.1.21` + Compose BOM `2025.05.00` + `compileSdk = 36`；将所有 Material 图标迁移至 `Icons.AutoMirrored.Rounded.*` 并移除弃用 API（`LocalClipboardManager`、`WebSettings.databaseEnabled`），实现零 Kotlin 编译告警。

---

## 4. 最终方案

1. **共享核心桥接层（[android/bridge/src/index.ts](../../android/bridge/src/index.ts) & [scripts/build-android-bridge.mjs](../../scripts/build-android-bridge.mjs)）**：
   - 复用 `@subjump/core` 的 `parseYouTubeTracks`、`parseYouTubeJson3`、`parseYouTubeXml`、`normalizeYouTubeTimedTextUrl`、`pickTrack`、`dedupeRollingCues`、`mergeSentenceCues`、`CueIndex` 与 `AutoPause`；
   - 早期拦截 `fetch` / `XMLHttpRequest` / `PerformanceObserver` 捕获带 PoToken 的 `/api/timedtext` 请求，支持空 body 时触发字幕模块加载回退；
   - 监听 YouTube SPA 路由切换，进入 `/watch` 学习分栏时注入纯净播放器 CSS 并自动跳过可跳过广告，离开 `/watch` 立即还原完整 YouTube 页面。
2. **持久化 WebView 与分栏工作台（[MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)、[YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt)）**：
   - 单一持久化 WebView 在切换复习/设置页时绝不重建，保留播放进度与页面状态；
   - 横屏下进入视频自动平滑滑入「左侧 62% 视频 + 可选底部双语叠加字幕 + 右侧 38% 原生字幕栏 + 底部触控控制栏」，并支持一键切换回「原网页模式」；竖屏自动改为上下堆叠。
3. **原生字幕栏与触控控制栏（[SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)、[ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)、[InspectorDialog.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)）**：
   - 字幕逐词可点击（单词精讲）、支持「选词组」起止点连选短语/固定搭配，以及单句「AI 拆搭配」一键提取高价值词组、固定搭配与生词；
   - 底部控制栏支持弹簧按压动效，涵盖首页、分栏切换、上一句、重播、播放/暂停、下一句、0.5x~2.0x 倍速、单句循环、句末暂停、双语开关、视频内字幕开关、带待复习角标的复习入口与设置。
4. **SM-2 复习本与多 API 客户端（[Sm2Scheduler.kt](../../android/app/src/main/java/com/subjump/tablet/data/Sm2Scheduler.kt)、[VocabDatabase.kt](../../android/app/src/main/java/com/subjump/tablet/data/VocabDatabase.kt)、[AiApiClient.kt](../../android/app/src/main/java/com/subjump/tablet/network/AiApiClient.kt)、[ReviewScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt)、[SettingsScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)）**：
   - 复习页内置 3D 翻转闪卡、四档 SM-2 评分、按「单词 / 词组 / 固定搭配」筛选、原生 Android TTS 朗读、一键跳回原 YouTube 视频对应时间戳、手动添加及 JSON 导入导出；
   - API 层走原生 OkHttp（无 CORS 限制），默认支持 Google 免费翻译开箱即用，并提供 DeepSeek / OpenAI / 硅基流动 / Gemini 原生 / 本地 Ollama 快捷预设与连接测速。
5. **仓库工程配置（[package.json](../../package.json)、[.gitignore](../../.gitignore)、[eslint.config.mjs](../../eslint.config.mjs)）**：
   - 新增 `npm.cmd run android:bridge` 脚本，并忽略 Android 编译产物与自动生成的 `subjump-bridge.js`。

---

## 5. 验证结果

- `npm.cmd run android:bridge`：通过，生成 `android/app/src/main/assets/subjump-bridge.js`（55.6 KB）。
- `npx.cmd tsc -p android/bridge/tsconfig.json --noEmit`：通过（0 errors）。
- `.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon`（在 `E:\SubJump\android` 下）：
  - Kotlin 编译零警告、零错误；
  - 单元测试全部通过：`Sm2SchedulerTest`（4/4）、`AiApiClientParserTest`（3/3）；
  - 成功产出 Debug APK：`E:\SubJump\android\app\build\outputs\apk\debug\app-debug.apk`（17.45 MB）。
- 主仓回归校验：`npm.cmd run lint` 通过（0 errors）、`npm.cmd run typecheck` 通过、`npm.cmd run test` 全部通过（11 个测试文件 / 92 项测试）。
- 注：本次未修改 `packages/*` 与 `extension/*` 扩展源码，不涉及浏览器扩展 zip 重新打包。

---

## 6. 经验与后续风险

- **经验**：采用「WebView 负责视频流 + 复用 `@subjump/core` 桥接脚本 + 原生 Jetpack Compose 渲染字幕/控制/复习页」的混合分层架构，既避免了重复实现复杂的 YouTube 字幕解析逻辑，又能在平板上获得原生级高刷动效与免疫 DOM 改版的稳定布局。
- **后续风险**：
  1. **Google 登录与系统 WebView 版本**：普通 WebView 中登录 Google 账号偶尔会受限（不登录看视频与抓字幕不受影响）；实机上建议保持系统 Android System WebView 为较新版本。
  2. **YouTube PoToken 策略变化**：当前桥接脚本已复用桌面扩展的 `fetch`/`XHR` hook 与 `loadModule('captions')` 兜底策略，若未来 YouTube 调整 timedtext 鉴权，同步更新 `android/bridge/src/index.ts` 并重跑 `npm.cmd run android:bridge` 即可。
  3. **实机真机验证待完成**：本次验证已完成无实机下的桥接构建、Kotlin 单元测试与完整 Debug APK 打包，待用户在 Android Studio 平板模拟器或 OPPO Pad Air 5 真机安装实测后，可再针对触控热区、横竖屏比例与特定视频做微调。

---

## 后续修复：底层浏览器内核由 WebView 升级为 Mozilla GeckoView（支持 Google 账号登录）

- **日期**：2026-12-31
- **背景**：在模拟器实测中，Google 官方安全策略禁止在第三方 App 内嵌 Android `WebView` 中登录账号（提示 `Couldn't sign you in — This browser or app may not be secure`）。用户希望保持独立 App 形态（不依赖外部浏览器扩展），并可正常登录 YouTube 账号。
- **方案变更**：
  1. **替换浏览器引擎**：在 [android/settings.gradle.kts](../../android/settings.gradle.kts) 引入 Mozilla Maven 仓库，在 [android/app/build.gradle.kts](../../android/app/build.gradle.kts) 将 `androidx.webkit` 替换为 `org.mozilla.geckoview:geckoview:149.0.20260403140140`（同时将 Kotlin 插件同步升级至 `2.3.10` 并迁移至 `compilerOptions` DSL），限定 `abiFilters("arm64-v8a", "x86_64")` 兼顾真机平板与电脑模拟器。
  2. **内置 WebExtension 通信桥**：在 [android/app/src/main/assets/subjump_ext/](../../android/app/src/main/assets/subjump_ext/) 下新增 `manifest.json` 与 `content.js`，通过 `runtime.webExtensionController.ensureBuiltIn(...)` 与 `browser.runtime.connectNative("subjump")` 建立 Kotlin ↔ MAIN world 双向持久化端口；[scripts/build-android-bridge.mjs](../../scripts/build-android-bridge.mjs) 将共享的 `@subjump/core` 桥接脚本直接输出至 `assets/subjump_ext/subjump-bridge.js`。
  3. **重写控制器与 SurfaceView 防穿透**：重写 [YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt)（单例 `GeckoRuntime`、桌面版 Firefox UA、同会话接管 OAuth 弹窗、`PermissionDelegate` 允许媒体自动播放、`ContentDelegate.onFullScreen` 接管全屏），并在 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 切换至复习/设置页时自动隐藏并暂停 `GeckoView` 避免 `SurfaceView` 穿透叠层。
- **验证结果**：
  - `npm.cmd run android:bridge` & `tsc -p android/bridge/tsconfig.json --noEmit`：通过（产出 `subjump-bridge.js` 57.5 KB）。
  - `.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon`：通过（7/7 Kotlin 单元测试通过，产出 `app-debug.apk`）。
  - `npm.cmd run lint` & `npm.cmd run test`：主仓全量通过。
- **字幕空响应修复（同日）**：在 GeckoView 模拟器实测中，YouTube `/api/timedtext` 因 PoToken 策略对无 `pot=` 的 `baseUrl` 返回空 body；已升级 [android/bridge/src/index.ts](../../android/bridge/src/index.ts)，在 `fetch` / `XMLHttpRequest` 拦截层直接读取播放器自带签名请求的响应体并立即推送至 Kotlin，同时在 CC 已开启状态下自动执行一次关闭→重开触发签名请求，并优先尝试未改写参数的原始签名 URL，已重新打包并安装至模拟器验证。
- **翻译取消误报错修复、视频字幕浮层避让进度条与黑白灰极简 UI 重设计（同日）**：
  1. 修复 [SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt) 中 `startBackgroundTranslation`、`inspectSelection`、`extractSentenceExpressions` 误将 `kotlinx.coroutines.CancellationException` 捕获并显示为 `StandaloneCoroutine was cancelled` 红色报错条的问题，改为显式 `catch (e: CancellationException) { throw e }`，并在 `finally` 中仅在 `isActive` 时重置 `_isTranslating`，同时顺手消除 Kotlin 2.3 冗余安全调用警告。
  2. 将 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 中 `VideoSubtitleOverlay` 的底部边距提升至 `bottom = 68.dp`，使其干净悬浮在 YouTube 底部播放进度条与控制栏上方而不遮挡。
  3. 全面重设计 [Theme.kt](../../android/app/src/main/java/com/subjump/tablet/ui/theme/Theme.kt)、[ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)、[SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)、[InspectorDialog.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)、[ReviewScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt) 与 [SettingsScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt) 为极简黑白灰配色（`#09090B` / `#111113` / `#18181B` 层级、纯白 `#FAFAFA` 主按钮与激活指示条、去边框轻量化控制栏与细分割线、柔和灰度字幕卡片）。已通过 `gradlew.bat testDebugUnitTest assembleDebug`（0 警告）并重新安装启动至模拟器。
- **播放器内嵌双语字幕、屏蔽 Shorts 与接入自有 SubDict 离线词典（同日）**：
  1. **视频内双语字幕（同时适配原网页与学习分栏）**：在 [android/bridge/src/index.ts](../../android/bridge/src/index.ts) 中直接向 `#movie_player` 注入 `#subjump-player-overlay`（进度条显示时 `bottom: 62px`，控制条自动隐藏 `.ytp-autohide` 时平滑下沉至 `24px`），并由 [SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt) 与 [YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt) 实时下发译文与开关状态，移除了仅限分栏模式生效的旧 Compose 字幕浮层；仅在开启应用内嵌字幕时隐藏 YouTube 原生字幕，彻底解决原网页模式开字幕看不到字幕的问题。
  2. **彻底隐藏 Shorts**：在 [android/bridge/src/index.ts](../../android/bridge/src/index.ts) 中添加针对首页 Shorts 推荐栏（`ytd-rich-shelf-renderer[is-shorts]`、`ytd-reel-shelf-renderer`、`grid-shelf-view-model:has(ytm-shorts-lockup-view-model)`）、搜索/侧栏 Shorts 条目及左侧导航栏 Shorts 入口的 CSS 屏蔽规则。
  3. **接入自有 SubDict 离线词典（`dict_v0.4.1.json.gz`）**：更新 [scripts/build-android-bridge.mjs](../../scripts/build-android-bridge.mjs) 自动同步 `dict_v0.4.1.json.gz`（2.95 MB）到 `android/app/src/main/assets/dict/`（并在 [.gitignore](../../.gitignore) 忽略该生成资产）；新增纯 Kotlin 流式解析引擎 [SubDictEngine.kt](../../android/app/src/main/java/com/subjump/tablet/data/SubDictEngine.kt) 与单元测试 [SubDictEngineTest.kt](../../android/app/src/test/java/com/subjump/tablet/data/SubDictEngineTest.kt)，完整复刻 `E:\SubDict\src\dict.ts` 的词形还原、不规则动词与短语查词规则；点击字幕单词或词组时毫秒级离线出音标与分批词性释义（[InspectorDialog.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)），若用户另行配置了 AI API Key 则在后台静默补充语境精讲与固定搭配。已通过 `npm.cmd run android:bridge`、`tsc --noEmit`、`gradlew.bat testDebugUnitTest assembleDebug` 并重新安装启动至模拟器。

## 后续修复：核心裁减、YouTube 整页深度优化与桌面插件级动效对齐

- **日期**：2026-12-31
- **背景**：用户要求对 Android 平板项目做全面瘦身与优化，删除核心中用不到的模块与冗余开销，同时对 YouTube 整体网页视觉、广告/杂讯清理以及交互动效向桌面 Chrome 插件看齐。
- **方案变更**：
  1. **核心与构建深度裁减**：
     - 在 [android/app/build.gradle.kts](../../android/app/build.gradle.kts) 移除 `androidx.compose.material:material-icons-extended`（及未使用的 `ui-tooling` / `ui-tooling-preview`），改用自绘 24×24 线性矢量图标集 [SubJumpIcons.kt](../../android/app/src/main/java/com/subjump/tablet/ui/theme/SubJumpIcons.kt)（对齐桌面端 `extension/src/ui/icons.tsx`），`classes.dex` 原始体积从 **42.36 MB 降至 17.17 MB**（全量 DEX 从 ~62.5 MB 降至 29.93 MB，减少约 32.5 MB 冗余字节码）。开启 Release R8 混淆与资源压缩（同步完善 [proguard-rules.pro](../../android/app/proguard-rules.pro)），并支持 `-Pabi=arm64-v8a` 打出面向 OPPO Pad Air 5 的单架构精简包（体积直降约一半）。
     - 在 [YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt) 中裁减 GeckoView 内核不需要的浏览器子系统：关闭独立扩展进程（`extensionsProcessEnabled(false)`）、关闭跨站进程隔离（`fissionEnabled(false)`）、禁用 SafeBrowsing 词表后台下载（`ContentBlocking.SafeBrowsing.NONE`）、关闭自动填充/翻译弹窗/WebManifest/远程调试/双击缩放，开启 `lowMemoryDetection(true)` 与非活跃暂停媒体解码（`suspendMediaWhenInactive(true)`），固定桌面平板 UA 并接入 `ProgressDelegate` 驱动顶部 2dp 加载进度条。
     - 修复打包排查中发现的 AAPT2 隐蔽坑点：AAPT2 会自动解压并剥离 `assets/` 下 `.gz` 后缀，导致原先 `dict_v0.4.1.json.gz` 无法被 `SubDictEngine` 打开。改为在 [scripts/build-android-bridge.mjs](../../scripts/build-android-bridge.mjs) 输出 `dict_v0.4.1.subdict`（2.95 MB 原始 gzip 字节）并配置 `androidResources { noCompress += listOf("subdict") }`，同时开启桥接脚本 `minify + treeShaking`（70.2 KB → 48.0 KB），移除旧 WebView `SubJumpNative` 死代码与 `Theme.kt` 遗留彩色别名。
  2. **YouTube 整页深度优化（[android/bridge/src/index.ts](../../android/bridge/src/index.ts)）**：
     - 注入 `PREF` Cookie `f6=400` + `GeckoRuntimeSettings.COLOR_SCHEME_DARK` 触发 YouTube 官方原生深色主题，并统一覆盖底层画布令牌为 `#09090B`，彻底解决登录账号默认浅色主题导致的黑底黑字问题。
     - 彻底清零 Shorts 与首页杂讯：折叠包含广告/Shorts 的外层 `ytd-rich-item-renderer` 消除网格空洞，JS 巡检隐藏左侧 Shorts 导航项，访问 `/shorts/<id>` 自动重定向至 `/watch?v=<id>`；隐藏广告横幅、Playables、弹窗推荐、视频内结尾卡片与频道水印，以及学习分栏下的 `#watch-page-skeleton` 骨架屏；移植桌面端 `youtube-state.ts` 完整跳过广告选择器与拟真点击。
     - 在 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 仅在非 `/watch` 页面显示右下角悬浮胶囊，消除原网页观看页与底部 `ControlDock` 的重复入口。
  3. **桌面 Chrome 插件级动效与查词对齐**：
     - **播放器内字幕（`Overlay.tsx` 对齐）**：实现入场微动效（`sj-ov-enter`）、`text-wrap: balance` + `Range.getClientRects()` 贴合最宽行收紧背景框、4 种底板风格（轻磨砂 / 柔暗底 / 渐隐带 / 纯透明）、译文毛玻璃精听遮挡（点击偷看）、60fps `requestAnimationFrame`（仅播放时激活）逐词进度高亮与**直接点击视频字幕查词**。
     - **修复 GeckoView `GeckoBundle` 嵌套数组静默丢包**：将 `subtitlesLoaded` 中的词级列表改为单字段分隔串 `wt`（`\u001f` 分隔），彻底规避 GeckoView `EventDispatcher` 拒绝异构嵌套数组的问题，确保右侧字幕栏与逐词高亮 100% 稳定到达。
     - **侧栏字幕动效与短语识别（[SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt) & [SubDictEngine.kt](../../android/app/src/main/java/com/subjump/tablet/data/SubDictEngine.kt)）**：完整加载 SubDict 词库中的 2,275 条短语并移植 `matchPhrasesInTokens` 自动虚线下划线识别（点击短语直接查短语，并在 [InspectorDialog.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt) 提供「查单词」一键回退）；新增桌面同款 3 种滚动动效（默认 `舒适区稳` / `阻尼弹簧` 景深 / `连续漂移` 句底进度光丝）、顶部阅读进度细线、`1/91` 句位角标、行内搜索与高亮、快捷显示/动效设置浮层、单句复制与单句循环按钮，并隔离 `wordProgress` 状态流仅重绘当前句。
     - **控制坞微动效（[ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)）**：加入重播 360° 逆时针旋转、循环 180° 顺时针旋转与播放态轻呼吸动效。
- **验证结果**：
  - `npm.cmd run android:bridge` & `npx.cmd tsc -p android/bridge/tsconfig.json --noEmit`：通过（`subjump-bridge.js` 48.0 KB，`dict_v0.4.1.subdict` 2.95 MB）。
  - `.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon`：全量 Kotlin 单元测试（含新增短语匹配测试）通过，0 编译警告。
  - **模拟器实机截屏与日志验收**：`adb logcat` 确认 `Loaded SubDict v0.4.1: 91610 entries, 2275 phrases in 4936ms` 且无独立 `:extensions` 进程与异常报错；截屏验证深色主页零空洞、无 Shorts、观看页左右分栏双语字幕与播放器内逐词高亮同步渲染、点击 `got to` 毫秒级离线命中 `get to` 词组并提供「查单词 got」切换。

---

## 后续演进

- OPPO Pad Air 5 真机实测后的 120Hz 高刷适配、底部导航手势白条避让、视频内字幕快捷字号调节与全链路性能优化见独立记录：[0022-android-tablet-120hz-perf-and-overlay-size.md](./0022-android-tablet-120hz-perf-and-overlay-size.md)。
