# 0051 - Android 稳定性修复、多句 A-B 循环、跟读录音对比与安全架构收口

## 1. 标题与元信息

- **日期**：2027-01-02
- **版本**：Android `0.3.29`（`versionCode = 35`）
- **范围**：Android 端网络与缓存底座、桥接与分栏交互、词库备份与数据库优化、多句 A-B 区间循环、跟读录音对比（Shadowing）、ViewModel 领域拆分、安全与发布配置收口。

## 2. 问题提出

在综合评审 Android 端源码后，发现三类值得集中解决的问题：
1. **高优隐性缺陷与短板**：
   - `GeckoRuntimeSingleton.prewarmAndLoadHome` 中内置桥接扩展 ID 误写为 `subjump-android@subjump.app`，与 `manifest.json` 的 `subjump@subjump.app` 不一致，导致 `Application.onCreate()` 阶段预热静默失败；
   - 词库导出导入仅依赖剪贴板粘贴，大词库存在 Binder `TransactionTooLargeException` 风险且不方便跨端/导入 Anki；
   - AI 逐词拆解与语境解释仅存于内存 LRU，杀进程即丢失；
   - 4 处网络模块各自创建独立 `OkHttpClient`；`VocabDatabase` 未启用 WAL 且批量导入未包单事务；`TtsSpeaker` 未申请音频焦点且设置页清理缓存未覆盖封面图与发音录音目录；外部跳转仅支持 `ACTION_SEND` 不支持 `ACTION_VIEW`，且续播仅记录最近 1 条视频。
2. **精听核心场景能力缺口**：
   - 仅支持单句循环，缺少连续多句 A-B 区间循环；
   - 缺少平板端本地跟读录音与「原声 → 录音」连续对比（Shadowing）。
3. **工程可维护性与安全配置**：
   - `SubJumpViewModel.kt` 超过 2100 行，聚合了首页 Feed、翻译队列、AI 查词、词库等全部状态；
   - API Key 以明文存在普通 `SharedPreferences` 且未排除系统自动备份；全局放开了 `usesCleartextTraffic="true"`；Release 构建固定使用 debug 签名；免费翻译引擎缺少自动故障切换；`android/README.md` 描述滞后。

## 3. 初始假设与备选方案

- **ViewModel 重构**：对比「一步重写全部 UI 签名」与「在 `SubJumpViewModel` 内部按领域抽离 Coordinator 并保留外部公开契约」，选择后者，既把核心状态机解耦、将 `SubJumpViewModel.kt` 精简 60%，又避免牵连全量 Compose 调用点与既有单测。
- **A-B 循环与跟读对比**：对比「独立弹窗模式」与「内嵌在 `SubtitlePanel` 顶部的紧凑折叠工具条（`LoopRangeBanner` + `ShadowingStudioBar`）」，选择后者，横竖屏分栏中都不遮挡视频和字幕正文，且长按字幕句即可直接设定终点 B。
- **API Key 加密**：对比引入 `androidx.security:security-crypto`（已进入废弃周期且拉入额外依赖）与直接使用 Android 26+ 原生 `AndroidKeyStore` + `AES/GCM/NoPadding` 封装 `ApiKeyCipher` 并自动迁移旧明文配置，选择后者，零新增依赖且在纯 JVM 单测环境安全降级。

## 4. 排查与研究过程

- 核对 [manifest.json](../../android/app/src/main/assets/subjump_ext/manifest.json) 与 [YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt)，确认预热与正式加载使用了两个不同的扩展 ID。
- 核对 [android/bridge/src/index.ts](../../android/bridge/src/index.ts) 的 `setLoopCue` 与 `rAF` 播放循环逻辑，确认只需扩展 `loopCueEndIndex` 参数即可在桥接层零延迟完成多句 A-B 区间回跳。
- 检查 `ReviewScreen.kt` 词库备份对话框、`VocabDatabase.kt` 导入循环、`TtsSpeaker.kt` `MediaPlayer` 回调、`AndroidManifest.xml` 权限与网络配置，逐一确认改动边界。

## 5. 最终方案

### 5.1 高优缺陷与数据底座修复
- **预热修复**：[YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt) 统一引用 `EXTENSION_ID = "subjump@subjump.app"`。
- **共享 HTTP 底座**：新增 [SharedHttpClient.kt](../../android/app/src/main/java/com/subjump/tablet/network/SharedHttpClient.kt)，`AiApiClient`、`HomeFeedCacheStore`、`YouTubeRulesManager`、`TtsSpeaker` 统一通过 `newBuilder()` 复用线程池与连接池。
- **AI 精讲持久化缓存**：新增 [AiExplainCacheStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/AiExplainCacheStore.kt)（SQLite WAL，最多保留 400 条），与内存 LRU 协同，重启后立即可用。
- **词库 SAF 导入导出 & 数据库优化**：
  - 抽离 [VocabBackupDialog.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/VocabBackupDialog.kt)，支持 SAF 导出 `.json` / Anki `.tsv` 与从文件导入 `.json`，同时保留带体积保护的剪贴板快捷方式；
  - [VocabDatabase.kt](../../android/app/src/main/java/com/subjump/tablet/data/VocabDatabase.kt) 启用 WAL 模式，批量导入包在单事务 `importBatch` 中，并新增 `exportToAnkiTsv()`。
