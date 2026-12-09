# 决策记录-0014：YouTube 后台 SABR/UMP 下载与登录态 PO Token 修复

- 状态：已解决
- 日期：2026-12-09
- 相关文件：
  - `extension/package.json`（引入 `googlevideo`）
  - `extension/src/shared/protocol.ts`
  - `extension/src/entrypoints/youtube-main.content.ts`
  - `extension/src/media/sabr-downloader.ts`
  - `extension/src/media/video-downloader.ts`
  - `extension/src/entrypoints/background.ts`
  - `extension/test/sabr-downloader.test.ts`
  - `vitest.config.ts`
  - `docs/guide/extension-runtime.md`
- 关联记录：[0001-youtube-background-download.md](./0001-youtube-background-download.md)（Phase 1：页面同源 Innertube 直链下载，原记录中预留的 Phase 2 后台 SABR/UMP 方案）

## 1. 问题提出

用户在 YouTube 页面点击「下载视频」失败，界面报错截图显示：

> 视频下载失败：流分片请求失败（HTTP 403）（已尝试 1 个流，PO Token 校验失败）

需要彻底解决该类下载失败问题，同时继续满足 [0001](./0001-youtube-background-download.md) 确立的核心约束：后台无感下载，不干扰当前视频播放状态、不采用录播/MSE 采集、按用户设置的画质偏好下载（自动模式优先 720p MP4）。

## 2. 初始假设与备选方案

从报错信息可反推出三个关键事实：
1. `PO Token 校验失败` 说明 `WebPoClient` 铸造成功，但校验全部失败；
2. `已尝试 1 个流` 说明 `VISIONOS` / `IOS_PRODUCER` 等 Innertube 客户端返回了 **0 个**可用直链，最终仅剩页面 `ytInitialPlayerResponse` 里 1 个 `WEB` 客户端流（`itag 18`）；
3. `HTTP 403` 说明该唯一候选流被 GVS 拒绝。

备选方案对比：

| 方案 | 说明 | 结论 |
| --- | --- | --- |
| A. 仅更换 Innertube 客户端版本 | 更新 `VISIONOS` / `IOS_PRODUCER` / `ANDROID_VR` 版本号 | 否决：实测在风控代理 IP 下所有未登录客户端全部返回 `LOGIN_REQUIRED` |
| B. 登录态 `SAPISIDHASH` + `base.js` 解密 `signatureCipher` / `n` | 对 `TV_DOWNGRADED`/`WEB` 请求加签名头，并在扩展内解析/执行 YouTube `base.js` 混淆脚本 | 否决：YouTube 频繁变更 `base.js` 混淆且页面启用 Trusted Types CSP，长期维护脆弱 |
| C. **三层策略 + 后台 SABR/UMP 流下载（`googlevideo`）** | 1）修复非 Cookie 客户端 `credentials: 'omit'` 保留干净 IP 直链快路径；2）MAIN world 拦截页面播放器真实发出的 SABR `/videoplayback` 请求（复用播放器自己解算好的 `n` 参数及 `VideoPlaybackAbrRequest` 里的 `poToken` / `clientInfo`），由 Background SW 使用 `googlevideo` `SabrStream` 并行拉取音视频流直写 IndexedDB；3）修复登录态 PO Token 绑定（`DELEGATED_SESSION_ID` / `DATASYNC_ID`）作为轮换兜底 | **最终采用** |

## 3. 排查与研究过程

### 3.1 对照最新 `yt-dlp` 与本机代理实测

通过本机系统代理（`127.0.0.1:7897`，出口为 AWS 共享 IP）直接探测多部不同视频与多个 Innertube 客户端，得到明确根因：

1. **风控代理 IP 阻断全部无登录客户端**：除极少数白名单热门视频（如 `dQw4w9WgXcQ`）外，其余测试视频（`YE7VzlLtp-4`、`kJQP7kiw5Fk`、`M7lc1UVf-VE`、`aircAruvnKk` 等）在 `VISIONOS`、`IOS_PRODUCER`、`IOS`、`ANDROID`、`ANDROID_VR`、`TV_SAMSUNG`、`TV_DOWNGRADED`、`WEB_SAFARI`、`MWEB` 上均返回：
   `playabilityStatus.status = LOGIN_REQUIRED`（`Sign in to confirm you're not a bot`）。
