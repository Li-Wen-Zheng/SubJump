# 决策记录-0001：YouTube 视频后台无感下载

- 状态：已解决
- 日期：2026-12-06
- 相关文件：
  - `extension/src/entrypoints/youtube-main.content.ts`
  - `extension/src/media/video-downloader.ts`
  - `extension/src/entrypoints/background.ts`
  - `extension/src/shared/protocol.ts`
  - `extension/src/content/controller.ts`
- 相关 ADR：`docs/adr/0002-caption-strategy.md`（YouTube / B 站字幕的 PoToken 与 MAIN world 策略）

## 1. 问题提出

用户上传截图，提示：

> 视频下载失败：流下载失败（HTTP 403）

诉求演进：

1. 最初：YouTube 视频无法下载，需要修复 403。
2. 第二轮后：明确要求「不要录播/回放式方案，要用户无感、后台下载」。
3. 第三轮讨论后确定：优先 **720p mp4**；彻底删除 MSE 录播采集代码。

目标：点击下载后，在后台完成完整视频下载并写入离线库，页面播放状态不受影响，用户看不到任何回放或进度干扰。

## 2. 初始假设与备选方案

| 方案 | 说明 | 结论 |
| --- | --- | --- |
| A. Innertube 直链下载 | 请求 `youtubei/v1/player` 拿媒体直链，加 PoToken 后 range 下载 | 最终采用 |
| B. MSE 录播采集 | hook `SourceBuffer.appendBuffer`，以 8 倍速静音播放并采集分段 | 已实现，但被用户否决并删除 |
| C. SABR/UMP 客户端 | 复刻播放器 POST protobuf 会话协议 | 预留兜底，未启用 |
| D. 本地配套下载服务 | 扩展调用本地 yt-dlp/POT provider | 偏离纯扩展形态，未采用 |
| E. 隐藏播放器/录制 | 隐藏 `video` 或 `MediaRecorder` | 仍属回放式，未采用 |

## 3. 排查与研究过程

### 3.1 第一轮：旧 Innertube 客户端

- 原实现使用 `ANDROID_VR 1.60.19`、`IOS 19.45.4`。
- 2026 年起 YouTube 对 GVS 请求强制 PoToken，旧客户端返回的直链全部 403。
- 改为 `TVHTML5`、`VISIONOS`、`IOS_PRODUCER`，并补齐 `X-YouTube-Client-Name/Version`。
- 实测结果：仍然 403。

### 3.2 第二轮：PoToken / SABR 调研与改造

调研结论：

- yt-dlp 官方指南：默认客户端失效时推荐 `mweb` + GVS PoToken。
- `tv` 客户端不带 Cookie 时所有格式会被 DRM 保护。
- Web 客户端已基本只返回 SABR 流；SABR 请求的 PoToken 在 POST body（字节形式），不在 URL 中（YouTube.js 源码注释明确说明）。
- 因此从 `videoplayback` URL 抓 `pot` 对 Web/SABR 天然无效。

本轮改动：

- Innertube 请求改为 `credentials: 'include'`。
- 客户端扩为 `tv / web_embedded / ios_producer / mweb / visionos` 并合并结果。
- 从页面真实播放请求中抓取 `pot` 并附加到媒体直链。
- 无 token 时短暂静音播放触发播放器请求。

实测结果：

> 已尝试 N 个流，未获取 PO Token

说明流解析成功，但页面没有把 `pot` 暴露在可观测 URL 中。

### 3.3 第一性原理讨论：视频接口到底是什么

把接口拆成三层：

1. **控制面**：`POST /youtubei/v1/player`，返回 `formats` / `adaptiveFormats` / `serverAbrStreamingUrl` / `hlsManifestUrl`。
2. **信任面**：PoToken（BotGuard/WebPoClient，按内容绑定）、`nsig`、Cookie/session、IP 绑定。
3. **数据面**：直接 GET（`range` + `pot`）、SABR/UMP（POST protobuf 会话）、HLS（m3u8 分片）。

关键发现：YouTube 页面已内置 **WebPoClient**：

```js
window['havuokmhhs-0'].bevasrs.wpc
  → client.mws({ c: contentBinding })  // 直接返回 PoToken
```

该能力无需播放视频、无需可见窗口，yt-dlp 的浏览器 POT provider 用的就是它。

### 3.4 第三轮：静默铸造 PoToken + 后台直链

- 在 MAIN world 增加 `player.poToken` RPC：按 `videoId` 与 `visitorData` 两种绑定各铸一份 token，带 10 分钟缓存。
- 后台请求 mweb 等客户端，探测哪份 token 有效，再附加 `pot` 下载。
- 同时彻底删除 MSE 录播采集代码及控制器里的自动暂停/循环临时改动。

