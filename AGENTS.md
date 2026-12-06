# SubJump 工作区开发与打包规范

本文件为项目常驻规则，所有在该工作区打开的对话窗口都必须遵守。

## 1. 本地 Chrome 扩展加载路径与打包规范（强制）

- 用户本地 Chrome 实际加载的未打包扩展目录为：
  `E:\SubJump\release\subjump-<version>-chrome`（当前版本 `0.2.0`，即 `E:\SubJump\release\subjump-0.2.0-chrome`）。
- **每次修改扩展源码或公共包（`packages/*`、`extension/*`）并需要用户测试/验收时，必须执行以下完整流程：**
  1. 运行 `npm.cmd run compile`（执行 `typecheck`、`test`、`build`）；
  2. 运行 `npm.cmd run zip`：打包生成 `release/subjump-<version>-chrome.zip` 与 `release/subjump-<version>-edge.zip`，并由 `scripts/zip.mjs` 自动清空并重新解压到 `release/subjump-<version>-chrome`；
  3. 在回复中提醒用户在 `chrome://extensions` 刷新该扩展即可生效。
- **禁止**只停留在 `extension/.output/chrome-mv3` 而不更新 `release/subjump-<version>-chrome`，以免 Chrome 加载到旧版本代码。

## 2. 命令运行环境

- Windows PowerShell 下 `npm.ps1` 受执行策略限制不可用，运行 npm 脚本统一使用 `npm.cmd`（如 `npm.cmd run test`、`npm.cmd run compile`、`npm.cmd run zip`、`npm.cmd run lint`）。

## 3. 决策记录（强制）

- **每完成一次任务/修复/功能变更（包括代码、配置、脚本、文档），都必须在 `docs/decisions/` 下新增一篇决策记录 MD。**
- 命名规则：`docs/decisions/<四位序号>-<kebab-case 英文短名>.md`，序号从 `0001` 递增，禁止复用或重排。
- 记录必须完整还原「问题从提出到最终实现」的全过程，至少包含以下章节：
  1. **标题、状态（已解决/部分解决/未解决）、日期、相关文件/ADR**
  2. **问题提出**：用户原始诉求、现象、关键报错或截图信息
  3. **初始假设与备选方案**：列出考虑过但被否决的方案及否决原因
  4. **排查与研究过程**：按时间顺序记录每次尝试、证据、结论（包括失败路径）
  5. **最终方案**：架构、关键代码位置（文件/函数）、关键参数
  6. **验证结果**：实测数据、命令输出摘要、验收结论
  7. **经验与后续风险**：可复用的经验、仍存在的限制或待办
- 若后续对同一问题继续修复，优先在原记录末尾追加「后续修复」章节；若已演变为独立问题，则新建记录并在两篇中互相引用。
- 回复用户时必须给出本次决策记录的路径。
