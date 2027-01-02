# 0026 · Android 平板端全面审计修复、大屏交互补齐与 120Hz 动效细节升级（v0.3.1）

- **日期**：2027-01-02
- **状态**：已实施并真机实测验证（OPPO Pad Air 5 / `OPD2501` / Android 16 / `v0.3.1` `versionCode=7`）
- **关联记录**：[0025-android-tablet-route-c-app-shell-sqlite-and-perf.md](./0025-android-tablet-route-c-app-shell-sqlite-and-perf.md)
- **影响范围**：`android/app/*`、`android/bridge/src/index.ts`（未修改浏览器扩展 `packages/*` 或 `extension/*`）

---

## 1. 问题提出

在完成 `v0.3.0` 路线 C 升级后，对 `android/` 全仓源码及已连接的 OPPO Pad Air 5 真机界面进行系统性审计，识别出三类此前被忽视的问题与体验缺口：

1. **隐蔽功能与逻辑 Bug**：
   - 字幕翻译缓存键未包含 `subtitleTranslateEngine`，导致从 Google 免费翻译切换为 AI API 后仍命中旧缓存；缺少「清理翻译缓存 / 重翻当前视频」入口。
   - 离线 SubDict 多义项中文未去重（如 `depends on` 重复显示 `依赖；依靠`），且无 AI 语境/搭配时 `saveCurrentLookup` 写入孤立 `[动]` 笔记；查词原形与收藏判重不一致导致同词不同变形重复入库。
   - `InspectorDialog` 点击「前往设置」先调用 `onDismiss()` 触发自动续播再暂停，造成视频突兀闪播。
   - `MainActivity` 无条件常驻 `FLAG_KEEP_SCREEN_ON`，导致主页、复习本、设置页及暂停态平板永不熄屏耗电。
   - 词库 JSON 导入导出缺失 SM-2 记忆曲线进度字段且复制无提示；待复习角标仅随词库增删刷新，不随时间推进更新。
2. **平板大屏核心体验缺口**：
   - 学习分栏底栏 `ControlDock` 缺少带角标的「复习本」入口；主页「继续学习」条整行标题不可点击且跳转走硬重载偏慢。
   - 缺少平板外接物理键盘快捷键（`Space`、`←/→`、`A/D`、`R`、`L`、`P`、`B`、`V`、`Esc`）及系统「分享到 SubJump」直达学习入口。
   - 复习本缺少「编辑词条」与「例句朗读」，且在竖屏/分屏多窗下顶栏与筛选条易挤压；左上角「返回视频」从主页进入时文案不准确；`InspectorDialog` 宽度写死 `0.68f` 不适配竖屏；竖屏主页底栏缺「稍后观看」、顶栏缺 `canGoBack` 禁用态与搜索词回显；TTS 缺英语语音包时静默无反馈。
3. **UI 动效与画布细节**：
   - 主页左侧导航栏缺少选中态 3dp 垂直弹簧高亮条与刷新图标旋转动效；字幕栏缺少批量翻译实时进度与长按单句快速循环；竖屏较矮播放器下视频内双语字幕易占过大画面比例；长按 2.0x 缺少触觉反馈。

---

## 2. 初始假设与备选方案

- **「继续学习」与「复习跳回原视频」提速方案**：
  - 方案 1：继续使用 `session.loadUri(...)` 硬重载 —— 稳定但会重建整个 YouTube 页面与 JS 运行时，耗时 4~5 秒。
  - **方案 2（采用）**：在桥接层新增 `navigateWatch(videoId, startSec)`，在 YouTube 站内优先向 `ytd-app` 派发 `yt-navigate`（携带官方 `watchEndpoint` + `startTimeSeconds`）实现 SPA 秒切，并在 `360ms` 内校验 URL 是否切换，若失败自动兜底 `fallbackLoadUrl`。