实测结果：

> 已尝试 1 个流，PO Token 校验失败

说明 token 铸出来了，但只有 1 个候选流，且该流不接受 token。

### 3.5 真机诊断（Computer Use）

通过 Computer Use 直接操作本机 Chrome，在页面上下文执行诊断脚本，得到客户端矩阵：

| 客户端 | playabilityStatus | 直链数 | HLS | 备注 |
| --- | --- | --- | --- | --- |
| TVHTML5 | UNPLAYABLE | 0 | 否 | 需登录/会话 |
| WEB_EMBEDDED_PLAYER | ERROR | 0 | 否 | — |
| MWEB | UNPLAYABLE | 0 | 否 | — |
| IOS_PRODUCER | OK | 8 | 是 | 仅 H.264/mp4a |
| VISIONOS | OK | 32 | 是 | 高分辨率多为非 mp4 |

进一步探测：

- `IOS_PRODUCER` 的 itag 137 直链 **不带任何 pot 也返回 200 `video/mp4`**。
- HLS manifest 返回 200 `application/vnd.apple.mpegurl`。
- 对照实验：client context 带/不带 `userAgent` 字段，页面请求都返回 8 个直链。

**关键结论：同样的 Innertube 请求，页面同源上下文能拿到直链，扩展后台 Service Worker 发出的请求拿不到流。** 之前的「1 个流」就是后台解析阶段丢失了所有可用流。

### 3.6 最终修复

- 新增页面 RPC `player.innertubeStreams`：在 MAIN world 用同源 `fetch('/youtubei/v1/player')` 请求 5 个客户端并解析直链。
- `resolveYouTubeStreams` 改为调用该 RPC，不再依赖后台请求流。
- 下载仍由后台 Service Worker 完成：range 分片 → IndexedDB。
- 画质按 720p mp4 优先排序，其次 1080p / 480p / 360p；同档优先 muxed。
- PoToken 铸造与探测保留，仅对 WebPO 客户端生效；`IOS_PRODUCER` 直链无需 token。

## 4. 最终方案

下载流程：

1. 点击「下载视频」→ content script 调用页面 RPC 铸造 PoToken（可选）。
2. 页面 RPC `player.innertubeStreams` 同源请求 Innertube，返回带 `sourceClient` 的流候选。
3. 合并页面自身 `player.streams`（hook/静态）候选。
4. 按 720p mp4 优先排序；对 WebPO 客户端探测有效 token。
5. 后台 `OfflinePortWriter` 逐片下载，写入 IndexedDB。
6. 离线库读取 Blob 播放，字幕索引照常可用。

关键参数：

- Innertube 客户端：`VISIONOS(101)`、`IOS_PRODUCER(92)`、`TVHTML5(7)`、`WEB_EMBEDDED_PLAYER(56)`、`MWEB(2)`。
- 媒体请求：`range` 查询参数，每次 1 MB；写入分片 512 KB。
- 画质评分：`720 → 1080 → 480 → 360`，mp4 优先，muxed 优先。

## 5. 验证结果

- `npm.cmd run compile`：typecheck + 80 个测试 + build 全部通过。
- `npm.cmd run zip`：`release/subjump-0.1.0-chrome` 已更新，Chrome 已重新加载扩展。
- 真机实测（YouTube 15:01 视频）：
  - 后台下载完成 **85.3 MB**，页面全程正常播放，无回放、无画面跳变。
  - 离线库显示「已存本地」，视频可播放，0:04 → 1:07 播放正常，字幕高亮同步。
  - 下载期间进度提示为「下载中 xx%」，用户可继续观看。

## 6. 经验与后续风险

经验：

- 不要把「页面能播放」等同于「后台能拿流」；**请求来源上下文**（同源页面 vs 扩展 SW）会直接影响 YouTube 返回的流。
- SABR 的 PoToken 在请求体中，抓 URL 的 `pot` 注定失败。
- 遇到黑盒平台问题，先在真机做最小诊断矩阵（客户端 × 状态 × 直链数），再改代码。
- 用户明确拒绝的方案（录播）要彻底移除，避免死代码和误触发。

后续风险 / 待办：

- 部分视频可能仅提供 SABR 会话流，届时需要实现 Phase 2：后台 SABR/UMP 客户端。（已在 [0014-youtube-sabr-background-download.md](./0014-youtube-sabr-background-download.md) 实现并落地）
- 客户端版本会随 YouTube 更新失效，需要定期校准客户端版本号。
- 高频下载可能触发访客限流，需要控制请求频率。
- 后台 Innertube 旧代码已不再被调用，可在后续清理。
- 建议补充自动化 smoke 测试：页面 RPC 返回流数量、720p 选择、离线播放可用性。
