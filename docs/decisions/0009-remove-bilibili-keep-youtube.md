# 0009 · 移除 B 站视频跳句支持，专注保留 YouTube

- **状态**：已解决
- **日期**：2026-12-09
- **相关文件**：
  - 核心与契约：[packages/core/src/types.ts](../../packages/core/src/types.ts)、[packages/core/src/index.ts](../../packages/core/src/index.ts)、[packages/core/src/errors.ts](../../packages/core/src/errors.ts)、[packages/core/src/md5.ts](../../packages/core/src/md5.ts)、[packages/core/src/languages.ts](../../packages/core/src/languages.ts)、[packages/core/test/md5.test.ts](../../packages/core/test/md5.test.ts)、[packages/core/test/parsers.test.ts](../../packages/core/test/parsers.test.ts)、[packages/contract/src/export.ts](../../packages/contract/src/export.ts)、[packages/contract/src/fixtures.ts](../../packages/contract/src/fixtures.ts)
  - 清单与入口：[extension/wxt.config.ts](../../extension/wxt.config.ts)、[extension/src/entrypoints/youtube.content.ts](../../extension/src/entrypoints/youtube.content.ts)（已删除 `bilibili.content.ts`、`bilibili-main.content.ts`、`providers/bilibili.ts`、`packages/core/src/parsers/bilibili.ts`、`packages/core/src/wbi.ts`、`packages/core/test/wbi.test.ts`）
  - 运行时与 UI：[extension/src/content/controller.ts](../../extension/src/content/controller.ts)、[extension/src/content/shortcuts.ts](../../extension/src/content/shortcuts.ts)、[extension/src/content/youtube-state.ts](../../extension/src/content/youtube-state.ts)、[extension/src/media/video-downloader.ts](../../extension/src/media/video-downloader.ts)、[extension/src/player/adapter.ts](../../extension/src/player/adapter.ts)、[extension/src/shared/format.ts](../../extension/src/shared/format.ts)、[extension/src/shared/protocol.ts](../../extension/src/shared/protocol.ts)、[extension/src/storage/settings.ts](../../extension/src/storage/settings.ts)、[extension/src/ui/layout.ts](../../extension/src/ui/layout.ts)、[extension/src/ui/mount.tsx](../../extension/src/ui/mount.tsx)、[extension/src/ui/theme.ts](../../extension/src/ui/theme.ts)、[extension/src/ui/App.tsx](../../extension/src/ui/App.tsx)、[extension/src/entrypoints/popup/App.tsx](../../extension/src/entrypoints/popup/App.tsx)、[extension/src/entrypoints/options/App.tsx](../../extension/src/entrypoints/options/App.tsx)、[extension/src/entrypoints/library/App.tsx](../../extension/src/entrypoints/library/App.tsx)、[extension/src/entrypoints/library/LibraryPlayer.tsx](../../extension/src/entrypoints/library/LibraryPlayer.tsx)
  - 脚本与文档：[scripts/smoke.mjs](../../scripts/smoke.mjs)、[README.md](../../README.md)、[AGENTS.md](../../AGENTS.md)、[docs/guide/core-and-contract.md](../guide/core-and-contract.md)、[docs/guide/extension-runtime.md](../guide/extension-runtime.md)、[docs/guide/ui-and-pages.md](../guide/ui-and-pages.md)、[docs/guide/scripts-and-workflow.md](../guide/scripts-and-workflow.md)、[docs/privacy-policy.md](../privacy-policy.md)、[docs/store/README.md](../store/README.md)
- **相关 ADR / 决策记录**：[0008-release-v0.2.1.md](./0008-release-v0.2.1.md)

---

## 1. 问题提出

用户明确要求删除所有关于 B 站视频跳转的功能，仅保留 YouTube 平台支持。需要同步清理核心解析包、扩展内容脚本与域名权限、视频离线下载分支、B 站专属快捷键预设、UI 布局防抖逻辑以及相关测试与文档，避免残留死代码与多余权限。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| 清理范围 | 仅删除 `bilibili*.content.ts` 入口，保留核心解析、WBI、权限与分支代码 | 会残留 4 个无关 `host_permissions`、大量死代码以及设置页中的「B 站安全」无效预设，增加审核风险与维护成本 | 全链路彻底移除 B 站入口、Provider、WBI/解析器、权限、UI 分支与文案，仅保留 YouTube |
| `md5.ts` 处置 | 随 `wbi.ts` 一并删除 `packages/core/src/md5.ts` | 排查发现 `packages/core/src/translate/cache.ts` 依赖 `md5()` 生成本地翻译缓存键名，直接删除会破坏翻译缓存 | 保留 `md5.ts` 并更新注释，拆分保留独立单测 `packages/core/test/md5.test.ts` |
| 历史设置与离线记录兼容 | 更改存储键名或硬报错 | 老用户本地 `chrome.storage.local` 可能存有 `shortcutPreset` 字段，IndexedDB 也可能存有早期下载的离线视频记录 | `normalizeSettings` 自动剥离旧字段 `shortcutPreset`；`siteLabel` 对非 `youtube` 兜底展示「本地文件」；`OfflineVideoRecord` 保留可选 `cid` 字段不破坏既有数据读取 |

---

## 3. 排查与研究过程

