# 0034 — Android 平板：苹果闹钟倍速滚轮、触感震动、字幕满行左对齐、全局分块视觉引导、AI 流式秒出与单词发音修复

- **日期**：2027-01-02
- **状态**：已完成（单元测试 + `arm64-v8a` R8 Release APK 编译 + 已安装 `0.3.9 / versionCode=15` 到 OPPO Pad）
- **范围**：仅限 `E:\SubJump\android`（不动浏览器扩展 `packages/*`、`extension/*`）
- **相关记录**：[0033-android-floating-inspector-free-translators-categorized-settings-perf-and-motion.md](0033-android-floating-inspector-free-translators-categorized-settings-perf-and-motion.md)

---

## 1. 问题提出

用户在使用 Android 平板版 `0.3.8` 后提出 6 项核心体验与问题修复需求：

1. **视频倍速改成上下滑动，类似苹果闹钟滚轮手感**，快速调节倍速。
2. **播放与常用交互增加震动/触感反馈**。
3. **视频内嵌字幕排版优化**：第一行尽可能占满整行再换行，换行后的第二行不要居中，而是顺着左侧往下排；中文翻译保持居中。
4. **全局界面分块与视觉引导**：底部播放控制栏（首页、原网页、播放、倍速、复习、设置等按钮）目前都在同一背景图层下、缺乏分块概念和视觉引导；首页顶栏/侧栏、字幕栏顶栏、复习页顶栏等其他区域也统一做分块区分。
5. **排查并解决 AI 解析词语/拆句很慢的问题**：用户在电脑端（桌面 Glide 等）几乎秒出，但在平板端即便云端模型也很慢。
6. **修复单词无法发音的问题**。

---

## 2. 初始假设与备选方案

| 议题 | 初始假设 | 备选方案与取舍 |
| :--- | :--- | :--- |
| 单词无法发音 | Android 11+ 包可见性限制导致 `TextToSpeech` 无法绑定系统引擎，且国产平板自带 TTS 往往缺少英语语音包。 | **方案 A**：仅加 `<queries>` 修系统 TTS（在无英文语音包的国产平板上依然可能无声或机械音）。<br>**方案 B（采用）**：补齐 `TTS_SERVICE` `<queries>` + 构建多级发音引擎（词/短语优先有道 `dictvoice` 美式真人音频、长句优先 Google TTS，落盘 `cacheDir/tts_audio` LRU 缓存实现重复秒播，离线或异常自动无缝回退系统 `TextToSpeech`）。 |
| AI 解析极慢 | 怀疑平板端未启用 SSE 流式响应，且未针对混合思考模型（Gemini 2.5 / DeepSeek / Qwen3 / GLM-4.5 等）关闭隐藏思考链。 | **方案 A**：仅缩短 Prompt（治标不治本，思考模型仍会空转 5–15 秒）。<br>**方案 B（采用）**：对标 `E:\Glide\src\core\ai\stream.ts`，OpenAI 兼容与 Gemini 原生双双升级为 SSE 流式输出（首字 <1s 秒出）+ 按模型家族精确关闭默认深度思考（设置中可按需手动开启）+ 查词/拆句浮窗实时流式渲染 Markdown。 |
| 震动反馈 | 需要检查平板是否具备物理线性马达以及是否缺失 `VIBRATE` 权限。 | **方案（采用）**：补充 `VIBRATE` 权限，建立统一 `SubJumpHaptics`（API 30+ `VibrationEffect.Composition` 原语 / API 29 `EFFECT_*` / `performHapticFeedback`），并对无物理马达平板配套视觉冲击波/微回弹动效与可选轻脆微音效开关。 |
| 视频内字幕换行 | Bridge 中可能启用了 `text-wrap: balance` 且容器整体 `text-align: center`。 | 去除英文行 `is-balanced`，改为自然 `text-wrap: wrap` + `width: fit-content; align-self: center; text-align: left`，中文保持 `width: 100%; text-align: center`。 |
| 苹果闹钟倍速滚轮 | 原为静态 `DropdownMenu`。 | **双入口融合（采用）**：直接按住倍速胶囊上下拖动即可触发悬浮滚轮实时调速；点击胶囊则展开 3D 圆柱透视 + `rememberSnapFlingBehavior` 惯性吸附滚轮弹窗（每格触发 `wheelDetent` 触感，附带一键复位 `1.0x`）。 |
| 全局分块视觉引导 | 原 `ControlGroup` 与播放主控台背景全透明，所有按钮平铺在同一底色上。 | 统一采用「深底 `Canvas` + 浮起胶囊块 `SurfaceElevated` + `1dp Border` + 中央主控台高亮视觉锚点」的设计语言，覆盖播放控制栏、字幕栏顶栏、首页顶栏/侧栏、复习页顶栏。 |