- **词条单句长按循环交互方案**：
  - 方案 1：给每张非活跃字幕卡片常驻循环按钮 —— 视觉嘈杂且破坏极简排版。
  - **方案 2（采用）**：在 `CueCard` 外层 `combinedClickable` 与 `InteractiveCueText` 的 `detectTapGestures(onLongPress = ...)` 同步绑定长按单句循环（带 `LONG_PRESS` 震动与 Toast），既保持卡片极简，又零冲突支持任意句一键循环。
- **历史孤立 `[动]` 笔记兼容方案**：
  - 除修复新收藏写入逻辑外，在 `ReviewScreen` 渲染层过滤形如 `^\[[^\]\s]{1,12}\]$` 的历史遗留纯词性笔记，无需执行破坏性数据迁移即可让老词条立刻清爽展示。

---

## 3. 排查与研究过程

1. **真机截屏定位**：通过 `adb shell screencap` + `adb pull` 在 `OPD2501` 实机检查复习本、主页、学习分栏，直接复现并确认了 `depends on` 重复释义 + 孤立 `[动]`、`ContinueWatching` 硬重载缓慢与标题不可点、底栏缺失复习入口等问题。
2. **省电与唤醒锁实证**：改为动态绑定 `FLAG_KEEP_SCREEN_ON` 到 `activeScreen == WATCH && isWatchPage && !paused` 后，通过 `logcat` 捕获到 `OplusAONSmartDim: onWakeLockReleaseLocked` 日志，确认切入复习本或暂停瞬间系统立即释放屏幕常亮锁。
3. **纯 JVM 单测兼容优化**：`extractYouTubeVideoAndTime` 初版使用 `android.net.Uri.parse`，为保证纯 JVM 单元测试零 Android Framework 依赖，重构为 `java.net.URI` + 轻量 query 解析并补充完整单测。

---

## 4. 最终方案

### 4.1 底层缓存、词库与语音服务
- [TranslationCacheStore.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/TranslationCacheStore.kt)：新增 `delete(cacheKey)` 与 `clearAll()`。
- [VocabDatabase.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/VocabDatabase.kt)：JSON 导入导出补齐全部 SM-2 进度字段（兼容旧备份）；`updateFull` 增加重名冲突保护并返回 `Boolean` 支持编辑词条。
- [TtsSpeaker.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/audio/TtsSpeaker.kt)：检测引擎初始化与英语语音包状态，不可用时返回友好中文提示供 Toast 反馈。
- [SubDictEngine.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/SubDictEngine.kt)：SQLite 词典库打开失败时自动关库删库并重建导入一次。

