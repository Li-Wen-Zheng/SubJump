# 0010 · Google 翻译接口 302/429 限流排查与批量节流、熔断体验修复

- **状态**：已解决（代码侧完成批量节流、302/429 精准识别与熔断恢复修复；当前网络出口 IP 触发的外部限流需切换代理节点或改用 Chrome 内置翻译/其他引擎）
- **日期**：2026-12-09
- **相关文件**：
  - 核心队列：[packages/core/src/translate/queue.ts](../../packages/core/src/translate/queue.ts)、[packages/core/test/translate.test.ts](../../packages/core/test/translate.test.ts)
  - 翻译引擎：[extension/src/translate/engines.ts](../../extension/src/translate/engines.ts)
  - 页面控制器：[extension/src/content/controller.ts](../../extension/src/content/controller.ts)
- **相关 ADR / 决策记录**：[ADR-0003](../adr/0003-translation-architecture.md)、[0004-pretranslate-subtitles-on-video-download.md](./0004-pretranslate-subtitles-on-video-download.md)

---

## 1. 问题提出

用户在 YouTube 视频页反馈 Google 翻译接口失败：右侧字幕栏顶部提示「翻译服务连续失败，已暂停 30 秒。点击失败的译文可重试」，多条字幕显示「翻译失败，点击重试」，同时后续字幕停留在「翻译中…」状态无法恢复。

---

## 2. 初始假设与备选方案

| 维度 | 备选方案（已否决） | 否决原因 | 最终采用方案 |
| :--- | :--- | :--- | :--- |
| Google 302/429 处置 | 尝试伪装移动端客户端参数或绕过 `/sorry/` 人机验证 | 属于规避风控/反爬挑战，既不稳定也不合规，且共享代理 IP 仍会随时被限 | 保持正规 `client=gtx` 端点，显式设置 `redirect: 'manual'` 精准识别 302/429 限流并清晰引导用户切换代理节点或使用 Chrome 内置翻译/其他引擎 |
| 请求频率治理 | 维持逐句单发（`concurrency: 3`），仅拉长重试间隔 | 打开视频即对当前句 ±20（最多 41 句）并发连发 41 次请求，且下载预翻译对全视频 120+ 句并发单发，极易主动触发 Google 限流 | 全链路支持批量合并翻译（每批最多 8 句 / 1000 字符）+ 串行节流（Google 间隔 400ms），请求次数下降约 8 倍 |
| 限流重试与熔断 | 继续对 429/鉴权/权限错误执行 2 次重试并累计 5 次再熔断 | 429 期间短时间重放 15 次请求会加剧 IP 封禁；且熔断提示覆盖原始错误原因、冷却期间新句子仍被标为「翻译中…」 | 透传 `EngineError.code`，对 `rate-limit` / `config` / `permission` 禁用重试并立即熔断；保留准确错误原因；冷却期禁止入队；点击失败译文立即 `resetBreaker()` 并批量重试窗口内失败句 |

---

## 3. 排查与研究过程

1. **实时网络探测**：通过本机 Windows 系统代理（`127.0.0.1:7897`）实测 Google 免费翻译接口：
   - `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=...` 返回 **HTTP 302** 重定向至 `https://www.google.com/sorry/...`，跟随重定向后返回 **HTTP 429 Too Many Requests**。
   - `translate.google.com/translate_a/single?client=gtx`、`translate.googleapis.com/translate_a/t`、`clients5.google.com/translate_a/t` 同样返回 302 → 429，证实当前代理出口 IP 已被 Google 免费翻译接口限流/触发风控。
2. **源码链路审计**：检查 `extension/src/translate/engines.ts`、`packages/core/src/translate/queue.ts`、`extension/src/content/controller.ts` 与 `extension/wxt.config.ts`，发现 4 处会主动诱发 429 并导致界面异常的缺陷：
   - **无批量合并且高并发突发**：`prioritizeTranslations` 每次将当前句 ±20（最多 41 条）逐条入队，`TranslationQueue` 以 `concurrency: 3`、0 间隔单句发送（`texts: [text]`），`translateGoogle` 内部也按 `for (const text of texts)` 逐条请求；`pretranslateCuesForDownload` 同样以 3 并发单句狂刷全片字幕。
   - **302 重定向误判**：`manifest.host_permissions` 仅授权 `https://translate.googleapis.com/*`，`fetch` 默认 `redirect: 'follow'` 跟随跳转到 `www.google.com/sorry/...` 后，在 Service Worker 中易报成模糊的网络错误或非 JSON 解析异常，而非明确的 `rate-limit`。
   - **限流重试风暴与错误原因丢失**：`controller.ts` 丢弃了后台返回的 `response.code`，`TranslationQueue` 对 429 仍执行 2 次重试（500ms / 2000ms）且需连续失败 5 次才熔断；熔断回调 `onBreaker` 直接覆写 `translationNotice`，掩盖了真实的 429 限流原因。
   - **冷却期假加载与手动重试失效**：熔断生效期间，`runTick` 推进字幕仍触发 `prioritizeTranslations` 把新字幕标成 `translating = 'loading'` 导致界面卡在「翻译中…」；点击失败译文触发 `retryTranslation` 时未重置熔断冷却，重试无法立即发出；恢复成功后未清除陈旧的错误提示条。

