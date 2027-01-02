# 0041 - Android 12+ 自然开屏退场动效（X / YouTube 风格）

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.19` (`versionCode = 25`)
- 影响范围：仅 `E:\SubJump\android`

## 1. 标题与元信息

本记录归档安卓平板端 `0.3.19` 新增的 Android 12+ 原生开屏退场动效，采用类似 X / YouTube 的克制、自然、零阻塞揭幕过渡。

## 2. 问题提出

用户希望冷启动开屏过渡更自然（对标 X / YouTube），避免默认系统开屏生硬硬切进入首页，同时不增加额外的启动等待时长。

## 3. 初始假设与备选方案

- **备选方案 A**：在 Compose 层加一个全屏自绘开屏页并强行 `delay(800ms)`。缺点是会拖慢真实可交互时间，且在系统原生 Splash 之后再弹第二层开屏会产生“双开屏”割裂感。
- **备选方案 B（采用）**：直接接入 Android 12+ 系统原生 `SplashScreen` API（`values-v31/themes.xml` + `splashScreen.setOnExitAnimationListener`），由硬件加速的 `ObjectAnimator` 对系统开屏图标做「轻蓄力回缩 `1.0 → 0.90`（105ms）→ 平滑放大淡出 `0.90 → 1.38`（235ms）」并同步淡出深色画布，总耗时约 340ms，零额外启动阻塞、零双开屏割裂。

## 4. 排查与研究过程

确认 `android/app/src/main/res/drawable/ic_launcher_foreground.xml` 为纯矢量高清图标，`values/themes.xml` 背景为 `#FF121211`（与 `SubJumpColors.Canvas` 一致），无需引入额外第三方 Splash 依赖库即可通过 API 31+ 原生接口无损实现。

## 5. 最终方案

- 新增 [themes.xml (v31)](../../android/app/src/main/res/values-v31/themes.xml)：配置 `windowSplashScreenBackground = #FF121211` 与 `windowSplashScreenAnimatedIcon = @drawable/ic_launcher_foreground`。
- 更新 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：新增 `installNaturalSplashExitAnimation()`，在 API 31+ 上注册 `splashScreen.setOnExitAnimationListener`，以 `PathInterpolator(0.22f, 1f, 0.36f, 1f)` 实现自然的轻呼吸放大淡出并在结束/取消时安全调用 `splashView.remove()`。
- 更新 [build.gradle.kts](../../android/app/build.gradle.kts) 至 `versionCode = 25`、`versionName = "0.3.19"`。

## 6. 验证结果

- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：编译、单元测试与 Release 打包通过。
- `adb install -r`：已安装 `0.3.19` (`versionCode = 25`) 至已连接平板。

## 7. 经验与后续风险

- Android 12+ 原生 `SplashScreen` 退出监听仅在冷启动时触发，热启动或切后台恢复不会打扰用户；且动画完全在系统层硬件合成，零额外启动延迟。

## 后续修复（2027-01-02 · `0.3.20` / `versionCode = 26`）

- **用户需求**：适当延长开屏停留时间，给后台首页数据预加载留足时间。
- **改动**：在 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 的 `installNaturalSplashExitAnimation()` 中增加 `ViewTreeObserver.OnPreDrawListener`：开屏至少柔和停留 `650ms`，并智能等待 `viewModel.initialHomeReady` 就绪（最长上限 `1650ms`，避免弱网永久卡住）；同时将退场动效从 `340ms` 舒展至 `460ms`（`140ms` 轻蓄力 + `320ms` 放大淡出揭幕），揭幕时首页已基本加载完成。版本号更新至 `0.3.20` (`versionCode = 26`)。

## 后续修复（2027-01-02 · `0.3.21` / `versionCode = 27`）

- **用户反馈**：感觉内容在开屏结束后才开始加载，希望点击图标第一时间就并发加载。
- **根因排查**：
  1. `OnPreDrawListener` 返回 `false` 会阻塞首帧 Layout 与 `GeckoView`（`SurfaceView`）挂载，导致 YouTube 画面渲染被开屏本身挡住；
  2. 此前 `SubJumpApplication.onCreate()` 仅预热 `GeckoRuntime`，未提前打开 `GeckoSession` 和发起 `loadUri(YOUTUBE_HOME_URL)`。
- **根治方案**：
  - [SubJumpApplication.kt](../../android/app/src/main/java/com/subjump/tablet/SubJumpApplication.kt) 与 [YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt)：新增 `GeckoRuntimeSingleton.prewarmAndLoadHome()`，点击图标进入 `Application.onCreate()` 的 **0ms 瞬间**立即创建 `GeckoRuntime`、预装内置桥接扩展、打开 `GeckoSession` 并发起 YouTube 首页加载；`MainActivity` 创建 `YouTubeWebViewController` 时直接无损接管该已加载中的会话，零重复请求。
  - [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：移除阻塞首帧挂载的 `OnPreDrawListener`，改为零阻塞 `LaunchSplashVeil` 浮层覆盖在正在全速渲染的 `GeckoView` 之上（至少展示 `420ms`，就绪即揭幕、最长 `1450ms`），退场后彻底卸载（0% 后台开销）。版本号更新至 `0.3.21` (`versionCode = 27`)。

## 后续修复（2027-01-02 · `0.3.22` / `versionCode = 28`）

- **用户反馈**：`0.3.21` 新增的 Compose `LaunchSplashVeil` 与系统原生开屏交接存在双图标大小跳变且受 `SurfaceView` 层级影响。
- **修复**：移除 Compose `LaunchSplashVeil`，恢复纯原生 Android 12+ `splashScreen.setOnExitAnimationListener`（420ms 轻蓄力放大淡出揭幕，零双图标跳变、零 `OnPreDrawListener` 阻塞），同时完整保留 `SubJumpApplication.onCreate()` 的 T=0ms `GeckoSession` + YouTube 首页抢先预加载。版本号更新至 `0.3.22` (`versionCode = 28`)。