2. **原有代码存在四处缺陷**：
   - `youtube-main.content.ts` 对 `VISIONOS` / `IOS_PRODUCER` 发送了 `credentials: 'include'` 与页面 `visitorData`，但 `yt-dlp` 源码明确标注这两个客户端 `SUPPORTS_COOKIES = False`；
   - `youtube-main.content.ts` 的 `playerPoToken` 只按 `videoId` 与 `VISITOR_DATA` 铸造，未按登录态所需的 **`DATASYNC_ID`（`||` 前半段）** 与品牌号 **`DELEGATED_SESSION_ID`** 铸造；
   - `recordPlaybackUrl` 要求 URL 必须带 `mime=video/*` 或 `mime=audio/*`，直接丢弃了所有不带 `mime` 参数的 SABR `/videoplayback` 请求；
   - 2026 年 YouTube WEB `ytInitialPlayerResponse.streamingData.adaptiveFormats` 已全部改为纯 SABR（26 个流均无 `url` 与 `signatureCipher`），仅 `formats` 里残留 1 条 `itag 18`，且其 `n` 参数未解算，直接请求必报 `403`。

### 3.2 SABR 复用页面已解算 `n` 与 `poToken` 可行性验证

在 Chrome 中实测播放 YouTube 视频并拦截 `window.fetch`：
- 页面 `player.getPlayerResponse().streamingData.serverAbrStreamingUrl` 与播放器实际发出的 `POST /videoplayback?sabr=1` 请求具有完全一致的 `ei` 参数；
- 播放器在 `fetch(new Request(...))` 时已经通过原生 `base.js` 解算好 `n` 参数，并在 `VideoPlaybackAbrRequest` protobuf 请求体中携带已通过校验的 `streamerContext.poToken` 与 `clientInfo`；
- 使用 `googlevideo`（MIT 协议，仅依赖 `@bufbuild/protobuf`，纯浏览器/Service Worker 兼容）的 `SabrStream` 将替换了已解算 `n` 的 `serverAbrStreamingUrl` 交给后台拉流，所有分片返回 `STREAM_PROTECTION_STATUS = 1`，生成的 fMP4 视频与 M4A 音频在 Chrome `<video>` + `<audio>` 中播放、时长读取与随机跳转（seek）全部正常。

## 4. 最终方案

1. **MAIN world 协议与采集增强（`youtube-main.content.ts`、`protocol.ts`）**：
   - `window.fetch`（兼容 `init.body`、`Blob` 以及 `input instanceof Request` 的 `clone().arrayBuffer()`）、`XMLHttpRequest.open/send` 与 `PerformanceObserver` 统一采集 `/videoplayback` 的 SABR URL 与请求体（限 64 KB）；
   - 新增 `player.sabrConfig` RPC：校验当前 `videoId` 避免 SPA 残留旧 `ytInitialPlayerResponse`，按 `ei`（优先）→ `id` → `videoId` 精确匹配页面已解算的 `n` 参数与捕获请求体，组装可序列化的 `PageSabrConfig`（含短等 1.5s 等待首包发出）；
   - `fetchInnertubeStreams` 对 `VISIONOS` / `IOS_PRODUCER` / `WEB_EMBEDDED_PLAYER` 改为 `credentials: 'omit'` 且不携带登录态 `X-Goog-Visitor-Id`，并为 `WEB_EMBEDDED_PLAYER` 补齐 `thirdParty.embedUrl`；
   - `playerPoToken` 检测 `ytcfg.get('LOGGED_IN')`，登录态优先按 `DELEGATED_SESSION_ID` → `DATASYNC_ID`（`||` 前段）→ `videoId` → `VISITOR_DATA` 铸造并去重。
