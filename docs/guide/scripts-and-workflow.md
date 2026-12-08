# 构建脚本、发版流程与文档索引

返回总索引：[AGENTS.md](../../AGENTS.md)

---

## 1. 根目录脚本（`scripts/`）

| 文件 | 命令 | 职责 |
| :--- | :--- | :--- |
| `scripts/sync-subdict.mjs` | `npm.cmd run dict:sync` | 将兄弟目录 `../SubDict/dist/dict_v0.4.1.json.gz` 同步至 `extension/public/dict/`（`predev`/`prebuild`/`pretypecheck`/`prezip` 自动执行） |
| `scripts/zip.mjs` | `npm.cmd run zip` | 在 `wxt zip` 之后复制到 `release/subjump-<version>-chrome.zip` 与 `-edge.zip`，并**清空重解压**到 `release/subjump-<version>-chrome`（用户本地 Chrome 实际加载路径） |
| `scripts/bump.mjs` | `npm.cmd run bump -- <ver>` | 同步升级根 `package.json`、`extension/package.json`、`extension/wxt.config.ts` 版本号 |
| `scripts/generate-icons.mjs` | `npm.cmd run icons` | 纯 Node 生成 `16/32/48/96/128px` PNG 图标至 `extension/public/icon/` |
| `scripts/smoke.mjs` | `npm.cmd run smoke` | Playwright 端到端冒烟测试：校验 Options/Popup 渲染、后台 Google 翻译、B 站与 YouTube 真实页面挂载与字幕层样式 |

---

## 2. 常用研发与验证命令（Windows PowerShell）

```powershell
npm.cmd run lint       # ESLint 全仓检查
npm.cmd run test       # Vitest 单元测试（packages/core + packages/contract）
npm.cmd run compile    # dict:sync + typecheck + test + wxt build
npm.cmd run zip        # 打包并刷新 release/subjump-<version>-chrome 未打包目录
```

---

## 3. 根配置文件职责

| 文件 | 作用 |
| :--- | :--- |
| `package.json` | Monorepo npm workspaces 配置与统一脚本入口 |
| `tsconfig.base.json` | 共享 TypeScript 编译选项 |
| `vitest.config.ts` | Vitest 测试范围（`packages/**/test/**/*.test.ts`）与覆盖率配置 |
| `eslint.config.mjs` | Flat ESLint 配置与忽略规则 |
| `extension/wxt.config.ts` | WXT 清单配置（固定扩展公钥、权限、宿主权限、最低 Chrome 116） |
| `.github/workflows/ci.yml` | GitHub Actions CI（typecheck / lint / test / build） |

---

## 4. `docs/` 索引 {#docs-索引}

- **架构决策（ADR）**：`docs/adr/0001`–`0007`（技术栈、字幕策略、翻译架构、生态契约、音频采集、零服务端成本、自包含复习）
- **历史迭代决策记录**：`docs/decisions/`（按四位序号递增归档每次功能与修复的完整调研与验证记录）
- **产品与合规**：`docs/SubJump-项目方案.md`、`docs/privacy-policy.md`、`docs/issues.md`、`docs/store/README.md`