---

## 3. 排查与研究过程

1. **发音故障实机排查**：
   - 检查 `AndroidManifest.xml` 发现完全缺失 `<queries>` 声明 `android.intent.action.TTS_SERVICE`，导致在 Android 15（targetSdk 35）上 `TextToSpeech` 被包可见性拦截。
   - 通过 `adb shell pm query-services -a android.intent.action.TTS_SERVICE` 查实该 OPPO Pad 仅安装了 `com.oplus.ttsaccessibilityengine`，极易缺少高质量英文离线语音包。
   - 实测验证 `https://dict.youdao.com/dictvoice?audio=neural&type=2`（200 OK，`10.8 KB` `audio/mpeg`）与 `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=...`（200 OK，`22 KB` `audio/mpeg`）均稳定秒返标准音频。
2. **AI 极慢根因定位**：
   - 对比 `E:\Glide\src\core\ai\stream.ts` 与 Android `AiApiClient.kt` 定位出两大根因：
     - Android 端 `callOpenAiCompatible` 与 `callGeminiNative` 全程采用**非流式**阻塞请求，必须等全部 300–500 token 生成完毕才一次性显示；
     - Android 端未发送任何关闭思考参数，导致默认的 `gemini-2.5-flash`、`deepseek`、`qwen3`、`glm-4.5`、`doubao-seed`、`hy4` 等云端模型每次查词都在后台静默消耗 5–15 秒思考 token。
3. **震动硬件实机检测**：
   - 通过 `adb shell dumpsys vibrator_manager` 实测该 OPPO Pad 的 `Vibrators:` 列表为空（系统键盘等所有震动请求均标记 `ignored_unsupported`），即**该型号平板硬件上未配备物理震动马达**。因此既要为带马达的手机/平板提供顶级硬件 `VibrationEffect` 触感，也要为无马达平板补足视觉微震回弹与可选轻音效。
4. **视频内嵌字幕根因定位**：
   - 检查 `android/bridge/src/index.ts` lines 1160–1415，确认 `#subjump-player-overlay` 使用 `text-align: center` 且 `layoutOverlaySync()` 对 2 行英文强制加了 `.is-balanced`（`text-wrap: balance`），导致第一行被刻意截短居中，第二行同样居中。

---

## 4. 最终方案