- **音频焦点与全量缓存清理**：[TtsSpeaker.kt](../../android/app/src/main/java/com/subjump/tablet/audio/TtsSpeaker.kt) 接入 `AudioFocus` 请求与释放；设置页清理缓存同步覆盖 Gecko 缓存、`home_thumbs`、`tts_audio`、`shadowing` 以及翻译 + AI 精讲缓存。
- **Deep Link 与观看历史**：[AndroidManifest.xml](../../android/app/src/main/AndroidManifest.xml) 新增 `ACTION_VIEW`（`youtube.com`/`m.youtube.com`/`youtu.be`）；[SettingsStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt) 与 [HomeAppShell.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt) 扩展至最多 16 条带进度观看历史下拉列表。

### 5.2 多句 A-B 区间循环与跟读录音对比（Shadowing）
- **A-B 区间循环**：扩展 [android/bridge/src/index.ts](../../android/bridge/src/index.ts) 的 `setLoopCue(enabled, startIdx, endIdx)`、[Models.kt](../../android/app/src/main/java/com/subjump/tablet/model/Models.kt) 的 `loopCueEndIndex`、`SubJumpViewModel` 的 `setLoopRange` / `extendLoopRangeBy` / `setLoopRangeEndAt`；在 [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt) 展示 [LoopRangeBanner](../../android/app/src/main/java/com/subjump/tablet/ui/components/ShadowingBar.kt)（支持 `-1句 / +1句`、长按其他句设终点 B、范围标签 `A 起点 / A-B / B 终点`）。
- **跟读录音对比**：新增 [ShadowingRecorder.kt](../../android/app/src/main/java/com/subjump/tablet/audio/ShadowingRecorder.kt)（AAC/M4A 录音、60ms 实时音量采样、AudioFocus 协商）、[ShadowingCoordinator.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/ShadowingCoordinator.kt) 与 [ShadowingStudioBar](../../android/app/src/main/java/com/subjump/tablet/ui/components/ShadowingBar.kt)，动态申请 `RECORD_AUDIO` 权限，支持录音、原声、听录音以及「原声 → 自动暂停 → 跟读录音」连续对比；并补充外接键盘 `M` 快捷键。

### 5.3 模块拆分、安全与发布配置收口
- **领域拆分**：从 [SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt) 拆出 [HomeFeedCoordinator.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/HomeFeedCoordinator.kt)、[TranslationCoordinator.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/TranslationCoordinator.kt)、[InspectorCoordinator.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/InspectorCoordinator.kt) 与 [ShadowingCoordinator.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/ShadowingCoordinator.kt)，`SubJumpViewModel.kt` 由 2135 行收敛至约 840 行。
- **免费翻译容灾**：[AiApiClient.kt](../../android/app/src/main/java/com/subjump/tablet/network/AiApiClient.kt) 新增 `translateBatchWithFallback`，免费机器翻译引擎失败时自动尝试其余免费引擎并 Toast 提示用户。
- **安全与构建**：
  - 新增 [ApiKeyCipher.kt](../../android/app/src/main/java/com/subjump/tablet/data/ApiKeyCipher.kt) 对 API Key 做 Keystore AES-256-GCM 加密与旧数据无感迁移；
  - 新增 [network_security_config.xml](../../android/app/src/main/res/xml/network_security_config.xml)（全局强制 HTTPS，仅对 `localhost` / `127.0.0.1` / `10.0.2.2` 放行明文 HTTP）、[backup_rules.xml](../../android/app/src/main/res/xml/backup_rules.xml) 与 [data_extraction_rules.xml](../../android/app/src/main/res/xml/data_extraction_rules.xml) 排除设置文件云备份；
  - [build.gradle.kts](../../android/app/build.gradle.kts) 支持可选 `android/keystore.properties` 正式签名（并在 `.gitignore` 忽略），升级版本号至 `0.3.29 (35)`；
  - 更新 [android/README.md](../../android/README.md)，并新增 [SubJumpImprovementsTest.kt](../../android/app/src/test/java/com/subjump/tablet/viewmodel/SubJumpImprovementsTest.kt)。

## 6. 验证结果

- `npm.cmd run android:bridge`：成功构建 `subjump-bridge.js`（94.7 KB）并同步规则与 SubDict。
- `npm.cmd run test`：11 个测试文件、104 项核心/扩展 Vitest 测试全部通过。
- `.\gradlew.bat testDebugUnitTest`：39 项 Android 单元测试全部通过（含新增 5 项单测）。
- `.\gradlew.bat assembleRelease -Pabi=arm64-v8a`：通过 `lintVitalRelease` 与 R8 混淆压缩，生成 `app-release.apk`。
- 真机覆盖安装（ADB `CUD6V495AU5X8DXO`）：安装成功并正常拉起 `MainActivity`，`SubJumpGecko` 与 `AndroidRuntime` 无异常日志（扩展预热 ID 报错已消除）。

## 7. 经验与后续风险

- `ShadowingCoordinator` 的「原声对比」通过监听播放时钟并在目标句尾自动暂停后播放本地录音，若用户在极弱网下发生视频缓冲，`maxWaitMs` 保护会防止流程永久挂起，但可能略微提前切入录音回放，后续可结合桥接层 `waiting/playing` 缓冲事件进一步精确计时。
- `SubtitlePanel.kt`、`SettingsScreen.kt` 与 `InspectorDialog.kt` 仍有进一步按子组件拆分的空间，可在下一轮 UI 迭代中渐进抽离。
- 本次未修改桌面 Chrome 扩展源码（`packages/*`、`extension/*`），无需重新打包扩展 zip。
