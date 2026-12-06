# 决策记录-0006：SubJump v0.2.0 发布

- 状态：已解决
- 日期：2026-12-06
- 相关文件：`package.json`、`extension/package.json`、`extension/wxt.config.ts`、`README.md`、`AGENTS.md`、`scripts/bump.mjs`、`release/subjump-0.2.0-chrome.zip`、`release/subjump-0.2.0-edge.zip`
- 相关记录：[0001](0001-youtube-background-download.md)、[0002](0002-download-quality-and-folder-export.md)、[0003](0003-library-fullscreen-split-layout.md)、[0004](0004-pretranslate-subtitles-on-video-download.md)、[0005](0005-library-font-size-and-playback-resume.md)

## 问题提出

v0.1.0-r2 发布后，项目陆续完成了一批离线视频相关功能，但一直停留在本地未提交状态。用户要求「更新项目，发布新的 release，先和我说你要怎么更新，我确定了再发布」。

发布前工作区状态：

- 18 个已修改文件、5 个新增代码/测试文件、5 篇未跟踪的决策记录；
- 根目录与扩展版本仍为 `0.1.0`；
- 已有 GitHub Release 为 `v0.1.0-r2`（标题「SubJump v0.1.0」）；
- 本次改动集中在 YouTube 后台下载、下载分辨率、导出/导入、播放页布局与离线播放体验。

## 初始假设与备选方案

- **沿用 0.1.0 版本号重新打包**：否决。已有 `v0.1.0-r2`，再次复用会让 tag、Release 与安装包无法区分。
- **发 v0.1.1**：否决。本次包含多项用户可见的新功能，不是纯修复，语义化版本应递增 minor。
- **发 v0.2.0**：采用。功能新增、无破坏性变更，符合 minor 版本语义。
- **直接通过 GitHub 网页上传 zip**：否决。无法同时完成源码提交、tag、README 版本号与 manifest 版本的一致性，流程也不可复现。
- **把旧 Release 覆盖重发**：否决。保留 `v0.1.0-r2` 供用户回退，历史版本独立可查。

## 排查与研究过程

1. 检查 `git status`、`git log --oneline -15`、`git tag -l`、`git remote -v`：确认 `main` 与 `origin/main` 一致，HEAD 为 `12e0081`，tag `v0.1.0-r2` 指向该提交；工作区存在待发布改动。
2. 通过 `git diff --stat` 确认改动规模：18 个修改文件、1699 行新增、175 行删除；另含 5 篇决策记录与 4 个新源码/测试文件。
3. 通过 `gh release list` 与 `gh release view` 确认旧 Release 的 tag、说明与资产（chrome/edge 两个 zip），新 Release 不覆盖旧版本。
4. 阅读 `scripts/bump.mjs` 后确认：脚本会统一更新根 `package.json`、`extension/package.json`、`wxt.config.ts`，但 README 只替换带 `v` 前缀的版本号。
5. 阅读 README 后发现 4 处不带 `v` 前缀的 `0.1.0`（当前版本说明、Releases 下载文件名、本地加载路径），需要在 bump 后手工修正。
6. 同时更新 `AGENTS.md` 中「当前版本/本地 Chrome 加载目录」的描述，避免打包规范指向旧目录。

## 最终方案

1. 运行 `npm.cmd run compile`：`typecheck` + `vitest` + `build` 全部通过。
2. 运行 `node scripts/bump.mjs 0.2.0`，版本从 `0.1.0` 升至 `0.2.0`，同步三处包/配置与 README 徽章。
3. 将 README 中剩余 4 处 `0.1.0` 全部替换为 `0.2.0`，并更新 `AGENTS.md` 的当前版本路径为 `release/subjump-0.2.0-chrome`。
4. 运行 `npm.cmd run zip`，生成 `release/subjump-0.2.0-chrome.zip`、`release/subjump-0.2.0-edge.zip` 及解压目录 `release/subjump-0.2.0-chrome`；确认 `manifest.json` 中 `version` 为 `0.2.0`。
5. 提交全部代码、测试、文档与 5 篇既有决策记录，提交 `e8fd604`（`feat: release v0.2.0`），推送到 `origin/main`。
6. 创建并推送附注 tag `v0.2.0`。
7. 使用 `gh release create v0.2.0` 创建 Release，标题「SubJump v0.2.0 — 离线视频下载与播放增强」，上传 chrome/edge 两个 zip；发布说明列出后台下载、分辨率选择、导出/导入、全屏分栏、字幕预翻译、字号与续播等更新。
8. 新增本篇发布决策记录并提交。

关键参数：

- 版本：`0.2.0`，tag：`v0.2.0`；
- 安装包：`subjump-0.2.0-chrome.zip`、`subjump-0.2.0-edge.zip`（Edge 复用 Chromium 包）；
- Release 地址：https://github.com/Li-Wen-Zheng/SubJump/releases/tag/v0.2.0

## 验证结果

- `npm.cmd run compile`：typecheck 通过；9 个测试文件、85 个测试全部通过；构建成功，产物总大小 4.40 MB。
- `npm.cmd run zip`：成功生成两个 zip，大小均为 3,450,079 字节；`release/subjump-0.2.0-chrome/manifest.json` 的 `version` 为 `0.2.0`。
- `git push origin main`：`12e0081..e8fd604` 推送成功；`v0.2.0` 标签推送成功。
- `gh release view v0.2.0`：Release 已发布（非草稿、非预发布），两个资产状态均为 `uploaded`，大小 3,450,079 字节，SHA-256 均为 `c4c7ad7b5947b0003edb482c7df13e0d9e29ffef97948fdba97c3588b58f1cbb`（chrome 与 edge 为同一构建产物）。
- 验收结论：v0.2.0 发布完成，旧版 `v0.1.0-r2` 保留。

## 经验与后续风险

- `scripts/bump.mjs` 只替换 README 中带 `v` 前缀的版本号，之后升版本仍需手工检查纯数字版本号与 zip 文件名。
- 打包目录随版本变化，用户本地 Chrome 原加载的是 `release/subjump-0.1.0-chrome`；升级后需改为加载 `release/subjump-0.2.0-chrome`，扩展 ID 与本地数据不受影响。
- 推送时 GitHub 提示默认分支存在 5 个 Dependabot 漏洞（2 个 critical、3 个 moderate），与本次发布无关，后续应单独处理依赖升级。
- 建议后续在 `bump.mjs` 中支持纯数字版本号替换，减少发布时的手工步骤。
