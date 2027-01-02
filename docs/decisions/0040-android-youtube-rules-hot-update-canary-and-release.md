# 0040 - Android YouTube 规则热更新、自动回滚、每日金丝雀巡检与 GitHub Release 发布

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.18` (`versionCode = 24`)
- 影响范围：`android/`、`scripts/build-android-bridge.mjs`、`scripts/canary-youtube.mjs`、`.github/workflows/youtube-canary.yml`、`README.md`

## 1. 标题与元信息

本记录归档 SubJump 安卓平板端 `0.3.18` 的 YouTube 页面/字幕规则热更新（方案 A：GitHub + jsDelivr 双源）、自动熔断回滚保护、每日 GitHub Actions 金丝雀巡检、README 同步更新，以及面向 GitHub `main` 与 Releases（`android-v0.3.18`）的完整发布流程。

## 2. 问题提出

安卓平板端深度依赖 `subjump-bridge.js` 解析 YouTube DOM 与字幕轨。如果 YouTube 前端改版，硬编码在 APK 中的选择器失效会导致必须重新编译发包；同时项目仓库尚无安卓平板端的完整代码提交、README 介绍与 GitHub Release APK 分发入口。

## 3. 初始假设与备选方案

- **规则托管方案**：采用方案 A（零成本）——将纯数据规则文件 `android/rules/yt-rules.json` 直接放在本仓库 `main` 分支，客户端优先从 `cdn.jsdelivr.net/gh/Li-Wen-Zheng/SubJump@main/android/rules/yt-rules.json` 拉取，失败自动降级到 `raw.githubusercontent.com`。
- **安全与稳定性**：仅热更纯 JSON 数据（选择器数组与可选 `extraCss`，不含任意可执行 JS）；APK 内置 `assets/yt-rules-default.json` 兜底；连续 2 次在播放页异常时自动拉黑该远程版本并回滚内置规则。

## 4. 排查与研究过程

1. 核查仓库远端为 `https://github.com/Li-Wen-Zheng/SubJump.git`（`main` 分支），`gh` CLI 已登录且具备 `repo` 与 `workflow` 权限。
2. 确认 `.gitignore` 已排除 `android/.gradle/`、`android/app/build/`、`subjump-bridge.js` 与 `.subdict` 等大体积构建产物，可干净提交源码与规则文件。

## 5. 最终方案

1. **规则文件与构建同步**：
   - 新增 [yt-rules.json](../../android/rules/yt-rules.json)（`schemaVersion = 1, version = 1`），涵盖 `player` / `video` / `skipAdButtons` / `title` 多候选选择器、`extraCss` 补丁槽与 `innertube` 客户端参数。
   - 更新 [build-android-bridge.mjs](../../scripts/build-android-bridge.mjs) 在构建桥接脚本时自动复制 `yt-rules.json` 到 `android/app/src/main/assets/yt-rules-default.json`。
2. **原生热更新与自动回滚**：
   - 新增 [YouTubeRulesManager.kt](../../android/app/src/main/java/com/subjump/tablet/data/YouTubeRulesManager.kt)：支持 6 小时静默检查、手动检查、Schema 校验、原子写入与连续 2 次播放页失败自动拉黑回滚。
   - 在 [index.ts](../../android/bridge/src/index.ts)、[YouTubeWebViewController.kt](../../android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt)、[SubJumpViewModel.kt](../../android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)、[MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 与 [SettingsScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt) 接入 `setRules`、启动静默更新、健康上报及「设置 → 复习、缓存与快捷键」中的「YouTube 适配规则热更新」卡片。
3. **每日金丝雀巡检与文档发布**：
   - 新增 [canary-youtube.mjs](../../scripts/canary-youtube.mjs) 与 [youtube-canary.yml](../../.github/workflows/youtube-canary.yml)（每日 UTC 02:00 / 北京时间 10:00 自动巡检）。
   - 更新 [README.md](../../README.md) 补充 Android 平板端特性、Releases 下载指引与构建命令。
   - 版本升级至 `0.3.18` (`versionCode = 24`)，补充 `YouTubeRulesManager.isValidRuleSchema` 单元测试，提交推送 `main` 并发布 GitHub Release `android-v0.3.18`（附 `subjump-tablet-0.3.18-arm64.apk`）。

## 6. 验证结果

- `node scripts/canary-youtube.mjs`：规则校验与 YouTube 实时巡检通过。
- `npm.cmd run android:bridge`：成功构建 `subjump-bridge.js` 并同步 `yt-rules-default.json`。
- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：编译、单元测试与 Release 打包通过。
- `adb install -r release\subjump-tablet-0.3.18-arm64.apk`：已覆盖安装至已连接平板。
- `git push origin main` 与 `gh release create android-v0.3.18`：已推送仓库并上线 Release。

## 7. 经验与后续风险

- 后续若 YouTube 改版导致选择器或页面布局异常，只需编辑仓库中的 `android/rules/yt-rules.json` 并将 `version` 递增 1 推送至 `main`，所有已安装平板即可在 6 小时内（或点击「检查规则更新」立即）自动热更生效，无需重新打包 APK。
- jsDelivr CDN 对 `@main` 分支存在短时缓存（通常数分钟），必要时客户端会自动回退到 GitHub Raw 或可手动重检。
