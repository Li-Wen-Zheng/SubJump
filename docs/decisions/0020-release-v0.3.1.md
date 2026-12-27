# 0020 · 发布 v0.3.1 版本并更新 GitHub Releases

- **状态**：已解决
- **日期**：2026-12-27
- **相关文件**：
  - [package.json](../../package.json)
  - [extension/package.json](../../extension/package.json)
  - [extension/wxt.config.ts](../../extension/wxt.config.ts)
  - [README.md](../../README.md)
  - [AGENTS.md](../../AGENTS.md)
- **相关 ADR / 决策记录**：[0016-release-v0.3.0.md](./0016-release-v0.3.0.md)、[0017-hide-sidebar-host-on-idle-pages.md](./0017-hide-sidebar-host-on-idle-pages.md)、[0018-remove-player-top-right-floating-controls.md](./0018-remove-player-top-right-floating-controls.md)、[0019-theater-mode-side-by-side-sidebar.md](./0019-theater-mode-side-by-side-sidebar.md)

---

## 1. 问题提出

自 `v0.3.0` 发布以来，工作区完成了三项 YouTube 页面布局与交互体验修复/优化（修复非视频页侧栏宿主隐形遮挡右侧点击区域、移除播放器右上角微控条与全屏「展开字幕栏」浮标、影院模式字幕侧栏并排停靠右侧）。用户要求提交代码至 Git、推送至远程仓库并更新 GitHub Releases。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 版本号策略 | 覆盖更新已发布的 `v0.3.0` Release | `v0.3.0` 已于 2026-12-09 正式打 tag 发布，直接覆写历史 tag/Release 会破坏版本可追溯性 | 按语义化版本递增 patch 号至 `0.3.1`，新建 `v0.3.1` tag 与 GitHub Release |
| 文档版本同步 | 仅运行 `npm.cmd run bump -- 0.3.1` | `scripts/bump.mjs` 仅替换带 `v` 前缀的版本号，会遗漏 `README.md` 与 `AGENTS.md` 中的无 `v` 前缀版本引用 | 运行 `bump` 后手动同步 `README.md`（4 处）与 `AGENTS.md`（1 处）中的 `0.3.1` 引用 |

---

## 3. 排查与研究过程

1. 检查 `git status` 与 `docs/decisions/`，确认工作区包含 `0017`–`0019` 对应改动与文档尚未提交，当前版本为 `0.3.0`。
2. 参照 [0016-release-v0.3.0.md](./0016-release-v0.3.0.md) 的发版流程，使用 `Select-String` 定位 `README.md` 与 `AGENTS.md` 中 5 处残留的 `0.3.0` 引用并同步更新为 `0.3.1`。

---

## 4. 最终方案

1. 执行 `npm.cmd run bump -- 0.3.1` 同步升级 `package.json`、`extension/package.json`、`extension/wxt.config.ts` 及 `README.md` 徽章，并补齐 `README.md` 与 `AGENTS.md` 剩余版本引用。
2. 运行 `npm.cmd run lint`、`npm.cmd run compile` 与 `npm.cmd run zip` 完成全量检查、构建与双端打包。
3. 提交全部 `0.3.1` 变更与决策记录，创建 `v0.3.1` 标签并推送至 `origin`，通过 `gh release create v0.3.1` 发布正式版本并附带 Chrome / Edge 安装包。

---

## 5. 验证结果

- `npm.cmd run lint`：通过（0 errors）。
- `npm.cmd run compile`：
  - `dict:sync`：成功同步 `dict_v0.4.1.json.gz`。
  - `typecheck`：`packages/core`、`packages/contract`、`extension` 全部通过。
  - `test`：11 个测试文件、92 个测试用例全部通过。
  - `build`：WXT 生产构建成功（总包体积 4.25 MB）。
- `npm.cmd run zip`：成功生成 `release/subjump-0.3.1-chrome.zip`（3.40 MB）、`release/subjump-0.3.1-edge.zip` 并解压至 `release/subjump-0.3.1-chrome`。
- Git 推送与 GitHub Release `v0.3.1` 发布将在本记录写入后执行并核验。

---

## 6. 经验与后续风险

- 本地 Chrome 若此前加载的是 `release/subjump-0.3.0-chrome`，升级至 `0.3.1` 需在 `chrome://extensions` 重新选择 `release/subjump-0.3.1-chrome` 文件夹或刷新对应路径。
