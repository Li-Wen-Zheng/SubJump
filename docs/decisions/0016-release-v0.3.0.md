# 0016 · 发布 v0.3.0 版本并更新 GitHub Releases

- **状态**：已解决
- **日期**：2026-12-09
- **相关文件**：
  - [package.json](../../package.json)
  - [extension/package.json](../../extension/package.json)
  - [extension/wxt.config.ts](../../extension/wxt.config.ts)
  - [README.md](../../README.md)
  - [AGENTS.md](../../AGENTS.md)
- **相关 ADR / 决策记录**：[0009-remove-bilibili-keep-youtube.md](./0009-remove-bilibili-keep-youtube.md)、[0010-google-translate-rate-limit-and-batching.md](./0010-google-translate-rate-limit-and-batching.md)、[0011-sidebar-60fps-gpu-scroll-effects.md](./0011-sidebar-60fps-gpu-scroll-effects.md)、[0012-apple-liquid-glass-dictionary-ui.md](./0012-apple-liquid-glass-dictionary-ui.md)、[0013-default-deadzone-scroll-and-project-audit.md](./0013-default-deadzone-scroll-and-project-audit.md)、[0014-youtube-sabr-background-download.md](./0014-youtube-sabr-background-download.md)、[0015-phrase-collocation-underline-and-lookup.md](./0015-phrase-collocation-underline-and-lookup.md)

---

## 1. 问题提出

自 `v0.2.1` 以来，工作区积累了多项重大功能演进与稳定性修复（涵盖专注 YouTube 平台、Google 翻译批量节流与熔断恢复、字幕侧栏 60/120fps GPU FLIP 滚动引擎、苹果液态玻璃悬停词典卡片、YouTube SABR/UMP 后台视频下载、词组与固定搭配下划线及悬停直查、以及全仓排错与性能优化）。用户要求将版本正式更新为 `0.3.0`，提交并推送代码至远程仓库，并同步发布 GitHub Release `v0.3.0`。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 版本号升级 | 仅执行 `npm.cmd run bump -- 0.3.0` | `scripts/bump.mjs` 仅替换 `README.md` 中的 `v0.2.1`，会遗漏 `README.md` 正文无 `v` 前缀的 `0.2.1` 及 `AGENTS.md` 中的本地加载路径说明 | 先运行 `npm.cmd run bump -- 0.3.0`，再手动检索并同步 `README.md` 与 `AGENTS.md` 中的剩余 `0.2.1` 引用 |
| 发版提交流程 | 直接基于未校验工作区打 tag 推送 | 必须先确保 `lint`、`typecheck`、`test`、`build` 与 `zip` 全部通过，且本地未打包目录 `release/subjump-0.3.0-chrome` 已更新 | 依次执行 `npm.cmd run lint`、`npm.cmd run compile`、`npm.cmd run zip`，验证通过后再 commit、tag `v0.3.0`、push 并通过 `gh release create` 上传双端 zip |

---

## 3. 排查与研究过程

1. 检查 `git status` 与 `docs/decisions/`，确认当前工作区包含 `0009` 至 `0015` 对应改动尚未提交，`main` 分支领先/同步状态干净。
2. 查阅 `docs/guide/scripts-and-workflow.md` 与 `gh release view v0.2.1`，确认 GitHub Release 产物规范为上传 `release/subjump-<version>-chrome.zip` 与 `release/subjump-<version>-edge.zip`。
3. 使用 `Select-String` 扫描核心配置文件与文档中残留的 `0.2.1` 引用，定位到 `README.md` 与 `AGENTS.md` 中共 4 处无 `v` 前缀的版本引用。

---

## 4. 最终方案

1. 执行 `npm.cmd run bump -- 0.3.0` 同步升级 `package.json`、`extension/package.json`、`extension/wxt.config.ts` 及 `README.md` 徽章。
2. 补齐 `README.md` 与 `AGENTS.md` 中剩余的 `0.3.0` 版本说明。
3. 运行全量 `lint`、`compile`（`dict:sync` + `typecheck` + `test` + `wxt build`）与 `zip` 生成 `release/subjump-0.3.0-chrome.zip`、`release/subjump-0.3.0-edge.zip` 及未打包目录 `release/subjump-0.3.0-chrome`。
4. 提交全部 `0.3.0` 变更与决策记录，创建 `v0.3.0` 标签并推送 `main` 与标签至 `origin`，通过 `gh release create v0.3.0` 发布正式版本并附带 Chrome / Edge 安装包。

---

## 5. 验证结果

- `npm.cmd run lint`：通过（0 errors）。
- `npm.cmd run compile`：
  - `dict:sync`：成功同步 `dict_v0.4.1.json.gz`。
  - `typecheck`：`packages/core`、`packages/contract`、`extension` 全部通过。
  - `test`：11 个测试文件、92 个测试用例全部通过（含新增 `md5.test.ts`、`scroll-motion.test.ts`、`sabr-downloader.test.ts`）。
  - `build`：WXT 生产构建成功（总包体积 4.26 MB）。
- `npm.cmd run zip`：成功生成 `release/subjump-0.3.0-chrome.zip`、`release/subjump-0.3.0-edge.zip` 并解压至 `release/subjump-0.3.0-chrome`。
- Git 推送与 GitHub Release 发布将在本记录写入后执行并核验。

---

## 6. 经验与后续风险

- `scripts/bump.mjs` 当前仅替换 `v${current}`，后续可考虑补充对无 `v` 前缀版本引用（如 `README.md` 下载文件名与 `AGENTS.md` 路径）的同步提示或正则替换。
- 本地 Chrome 若此前加载的是 `release/subjump-0.2.1-chrome`，升级至 `0.3.0` 需在 `chrome://extensions` 重新选择 `release/subjump-0.3.0-chrome` 文件夹或刷新对应路径。