### 4.2 桥接层升级
- [index.ts](file:///E:/SubJump/android/bridge/src/index.ts)：新增 `navigateWatch(videoId, startSec)` SPA 秒切视频；学习模式隐藏 `.ytp-bezel` / `.ytp-doubletap-ui` 残留；`applyEffectiveOverlayFontSize` 随播放器高度自适应限幅防止竖屏双语遮挡画面；长按 2.0x 激活时发送 `haptic` 事件触发原生触觉反馈。

### 4.3 ViewModel、快捷键与系统分享唤起
- [SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)：`translationCacheKey` 纳入 `subtitleTranslateEngine`；新增 `clearTranslationCache()`、`retranslateCurrentVideo()`、`editVocab()`、`openSharedYouTubeText()`、`canGoBack` 流及 60s 定时刷新的 `dueCount`；修复中文释义去重、原形判重收藏与孤立词性笔记；修改 API 字段自动清除过期连接测试态。
- [YouTubeWebViewController.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt)：暴露 `onCanGoBackChanged` 回调并新增 `navigateToVideoSpa()`。
- [AndroidManifest.xml](file:///E:/SubJump/android/app/src/main/AndroidManifest.xml) & [MainActivity.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：新增 `ACTION_SEND` (`text/plain`) 分享直达学习；新增 `dispatchKeyEvent` 平板外接物理键盘快捷键；动态管理 `FLAG_KEEP_SCREEN_ON`；`onResume` 刷新待复习角标；接入桥接 `haptic` 震动与 120Hz 弹性 Toast 胶囊。

### 4.4 UI 与 120Hz 动效精进
- [HomeAppShell.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt)：左侧导航栏加 3dp 弹簧高亮条与图标微弹；顶栏「后退」加 `canGoBack` 禁用态、「刷新」加 360° 弹簧旋转、搜索框同步回显关键词；「继续学习」整行可点击；竖屏底栏补齐「稍后观看」。
- [ControlDock.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)：补回带待复习角标的「复习」入口并适配 1120dp+ 三段式对称布局。
- [SubtitlePanel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)：头部实时显示批量翻译进度（`译 X/N` + 极简转圈）；支持长按任意字幕卡片快捷开关单句循环；复制补 Toast；快捷浮层新增「清空本片译文缓存并重新翻译」。
- [InspectorDialog.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)：修复点「前往设置」误触自动续播；弹窗改为 `fillMaxWidth(0.92f).widthIn(max = 580.dp)` 横竖屏自适应。
- [ReviewScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt)：横/竖屏响应式顶栏与筛选条；动态「返回视频 / 返回首页」文案；闪卡顶部本轮进度条 + 背面例句朗读按钮；新增 `EditVocabDialog` 词条编辑与词库卡片点击编辑；备份弹窗复制反馈与历史孤立词性笔记过滤。
- [SettingsScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)：API 输入框改局部草稿 + 260ms 防抖写入；新增「重翻当前视频」「清理翻译缓存」按钮及键盘快捷键/系统分享说明。
- [build.gradle.kts](file:///E:/SubJump/android/app/build.gradle.kts)：升级至 `versionCode = 7`、`versionName = "0.3.1"`。

---

## 5. 验证结果

1. **静态检查、桥接与单元测试**：
   - `npx.cmd tsc -p E:\SubJump\android\bridge\tsconfig.json --noEmit` 与 `npm.cmd run android:bridge` 通过（生成 `subjump-bridge.js` `70.6 KB`）。
   - 新增 [SubJumpViewModelHelpersTest.kt](file:///E:/SubJump/android/app/src/test/java/com/subjump/tablet/viewmodel/SubJumpViewModelHelpersTest.kt) 覆盖中文释义去重及 4 类 YouTube 分享链接提取。
   - `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a --no-daemon` **零警告** `BUILD SUCCESSFUL`（含全部单元测试、`lintVitalRelease`、R8 混淆与 ART Profile）。
2. **OPPO Pad Air 5（`OPD2501`）真机实测**：
   - `adb install -r` 覆盖升级 `v0.3.1` 成功，冷启动 `TotalTime = 519ms`。
   - 真机截屏核验通过：主页左栏 3dp 白色高亮指示条、置灰禁用态「后退」按钮、左下角「复习 `1`」角标正常；点击「继续学习」标题栏中段直接 SPA 秒切至视频 01:21；右上角实时展示 `译 60/152` 进度；底栏三段式对称显示新「复习 `1`」入口；点击进入复习本确认动态「返回视频」文案、顶部进度条、「编辑词条」与背面例句朗读按钮正常，且 `logcat` 实证系统立即释放 WakeLock 省电；`KEYCODE_ESCAPE` 一键退回视频页，刷新率绿标 `120` 稳定触发，全程零崩溃。

---

## 6. 经验与后续风险

- **缓存键完整性检查**：凡是支持多后端/多引擎切换的持久化缓存，缓存键必须包含全部会影响输出内容的维度（视频、轨道、语言、断句模式、翻译引擎），否则切换引擎后会出现“改了设置却没生效”的隐蔽错觉。
- **动态 WakeLock 管理**：视频类学习 App 切忌在 `Activity.onCreate` 永久挂 `FLAG_KEEP_SCREEN_ON`，将其绑定到真实的播放状态 Flow 才能兼顾观影体验与平板续航。
- **后续演进风险**：`navigateWatch` 依赖 YouTube 的 `yt-navigate` `watchEndpoint`，若未来 YouTube 改版调整内部路由字段，现有 `360ms` 校验兜底会自动切换至 `session.loadUri(...)`，保证功能永不阻断。
