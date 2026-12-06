# 下载视频前补全全部字幕译文

- 状态：已解决
- 日期：2026-12-06
- 相关文件：
  - `extension/src/content/controller.ts`
  - `extension/src/media/video-downloader.ts`（未修改，仅被调用）
  - `extension/src/entrypoints/background.ts`（复用现有翻译代理）
- 相关 ADR：`docs/adr/0003-translation-architecture.md`

## 问题提出

用户反馈：

> 下载视频时候，下载的字幕是全部翻译的，如果有没翻译的就全句翻译了，然后下载。

现象与根因：

- 页面内翻译采用「惰性窗口」策略：`prioritizeTranslations` 只翻译当前句前后约 20 句（`controller.ts` 中 `center ± 20`），其余字幕不会主动翻译。
- `downloadVideo` 直接把 `this.index.cues` 原样交给离线库，于是只有用户播放/滚动过的字幕带译文，离线库中大量句子没有译文。
- 离线后无法再调用翻译服务，缺失的译文会永久为空，影响离线双语学习。

## 初始假设与备选方案

1. **离线库播放时按需翻译**：离线场景通常无网络，且会把网络请求混入播放流程，否决。
2. **下载时直接使用页面当前已有译文**：即现状，无法满足「全部翻译」的要求，否决。
3. **在 video-downloader 内翻译**：下载模块只负责媒体流，不持有翻译设置、缓存与引擎状态，职责不匹配，否决。
4. **在 `downloadVideo` 开始前由 controller 统一补全译文**（最终采用）。
5. **无条件翻译（忽略翻译开关）**：与 README / 隐私政策中「未开启翻译不发任何请求」的承诺冲突，否决。
6. **失败即中止下载**：翻译服务临时失败会让长时间的视频下载完全不可用，体验过差；改为保留原文并提示失败句数。

## 排查与研究过程

1. 阅读 `controller.ts` 翻译相关代码：
   - `prioritizeTranslations` 仅处理当前句 ±20 的窗口；
   - `TranslationQueue` 并发 3、重试 2 次、连续失败熔断；
   - `translateText` 统一处理 Chrome 内置翻译、Google 与其他远程引擎及缓存；
   - `applyTranslation` 负责写回 `cue.translation` 与翻译缓存。
2. 阅读 `downloadVideo` 与 `video-downloader.ts`，确认下载只做媒体流写入，字幕随 `OfflinePortStartMeta.cues` 原样落库。
3. 阅读 `offline-videos.ts` / 离线库页面，确认离线库直接读取记录中的 `cues[].translation` 展示译文。
4. 确认后台 `subjump:translate` 支持单条消息批量文本（上限 100 条），但 Google 引擎内部仍逐条请求；为控制实现复杂度并复用现有单句缓存/降级逻辑，采用 3 路并发逐句翻译。
5. 权衡「翻译开关关闭时是否补全」：最终遵守既有隐私承诺，仅在 `translationEnabled` 为真且当前字幕语言与目标语言不同时补全。

## 最终方案

在 `SubjumpController` 中新增 `pretranslateCuesForDownload`：

- 输入下载用的 cues、`AbortSignal` 与进度回调；
- 先跳过已有译文与空文本；命中翻译缓存的直接写回；
- 剩余句子以 3 路并发逐句调用现有 `translateText`（自动复用引擎回退、Chrome 内置降级、缓存写入）；
- 每句最多尝试 2 次（间隔 600ms）；连续 3 句失败触发熔断，停止继续请求，避免服务异常时刷 200+ 次请求；
- 已成功翻译的句子写回 `cue.translation` 并清理 `translating` 状态；
- 任意时刻响应取消信号，抛出 `AbortError` 交由 `downloadVideo` 的统一取消逻辑处理；
- 返回失败句数与最后一次错误信息。

`downloadVideo` 的调整：

1. 在解析视频流之前，若翻译开启且字幕语言 ≠ 目标语言：
   - 调用 `this.queue?.clear()` 与 `clearLoadingTranslations()`，取消进行中的惰性翻译，避免与补全任务重复请求；
   - 调用 `pretranslateCuesForDownload`，把下载按钮状态更新为「补全译文 x/y…」；
2. 传给 `downloadVideoToOffline` 前复制 cues 并删除临时字段 `translating`，避免把 UI 状态写入 IndexedDB；
3. 下载完成 Toast 在存在补全失败时追加「N 句译文补全失败（原因）」，否则保持原文案。

关键参数：

- 并发：3；
- 单句尝试次数：2；
- 重试间隔：600ms；
- 熔断阈值：连续 3 句失败；
- 进度文案：`补全译文 {done}/{total}…`。

## 验证结果

执行 `npm.cmd run compile`：

- core / contract / extension 类型检查通过；
- Vitest 9 个测试文件、85 个用例全部通过；
- WXT build 成功，`youtube` / `bilibili` content script 均正常产出。

执行 `npm.cmd run zip` 后已更新 `release/subjump-0.1.0-chrome`。

验收结论：点击「下载视频」后会先把缺失译文补齐再写入离线库；已有译文与缓存命中不会重复请求；取消下载可中断补全过程。实际翻译耗时与网络/引擎相关，需用户在真实视频页验证。

## 经验与后续风险

- 惰性翻译只服务于「正在看」的场景，凡是要落盘的数据都应在落盘前主动补全，否则离开在线环境后无法修复。
- 复用 `translateText` 而不是重写引擎调用，保证 Chrome 内置翻译降级、缓存、host 权限提示等行为一致。
- 熔断只按「连续失败」计数，成功一次即重置；适合免费翻译服务偶发限流的场景。
- 当前为逐句串行并发，长视频（数百句）补全需要一定时间；后续可针对 DeepL / Azure / OpenAI 做批量请求以缩短等待。
- 翻译开关关闭时不会补全译文，这是刻意的隐私取舍；若用户希望「下载总是双语」，需要额外增加一个明确的下载选项。
- 中途失败会保留原文并继续下载视频；用户可通过「重新缓存」在修复翻译服务后再次补全。