---

## 4. 最终方案

1. **核心调度队列升级（`packages/core/src/translate/queue.ts`）**：
   - 新增 `translateBatch`、`batchSize`、`maxBatchChars`、`minIntervalMs`（支持动态函数）、`isRetryable`、`shouldTripBreakerImmediately`、`onBreaker(until, lastError)` 与 `resetBreaker()`，保持原 `translate` 单句调用方式向后兼容。
   - 按优先级与字符上限打包批次，支持批次间最小节流间隔；`clear()` / `dispose()` 同步清理节流定时器。
2. **Google 翻译引擎批量化与精准 302/429 识别（`extension/src/translate/engines.ts`）**：
   - `fetchGoogleSingle` 使用 `redirect: 'manual'`，显式检测 `opaqueredirect`、`3xx`、`429`、`/sorry/` URL 及非 JSON HTML 风控页，统一归类为 `EngineError(..., 'rate-limit')`；源语言为空时兜底为 `auto`。
   - `translateGoogle` 将多句文本按每批最多 8 句 / 1000 字符合并为 `\n` 分隔单次请求，并在多批间增加 350ms 间隔；校验译文行数与输入完全一致，仅在极少数 Google 合并/拆分换行导致行数不一致时安全回退为带节流的逐句翻译，避免译文错位。
3. **页面控制器调度与交互修复（`extension/src/content/controller.ts`）**：
   - 引入 `TranslationRequestError` 保留后台返回的 `code`；队列改用 `translateBatch`（`concurrency: 1`、`batchSize: 8`、`maxBatchChars: 1000`、Google 间隔 `400ms`）。
   - 对 `rate-limit` / `config` / `permission` 禁用重试并立即熔断，在 `translationNotice` 中展示精准原因与可操作建议（切换代理节点、点击重试、或改用 Chrome 内置翻译/其他引擎）。
   - `translateBatch` 内对同批重复短句去重并二次查缓存；`pretranslateCuesForDownload` 同步改为按批顺序预翻译。
   - `prioritizeTranslations` 在 `queue.breakerActive` 时仅命中本地缓存，不再将未缓存句标为 `loading`；`retryTranslation` 立即 `resetBreaker()` 并重置当前窗口内的失败状态发起重试；`applyTranslation` 在译文成功后自动清理陈旧失败提示条。

---

## 5. 验证结果

- `npm.cmd run compile`：
  - `typecheck`：`packages/core`、`packages/contract`、`extension`（含 `wxt prepare`）全部通过。
  - `test`：Vitest 9 个测试文件、77 项单元测试全部通过（含新增的批量优先级合并、不可重试错误立即熔断与 `resetBreaker` 恢复单测）。
  - `build`：WXT 生产构建通过。
- `npm.cmd run lint`：通过（0 errors / 0 warnings）。
- `npm.cmd run zip`：已生成 `release/subjump-0.2.1-chrome.zip` 与 `release/subjump-0.2.1-edge.zip`，并清空重解压更新本地加载目录 `E:\SubJump\release\subjump-0.2.1-chrome`。

---

## 6. 经验与后续风险

- **免费非官方端点天然受出口 IP 声誉影响**：Google `translate.googleapis.com/translate_a/single?client=gtx` 属于非官方免费端点，代码侧的批量合并与节流可显著降低主动触发限流的概率（请求数减少约 8 倍），但无法解除共享代理节点本身已被 Google 标记为 302/429 的 IP 级风控。遇到该情况时，用户切换干净的代理节点、或在设置页切换到 **Chrome 内置翻译（完全本地、无网络限流）** / DeepL / Azure / OpenAI 兼容接口即可立即恢复。
- **批量换行回退边界**：极少数包含多段标点的长句在合并翻译时可能出现译文行数与原文不一致，当前已通过严格行数校验 + 安全回退逐句翻译兜底，不会导致字幕译文错行。
