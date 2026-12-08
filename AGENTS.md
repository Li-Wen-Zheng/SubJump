# SubJump 工作区开发与架构导航（AGENTS.md）

> **按需阅读原则（控 Token 成本）**：本文件每次对话都会自动注入，仅保留强制规范与目录索引。**涉及具体模块开发或排错时，只读取对应子文档**，不要盲目全仓扫描。

---

## 1. 本地 Chrome 扩展加载路径与打包规范（强制）

- 用户本地 Chrome 实际加载的未打包扩展目录为：
  `E:\SubJump\release\subjump-<version>-chrome`（当前版本 `0.2.1`，即 `E:\SubJump\release\subjump-0.2.1-chrome`）。
- **每次修改扩展源码或公共包（`packages/*`、`extension/*`）并需要用户测试/验收时，必须执行以下完整流程：**
  1. 运行 `npm.cmd run compile`（执行 `typecheck`、`test`、`build`）；
  2. 运行 `npm.cmd run zip`：生成 `release/subjump-<version>-chrome.zip` 与 `release/subjump-<version>-edge.zip`，并由 `scripts/zip.mjs` 自动清空并重新解压到 `release/subjump-<version>-chrome`；
  3. 在回复中提醒用户在 `chrome://extensions` 刷新该扩展即可生效。
- **禁止**只停留在 `extension/.output/chrome-mv3` 而不更新 `release/subjump-<version>-chrome`。

## 2. 命令运行环境

- Windows PowerShell 下 `npm.ps1` 受执行策略限制，运行 npm 脚本统一使用 `npm.cmd`（如 `npm.cmd run test`、`npm.cmd run lint`、`npm.cmd run compile`、`npm.cmd run zip`）。

## 3. 决策记录（强制）

- **每完成一次任务/修复/功能变更（包括代码、配置、脚本、文档），都必须在 `docs/decisions/` 下新增一篇决策记录 MD。**
- 命名规则：`docs/decisions/<四位序号>-<kebab-case 英文短名>.md`，序号递增，禁止复用或重排。
- 必须包含 7 个章节：标题与元信息、问题提出、初始假设与备选方案、排查与研究过程、最终方案、验证结果、经验与后续风险。
- 同一问题的后续修复优先在原记录末尾追加「后续修复」；演变为独立问题时新建记录并互相引用。
- 回复用户时必须给出本次决策记录路径。

---

## 4. 项目模块地图（按需点击对应子文档）

| 目录 / 模块 | 一句话职责 | 详细文件索引（按需读取） |
| :--- | :--- | :--- |
| `packages/core/` | 纯 TS 核心引擎：字幕解析、智能断句、CueIndex、句末暂停、翻译队列/缓存、WBI 签名、词典导出 | [核心与契约指南](docs/guide/core-and-contract.md) |
| `packages/contract/` | 生态数据契约：学习包导出 schema（Zod）、跨扩展桥协议与测试样例 | [核心与契约指南](docs/guide/core-and-contract.md) |
| `extension/src/`（运行时） | WXT MV3 扩展后台、MAIN/ISOLATED 内容脚本、站点 Provider、视频下载、翻译与离线词典服务 | [扩展运行时架构](docs/guide/extension-runtime.md) |
| `extension/src/ui/` 与三大页面 | Shadow DOM 播放器字幕层 & 右侧字幕栏、Popup 弹窗、Options 设置页、Library 离线视频库 | [UI 与页面排版指南](docs/guide/ui-and-pages.md) |
| `scripts/` 与根配置 | 词典同步、图标生成、版本升级、打包解压脚本、Playwright 冒烟测试、CI 配置 | [构建脚本与发版流程](docs/guide/scripts-and-workflow.md) |
| `docs/adr/` 与 `docs/decisions/` | 架构决策记录（ADR 0001-0007）与迭代问题决策归档 | [构建脚本与发版流程](docs/guide/scripts-and-workflow.md#docs-索引) |
