# 0043 - Android 120Hz 统一原生首页信息流（零冲突秒开 + X 风格刷新提示 + 分类与下拉加载）

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.24` (`versionCode = 30`)
- 影响范围：仅 `E:\SubJump\android`

## 1. 标题与元信息

本记录归档安卓平板端 `0.3.24` 的「解法 2」架构升级：将“发现”首页升级为单一统一的 120Hz 原生 Jetpack Compose 视频卡片流 `NativeHomeFeedScreen`，彻底消除此前冷启动缓存网格与网页版首页自动切换造成的“秒开后又被刷新顶掉”冲突，同时完整保留已登录的 YouTube 推荐算法、分类标签、下拉刷新与无限滚动。

## 2. 问题提出

在 `0.3.23` 中，冷启动虽然实现了 0.2 秒秒出真实缓存视频卡片，但后台 GeckoView 加载完实时 YouTube 首页后会自动淡出替换整个画面，导致用户刚看中视频准备点击时画面突然被另一批新推荐顶走。

## 3. 初始假设与备选方案

- **核心根因**：首页存在“冷启动原生缓存层”和“实时网页层”两套界面切换，且后台刷新完成时无条件抢占前台画面。
- **最终方案（解法 2）**：
  1. 在「发现」首页全程只展示 **唯一一套 120Hz 原生 Compose 信息流**（[NativeHomeFeedScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/NativeHomeFeedScreen.kt)），彻底消除两套界面切换感；
  2. 后台 GeckoView 使用用户真实登录态持续供数（抓取最多 48 条视频 + 顶部 YouTube 分类标签），并支持 `refreshHomeFeed`、`selectHomeChip(index)`、`loadMoreHomeFeed` 三项桥接指令；
  3. **零打扰更新策略（X / 推特模式）**：后台抓到新推荐时**绝不自动顶掉当前屏幕**，而是暂存到 `pendingFreshHomeVideos` 并在顶部弹出轻量气泡「✦ 发现新推荐 · 点击刷新」；用户点击气泡、下拉刷新、点顶栏刷新按钮或切换分类标签时才平滑更新，并实时写回本地磁盘缓存；
  4. 当用户切换到「订阅 / 观看历史 / 稍后观看 / 搜索」或点击右上角「YouTube 账号」时，无缝展示底层实时网页，100% 保留登录与全部 YouTube 原生功能。

## 4. 排查与研究过程

1. 升级 [HomeFeedCacheStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/HomeFeedCacheStore.kt) 为三级缓存（48 张 `LruCache` 内存缓存 + 磁盘缓存 + OkHttp 实时拉取），保证冷启动秒开与无限滚动均无白块卡顿。
2. 在 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 中将首页状态流收集放在 `movableWebStage` 的原生分支内，避免 `movableContentOf` 捕获过期闭包值并隔离根部重组。

## 5. 最终方案

- 新增 [NativeHomeFeedScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/NativeHomeFeedScreen.kt)：支持横屏 3 列 / 竖屏 2 列 120Hz 卡片网格、分类标签栏、Material3 `PullToRefreshBox` 下拉刷新、底部自动/手动无限加载更多、顶部 X 风格「发现新推荐 · 点击刷新」悬浮胶囊。
- 更新 [HomeFeedCacheStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/HomeFeedCacheStore.kt)：三级图片缓存 + 最多 24 条持久化 + `HomeCategoryChip` 模型。
- 更新 [index.ts](../../android/bridge/src/index.ts) 与 [YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt)：扩展 `homeFeedSnapshot`（含 48 条视频与 `chips`）及 `refreshHomeFeed` / `selectHomeChip` / `loadMoreHomeFeed`。
- 更新 [SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)、[MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 与 [build.gradle.kts](../../android/app/build.gradle.kts)（`0.3.24` / `versionCode = 30`）。

## 6. 验证结果

- `npm.cmd run android:bridge`：重新打包 `subjump-bridge.js` 成功。
- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：全部单元测试、编译与 R8 Release 打包通过。
- `adb install -r`：覆盖安装 `0.3.24` (`versionCode = 30`) 至已连接平板。

## 7. 经验与后续风险

- 在 `movableContentOf` 中读取外部 `StateFlow` 时，必须在 lambda 内部 `collectAsState()` 或通过参数对象透传，否则会捕获首次组合的旧快照。
- 若用户想登录/切换 YouTube 账号，只需点击顶栏右上角人像图标（`showWebHeader`），原生首页会自动让位露出 YouTube 顶栏与账号入口，登录完成后再关掉即可继续享受 120Hz 原生首页。
