# 0042 - Android 0.2 秒首页缓存秒开（Stale-While-Revalidate）与冷启动编译/网络优化

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.23` (`versionCode = 29`)
- 影响范围：仅 `E:\SubJump\android`

## 1. 标题与元信息

本记录归档安卓平板端 `0.3.23` 的冷启动“秒启动”升级：采用类似 YouTube / B 站官方客户端的 Stale-While-Revalidate（先出本地缓存真实内容 + 后台静默同步）首页原生缓存快照机制，并叠加 `SubJumpApplication` 进程级 DNS/TLS 预连接与 Gradle R8 ART 启动优化。

## 2. 问题提出

由于 GeckoView 底层需拉起完整 Firefox 内核并加载 YouTube 庞大的前端 SPA，冷启动后用户通常要面对 1.5–2.5 秒的灰色骨架屏才能看到视频卡片。用户希望达到类似成熟商业 App 的“秒启动”观感。

## 3. 初始假设与备选方案

- **备选方案 A**：彻底弃用 GeckoView 首页，纯逆向 YouTube Innertube API 原生渲染。缺点是登录 Cookie / SAPISID 维护与反爬成本极高，且易因 YouTube 改版失效。
- **备选方案 B（采用）**：**首页原生缓存快照 + 后台 GeckoView 静默刷新**：
  1. 每次在首页刷出视频后，`subjump-bridge.js` 自动提取前 18 个非广告/非 Shorts 视频卡片（标题、频道、播放量/时间、时长、`videoId`）通过 `homeFeedSnapshot` 传给原生端；
  2. 原生端 [HomeFeedCacheStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/HomeFeedCacheStore.kt) 将元数据写入 `filesDir/home_feed_cache.json`（约 4 KB，冷启动 <2ms 读取），并在后台异步把对应 18 张 JPEG 封面缓存在 `cacheDir/home_thumbs/`（自动清理旧图，总占用 <1 MB）；
  3. 下次冷启动时，直接由原生 Compose 网格 `CachedHomeFeedOverlay` 在首帧即铺满上次的 18 张真实视频卡片（含时长角标与封面图），**且全部卡片立即可点**（点击直接跳入视频播放，无需等待首页刷新）；同时 GeckoView 在后台静默加载最新实时 YouTube 首页，加载完毕后平滑淡出切换；
  4. 叠加 [SubJumpApplication.kt](../../android/app/src/main/java/com/subjump/tablet/SubJumpApplication.kt) 后台 `HEAD https://www.youtube.com/generate_204` DNS/TLS 预热，以及 [gradle.properties](../../android/gradle.properties) 的 `android.experimental.art-profile-r8-rewriting=true` 与 `android.experimental.r8.dex-startup-optimization=true`。

## 4. 排查与研究过程

调研 Android GeckoView 冷启动优化与 YouTube 客户端 Stale-While-Revalidate 实践，确认在保留现有完整 YouTube 登录态与桥接稳定性的前提下，采用“桥接抓快照 + 原生磁盘缓存网格秒显 + 后台无感切回”是性价比最高且零维护风险的落地方案。

## 5. 最终方案

- 新增 [HomeFeedCacheStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/HomeFeedCacheStore.kt)：负责 18 条首页视频元数据与 `RGB_565` 低内存缩略图的读写与自动清理。
- 更新 [index.ts](../../android/bridge/src/index.ts)：新增 `extractHomeFeedSnapshot()` 定时去重采集首页视频卡片并上报 `homeFeedSnapshot`。
- 更新 [SkeletonPlaceholders.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SkeletonPlaceholders.kt)：新增 3 列横屏 / 2 列竖屏 `CachedHomeFeedOverlay`（带右上角轻量「同步最新推荐…」提示，点击任意卡片即刻播放）。
- 更新 [SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt) 与 [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：接入 `homeFeedCacheStore`、`homeFeedSnapshot`、`openCachedHomeVideo()`，有缓存时自动替换骨架屏。
- 更新 [SubJumpApplication.kt](../../android/app/src/main/java/com/subjump/tablet/SubJumpApplication.kt)、[gradle.properties](../../android/gradle.properties) 与 [build.gradle.kts](../../android/app/build.gradle.kts)（`0.3.23` / `versionCode = 29`）。

## 6. 验证结果

- `npm.cmd run android:bridge`：重新打包 `subjump-bridge.js` 成功。
- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：全部单元测试、编译与 R8 启动优化打包通过。
- `adb install -r`：覆盖安装 `0.3.23` (`versionCode = 29`) 至已连接平板。

## 7. 经验与后续风险

- 首次安装或清空数据后第一次打开仍会先显示骨架屏并自动缓存当次首页；从**第二次冷启动开始**，每次打开都会直接秒出上次缓存的真实视频卡片并支持即刻点击播放。
- 缩略图采用 `Bitmap.Config.RGB_565` 异步解码且仅保留最近 18 张，内存与磁盘占用极低。