2. **后台 SABR/UMP 流式落盘（`sabr-downloader.ts`、`background.ts`）**：
   - 新增 `extension/src/media/sabr-downloader.ts`：解析捕获的 `VideoPlaybackAbrRequest` 补充 `clientInfo` / `poToken` / `ustreamerConfig`；按用户画质设置与音轨原声优先策略筛选视频/音频格式（自动模式优先 720p H.264 MP4，音频优先原声 AAC MP4 并避开自动配音、口述与 DRC 轨）；
   - 在 `background.ts` 的 `OFFLINE_DOWNLOAD_PORT` 增加 `fetch-and-save-sabr` 指令，通过 `SabrStream` 并行消费 `videoStream` 与 `audioStream`（防止单轨背压阻塞），以 512 KB 分块直接写入 IndexedDB，并在 `STREAM_PROTECTION_STATUS` 拒绝时通过 `onMintPoToken` 自动轮换备选 PO Token。
3. **三层下载调度（`video-downloader.ts`）**：
   - Tier 1：无 Cookie Innertube 直链（`VISIONOS` / `IOS_PRODUCER`，干净网络下极速直下）；
   - Tier 2：后台 SABR/UMP 流下载（解决风控代理 IP、登录态、多画质与 SABR-only 视频）；
   - Tier 3：页面自身直链兜底；若页面尚未触发首条 SABR 请求导致未捕获 `n`，给出明确提示「请先点击播放视频 1 秒后再点击下载」。

## 5. 验证结果

- `npm.cmd run compile`：typecheck 全部通过；Vitest 11 个测试文件 **92 个测试全部通过**（含新增 `extension/test/sabr-downloader.test.ts` 的 7 项测试：画质匹配、原声音轨优先、protobuf 上下文解析）；`wxt build` 产出成功（`background.js` 145.32 kB，`youtube-main.js` 20.75 kB）。
- `npm.cmd run lint`：ESLint 零错误、零警告。
- **真实扩展端到端验证（Playwright + Edge 加载未打包扩展）**：
  - 通过路由拦截强制 3 个 Innertube 直链客户端全部返回 `LOGIN_REQUIRED` 模拟风控代理 IP；
  - `player.sabrConfig` 成功捕获 `hasSolvedN: true`、`capturedBodyB64Len: 2220`、26 条 `adaptiveFormats`；
  - 触发真实 `download-video` 指令后，17.6 秒内在后台完成 720p H.264 MP4 + AAC M4A 下载（28.5 MB），进度平滑更新至完成；
  - 打开扩展离线库 `library.html` 验证：正确展示 `720p · 28.5 MB`，`<video>`（1280×720，213.04s）与 `<audio>`（213.09s）元数据正常加载，跳转到 80s 后连续播放至 80.60s 无异常。
- `npm.cmd run zip`：已同步打包并解压更新至 `release/subjump-0.2.1-chrome`。

## 6. 经验与后续风险

经验：
- 在共享代理 / 云厂商出口 IP 下，切勿假设未登录的移动端 Innertube 客户端一定可用；必须依赖浏览器自身已鉴权会话。
- 在浏览器扩展中实现 SABR 下载，**复用页面原生 `base.js` 已解算的 `n` 参数与已校验的请求上下文**远比自行逆向 `base.js` 更稳定、体量更小且无 CSP 风险。
- 使用 `googlevideo` 的 `SabrStream` 时有两个关键细节：必须并行消费 `videoStream` 与 `audioStream` 避免背压死锁；`setupStreaming` 初始化阶段会立即调用一次 `onMintPoToken`，因此候选 Token 游标必须从 0 开始，避免首次拉流就跳过最佳 Token。

后续风险：
- 若用户开启了严格的自动播放拦截插件且打开视频后完全未触发过播放/预缓冲，页面尚未发出首条 `/videoplayback` 请求，此时需用户先点播放 1 秒再下载（已在报错文案中明确提示）。
- 若未来 YouTube 将 SABR 首包改为纯 Worker 内发出而不经过主线程 `fetch`/`XHR`，届时需补充 `ServiceWorker` 或 `chrome.webRequest` 监听 URL 捕获 `n` 参数。
- 超长视频（如 2 小时以上）下载过程中若 `serverAbrStreamingUrl` 临近过期（通常约 6 小时有效）或触发 `RELOAD_PLAYER_RESPONSE`，目前未自动重载播放器响应，后续可按需接入 `onReloadPlayerResponse` 回调。
