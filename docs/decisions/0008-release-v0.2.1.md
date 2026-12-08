# 决策记录-0008：SubJump v0.2.1 发布

- **状态**：已解决
- **日期**：2026-12-08
- **相关文件**：`package.json`、`extension/package.json`、`extension/wxt.config.ts`、`README.md`、`AGENTS.md`、`release/subjump-0.2.1-chrome.zip`、`release/subjump-0.2.1-edge.zip`
- **相关记录**：[0006](0006-release-v0.2.0.md)、[0007](0007-ui-layout-perf-and-modular-agents-docs.md)

## 问题提出

完成 [0007](0007-ui-layout-perf-and-modular-agents-docs.md) 中的全界面菜单排版优化、性能优化与模块化文档改造后，工作区共有 9 个已修改文件与 11 个新增代码/文档文件停留在本地未提交状态，版本号仍为 `0.2.0`。用户要求：「改名为0.2.1，提交git，push，发布release，解释说明更新内容」。

## 初始假设与备选方案

- **沿用 `0.2.0` 原版本号覆盖 Release**：否决。`v0.2.0` 已在远端发布，覆盖会破坏历史版本追溯与用户回退。
- **直接跳升至 `0.3.0`**：否决。本次变更为基于 `0.2.0` 功能的界面排版重构、性能提速、去重与文档模块化，无破坏性数据/契约变更，且用户明确指定升级为 `0.2.1`。
- **升级至 `0.2.1` 并走完整脚本+校验+Tag+Release 流程**：采用。同步三处包/配置版本号与文档路径，重新验证 `lint` / `compile` / `zip`，保留旧 Release 供回退。

## 排查与研究过程

1. 检查工作区状态（`git status`）与最近提交（`d1e99af`），确认待发布变更来自 [0007](0007-ui-layout-perf-and-modular-agents-docs.md) 的 9 个修改文件与新增文件（含 `docs/guide/` 4 篇、`LibraryPlayer.tsx`、`Overlay.tsx`、`SettingsPopover.tsx`、`controls.tsx`、`format.ts` 等）。
2. 检查 `scripts/bump.mjs` 与 `git grep "0\.2\.0"`：确认 `bump.mjs` 会同步 `package.json`、`extension/package.json`、`extension/wxt.config.ts` 以及 `README.md` 中带 `v` 前缀的 `v0.2.0`，但不会替换 `README.md` 中 4 处纯数字 `0.2.0` 及 `AGENTS.md` 中的加载目录路径。
3. 执行 `node scripts/bump.mjs 0.2.1` 后，手工更新 `README.md` 与 `AGENTS.md` 中的 `0.2.0` 引用至 `0.2.1`。
4. 依次运行 `npm.cmd run lint`、`npm.cmd run compile`、`npm.cmd run zip` 验证代码规范、类型检查、单元测试、生产构建及打包解压目录 `release/subjump-0.2.1-chrome`。
5. 提交代码、打附注标签 `v0.2.1` 并推送到 `origin/main`，最后通过 `gh release create v0.2.1` 发布 Release 并上传两个 zip 包。

## 最终方案

1. 执行 `node scripts/bump.mjs 0.2.1` 将版本由 `0.2.0` 升至 `0.2.1`。
2. 更新 `README.md`（当前版本说明、Releases 下载文件名、本地加载路径）与 `AGENTS.md`（本地未打包加载目录 `E:\SubJump\release\subjump-0.2.1-chrome`）。
3. 运行 `npm.cmd run lint`、`npm.cmd run compile`、`npm.cmd run zip`，生成 `release/subjump-0.2.1-chrome.zip`、`release/subjump-0.2.1-edge.zip` 及未打包目录 `release/subjump-0.2.1-chrome`。
4. 提交 24 个变更文件至 `main`（提交 `b0ecad2`，`feat: release v0.2.1`），创建并推送附注标签 `v0.2.1`。
5. 通过 `gh release create v0.2.1` 发布 GitHub Release（标题「SubJump v0.2.1 — 全界面排版优化、性能优化与工程模块化」），上传 Chrome/Edge 安装包，发布地址：<https://github.com/Li-Wen-Zheng/SubJump/releases/tag/v0.2.1>。
6. 新增本篇决策记录并提交推送至 `origin/main`。

## 验证结果

- `npm.cmd run lint`：通过，0 errors / 0 warnings。
- `npm.cmd run compile`：`typecheck`（`packages/core`、`packages/contract`、`@subjump/extension`）通过；Vitest 9 个测试文件 **85/85** 用例全部通过；`wxt build` 构建成功，产物总大小 4.49 MB（含 `dict_v0.4.1.json.gz` 3.08 MB）。
- `npm.cmd run zip`：生成 `release/subjump-0.2.1-chrome.zip` 与 `release/subjump-0.2.1-edge.zip`（大小均为 3,472,756 字节，SHA-256 均为 `3032582F324B6987141002D4923C809298ABB502AF4EAF40A2BFCDC2AA1EC919`），并解压更新 `release/subjump-0.2.1-chrome/manifest.json`（`"version":"0.2.1"`）。
- `git push origin main` 与 `git push origin v0.2.1`：均推送成功（`d1e99af..b0ecad2`）。
- `gh release view v0.2.1`：Release 已正式发布（`draft: false`、`prerelease: false`），资产 `subjump-0.2.1-chrome.zip` 与 `subjump-0.2.1-edge.zip` 均已上传。

## 经验与后续风险

- `scripts/bump.mjs` 仍仅替换 `README.md` 中带 `v` 前缀的版本号，每次发版仍需检查纯数字版本号与 `AGENTS.md` 中的加载目录路径。
- 本地 Chrome 加载目录已由 `release/subjump-0.2.0-chrome` 变更为 `E:\SubJump\release\subjump-0.2.1-chrome`，用户更新后需在 `chrome://extensions` 重新加载新目录（或移除旧目录后加载新目录），由于固定公钥未变，扩展 ID 与本地离线数据继续保持兼容。
- 推送时远端仍提示默认分支存在 5 个 Dependabot 漏洞（2 个 critical、3 个 moderate），与本次发布无关，后续可单独安排依赖安全升级。