1. 全仓检索 `bilibili`、`wbi`、`bvid`、`bpx`、`right-container`、`bilivideo`、`hdslb`、`cid`、`shortcutPreset` 及相关错误码，梳理出跨 `packages/core`、`packages/contract`、`extension/src`、`extension/wxt.config.ts`、`scripts/smoke.mjs` 与 `docs/` 的全部引用点。
2. 确认关键依赖关系：
   - `packages/core/src/translate/cache.ts` 导入了 `../md5`，因此必须保留 `md5.ts` 与其单元测试。
   - `Settings.shortcutPreset`（`bilibili-safe` vs `lr`）在 `resolveShortcuts()` 中仅在 `site === 'bilibili'` 时将 `next` 改写为 `Alt+ArrowRight`，对 YouTube 完全无差异，可随 B 站逻辑一并精简。
   - 离线库 `OfflineVideoRecord` 中历史记录可能包含旧的 `site` 值与 `cid` 字段，`siteLabel` 与 IndexedDB 结构需保持向前兼容。
3. 初次 `typecheck` 暴露 `SubjumpUiLayout` 构造函数残留未使用字段 `_site`（`TS6138`），随即同步精简 `SubjumpUiLayout` 与 `mountSubjumpUi` 签名。

---

## 4. 最终方案

1. **核心包与契约包（`packages/core`、`packages/contract`）**：
   - 删除 `packages/core/src/parsers/bilibili.ts`、`packages/core/src/wbi.ts`、`packages/core/test/wbi.test.ts`，新增 `packages/core/test/md5.test.ts` 覆盖翻译缓存所用的纯 TS MD5 实现。
   - `Site` 收敛为 `'youtube'`，`VideoContext` 移除 `cid`，`SubJumpErrorCode` 移除 B 站专用错误码（`LOGIN_REQUIRED`、`SIGN_FAILED`、`OWNERSHIP_MISMATCH`）。
   - `packages/contract/src/export.ts` 将 `PlatformSchema` 收敛为 `z.enum(['youtube'])`，`fixtures.ts` 改为 YouTube 示例数据。
2. **扩展清单与入口（`extension/wxt.config.ts`、`extension/src/entrypoints/`）**：
   - 删除 `bilibili.content.ts`、`bilibili-main.content.ts`、`providers/bilibili.ts`。
   - 从 `manifest.host_permissions` 移除 `*://*.bilibili.com/*`、`*://*.bilivideo.com/*`、`*://*.bilivideo.cn/*`、`*://*.hdslb.com/*`，更新扩展描述文案。
3. **运行时、下载器、设置与 UI**：
   - 清理 `controller.ts`、`shortcuts.ts`、`youtube-state.ts`、`player/adapter.ts`、`shared/protocol.ts`、`media/video-downloader.ts` 中全部 B 站路径、WBI/playurl 流解析、广告跳过与弹幕键提示逻辑。
   - `storage/settings.ts` 移除 `shortcutPreset` 与 `BILIBILI_SAFE_NEXT`，并在 `normalizeSettings` 中安全丢弃旧存储字段。
   - 清理 `ui/layout.ts`（移除 B 站选择器与 Vue 首屏插入防抖）、`ui/mount.tsx`、`ui/theme.ts`、`ui/App.tsx`、Popup、Options（移除快捷键预设分段器与 B 站文案）与 Library 中的 B 站分支与文案。
4. **冒烟测试与文档**：
   - 更新 `scripts/smoke.mjs` 移除 B 站页面冒烟流程，保留 Options / Popup / 后台翻译 / YouTube 真实页面校验。
   - 同步更新 `README.md`、`AGENTS.md`、`docs/guide/*`、`docs/privacy-policy.md` 与 `docs/store/README.md`。

---

## 5. 验证结果

- `npm.cmd run lint`：通过（0 errors / 0 warnings）。
- `npm.cmd run compile`：
  - `typecheck`：`packages/core`、`packages/contract`、`extension`（含 `wxt prepare`）全部通过。
  - `test`：Vitest 9 个测试文件、75 项单测全部通过。
  - `build`：WXT 生产构建产物中仅包含 `content-scripts/youtube.js` 与 `content-scripts/youtube-main.js`，无任何 `bilibili*` 产物。
- `npm.cmd run zip`：成功生成 `release/subjump-0.2.1-chrome.zip`、`release/subjump-0.2.1-edge.zip`，并清空重解压刷新 `release/subjump-0.2.1-chrome`（已核验其中 `manifest.json` 仅保留 YouTube 与 Google 翻译域名权限及 YouTube 内容脚本）。

---

## 6. 经验与后续风险

- **删除工具模块前需先核查间接依赖**：本次及时发现 `md5.ts` 同时服务于翻译缓存键生成，避免误删。
- **既有用户本地数据兼容**：已通过 `normalizeSettings` 自动清洗旧 `shortcutPreset`、`siteLabel` 兜底展示保障平滑升级；若用户此前离线库中已下载过 B 站视频，仍可正常播放或手动删除，但不再支持新增下载或跳回 B 站页面使用插件。
- **历史归档文档未改写**：`docs/adr/`、`docs/research/`、`docs/decisions/0001-0008` 与 `docs/SubJump-项目方案.md` 属于历史设计/调研档案，保留原貌以便追溯。
