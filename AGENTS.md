# SubJump 工作区开发与打包规范

本文件为项目常驻规则，所有在该工作区打开的对话窗口都必须遵守。

## 1. 本地 Chrome 扩展加载路径与打包规范（强制）

- 用户本地 Chrome 实际加载的未打包扩展目录为：
  `E:\SubJump\release\subjump-<version>-chrome`（当前版本 `0.1.0`，即 `E:\SubJump\release\subjump-0.1.0-chrome`）。
- **每次修改扩展源码或公共包（`packages/*`、`extension/*`）并需要用户测试/验收时，必须执行以下完整流程：**
  1. 运行 `npm.cmd run compile`（执行 `typecheck`、`test`、`build`）；
  2. 运行 `npm.cmd run zip`：打包生成 `release/subjump-<version>-chrome.zip` 与 `release/subjump-<version>-edge.zip`，并由 `scripts/zip.mjs` 自动清空并重新解压到 `release/subjump-<version>-chrome`；
  3. 在回复中提醒用户在 `chrome://extensions` 刷新该扩展即可生效。
- **禁止**只停留在 `extension/.output/chrome-mv3` 而不更新 `release/subjump-<version>-chrome`，以免 Chrome 加载到旧版本代码。

## 2. 命令运行环境

- Windows PowerShell 下 `npm.ps1` 受执行策略限制不可用，运行 npm 脚本统一使用 `npm.cmd`（如 `npm.cmd run test`、`npm.cmd run compile`、`npm.cmd run zip`、`npm.cmd run lint`）。