1. **多级真人/神经发音修复**（[AndroidManifest.xml](file:///E:/SubJump/android/app/src/main/AndroidManifest.xml)、[TtsSpeaker.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/audio/TtsSpeaker.kt)、[SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)）：
   - Manifest 新增 `TTS_SERVICE` `<queries>` 与 `VIBRATE` 权限。
   - `TtsSpeaker` 升级为：本地磁盘 LRU 缓存（`cacheDir/tts_audio`，上限 16MB）→ 在线 MP3（单词/短语优先有道 `dictvoice`，长句优先 Google TTS，经 `MediaPlayer` `USAGE_MEDIA/CONTENT_TYPE_SPEECH` 播放）→ 离线/异常无缝回退 Android 系统 `TextToSpeech`；异步异常再通过 Toast 反馈。
2. **AI 流式秒出 + 关闭隐藏思考**（[AiApiClient.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/network/AiApiClient.kt)、[SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)、[InspectorDialog.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)、[SettingsScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)）：
   - 为 OpenAI 兼容接口（`stream: true`）与 Gemini 原生接口（`:streamGenerateContent?alt=sse`）实现完整 SSE 流式读取，并兼容非流式 JSON 代理回退、`/chat/completions` 与 `/v1/chat/completions` 404 自动回退、流式 `<think>` 标签剥离。
   - 新增 `aiThinkingEnabled`（默认 `false`），精确抑制 DeepSeek/GLM-4.5/Doubao Seed（`thinking: {type: "disabled"}`）、Qwen3（`enable_thinking: false`）、混元 Hy3/Hy4（`reasoning_effort`）、Gemini 2.5/3（`thinkingConfig: {thinkingBudget: 0}` / `reasoning_effort: "none"`），并在设置「翻译与 AI」中提供开关。
   - `InspectorDialog` 在流式首字到达后立即渲染 Markdown 并显示「流式生成中/流式拆解中」，不再整段白等。
3. **视频内嵌字幕满行左对齐 + 译文居中**（[index.ts](file:///E:/SubJump/android/bridge/src/index.ts) + 重新打包 `subjump-bridge.js`）：
   - 移除英文 `.subjump-ov-en` 的 `is-balanced` 均衡折行，容器最大宽度提至 `min(94%, 960px)`。
   - `.subjump-ov-en` 使用 `width: fit-content; max-width: 100%; align-self: center; text-align: left;`：单行时自动居中，多行时第一行铺满后再换行，第二行顺着左侧自然对齐；`.subjump-ov-zh` 保持 `width: 100%; text-align: center`。
4. **苹果闹钟式上下滑动倍速滚轮 + 统一震动/触感引擎**（[SubJumpHaptics.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/SubJumpHaptics.kt)、[ControlDock.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)、[MotionTokens.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/MotionTokens.kt)、[Theme.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/Theme.kt)、[MainActivity.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt)）：
   - `AppleSpeedWheelControl` 支持 17 档精细倍速（`0.5x` ~ `2.0x`）：按住倍速胶囊上下滑直接呼出迷你滚轮 HUD 实时调速；点按呼出 3D 圆柱透视（`rotationX` + 缩放 + 渐隐遮罩 + 中央选中条 + `rememberSnapFlingBehavior` 惯性吸附）苹果闹钟滚轮弹窗，每跨一格触发 `SubJumpHaptics.wheelDetent`。
   - `SubJumpHaptics` 统一驱动播放/暂停冲击震动、切句/重播、滚轮刻度、收藏确认、遗忘提示，并在播放/暂停键叠加 GPU 扩散脉冲环与弹簧微回弹；设置页「外观与动效」自动检测硬件马达状态，提供「触感震动」与「滚轮与按键轻脆微音效」双开关。
5. **全局分块胶囊与视觉层级引导**（[ControlDock.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)、[SubtitlePanel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)、[HomeAppShell.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt)、[ReviewScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt)）：
   - 底部控台划分为 4 大独立浮起模块：「导航与时间块」+ 中央高亮「核心播放主控台」+「倍速与精听块」+「字幕显示与工具块」（竖屏双排同样分组）。
   - 字幕栏顶栏拆为「字幕轨/进度/选词块」与「视图与翻译工具块」；首页顶栏拆为「后退/刷新块」「搜索主块」「主题/账号块」，首页侧栏拆为「浏览」「精听学习」「设置」三大卡片块；复习页顶栏拆为「返回标题块」「模式切换块」「偏好与操作块」。
6. **版本递增**：[build.gradle.kts](file:///E:/SubJump/android/app/build.gradle.kts) 升至 `0.3.9 (versionCode = 15)`。

---

## 5. 验证结果

- `npm.cmd run android:bridge`：成功重新构建 `android/app/src/main/assets/subjump_ext/subjump-bridge.js`（86.2 KB）。
- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：**BUILD SUCCESSFUL**，新增的 AI 思考抑制、端点候选、流式 `<think>` 剥离与 TTS 文本规范化/语种检测单元测试全部通过，R8 与 LintVital 无报错。
- `adb install -r E:\SubJump\android\app\build\outputs\apk\release\app-release.apk`：成功安装 `0.3.9 (versionCode = 15)` 至 OPPO Pad，应用启动与分享 Intent 投递无崩溃。
- 在线接口实测：有道 `dictvoice`（单词/短语）与 Google TTS（长句）均返回 200 `audio/mpeg`。
- 实机截屏时平板处于锁屏状态，故未绕过锁屏直接采集亮屏截图，待用户解锁平板直接体验验收。

---

## 6. 经验与后续风险

- **无震动马达平板的物理限制**：实测 OPPO Pad 的 `VibratorManagerService` 无硬件马达（`Vibrators:` 为空），因此无论应用调用任何 Android 震动 API 都无法产生机身物理抖动；已在带马达设备上完整支持 `VibrationEffect.Composition`，同时为无马达平板配套视觉脉冲微震动效及设置内可选的轻脆拨盘微音效。
- **第三方中转 API 兼容性**：部分非标准 OpenAI 中转网关可能对未知参数敏感或忽略 `stream: true`；当前已将关闭思考参数严格限制到已知模型家族，并内置 `application/json` 非流式回退解析，避免 400 报错。
- **在线发音网络依赖**：有道 `dictvoice` 国内直连极快，长句 Google TTS 需能访问 Google（与用户正常观看 YouTube 的网络环境一致），且断网时会自动回退到已解除 `<queries>` 限制的 Android 系统 TTS。
