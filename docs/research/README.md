# 调研合并稿（2026-12-05）

> 本文是方案第 4 节的落盘版：四路调研（YouTube / B 站 / 翻译 / 上架与工程栈）的合并结论。标注「未证实」的条目在发布前仍需实测。

## 1. YouTube 字幕

| 结论 | 说明 |
|---|---|
| 静态 `ytInitialPlayerResponse` 仍含 captionTracks | 但 `baseUrl` 缺少 PoToken |
| 2025 起 `api/timedtext` 需要 PoToken | 缺失时 **HTTP 200 + 空 body**，必须显式识别 |
| 可用路径是播放器运行时 URL | `#movie_player.getAudioTrack().captionTracks[].url` / `getPlayerResponse()`，URL 中带 `pot` |
| isolated world 读不到页面全局 | 必须 MAIN world 取数，经 `postMessage` 回传 |
| SPA 切换不更新静态数据 | 用 `getVideoData().video_id` 校验，监听 `yt-navigate-finish` + `popstate`，去抖 |
| `tlang=` 自动翻译不稳 | 只能尽力而为，不能作为核心依赖 |
| ASR 并非全覆盖 | 必须区分「无字幕 / 取字幕失败 / 需登录」；`dDurationMs` 可能超长，需用下一句起点截断 |

实测（Edge 158，2026-12-05）：`jNQXAC9IVRw` 的运行时 URL 含 `pot`，但 timedtext 返回 200 + 长度 0，属于平台侧限制，扩展已按预期给出「返回空内容」错误与手动加载入口。

## 2. B 站字幕

| 结论 | 说明 |
|---|---|
| 2025 起未登录取不到字幕列表 | `x/player/wbi/v2` 可能返回空 `subtitles` + `need_login_subtitle` |
| WBI 可纯前端签名 | `nav` 取 key → `MIXIN_KEY_ENC_TAB` 重排 → 参数过滤/排序 → md5 |
| 匿名旁路 | `x/v2/dm/view?aid=&oid=<cid>&type=1` 可返回同构字幕；必须做归属校验 |
| 字幕 JSON 只认 `auth_key` | `subtitle_url` 可能以 `//` / `http://` 开头，必须 https 化并立即下载 |
| 播放器改用 Protobuf | `x/v2/subtitle/web/view`；拦截需嗅探首字节，当前实现保留 URL 记录与接口降级链 |
| 错误谱系 | `-101` 未登录、`-352` 频繁、`-403` 签名、HTTP 412 IP 风控（不自动重试） |
| 多 P | `pages[].cid` 切 P；`?p=` 与 cid 需同步 |
| 全屏 | 原生 Fullscreen（浮层须在 fullscreen 子树内）+ 网页全屏 `data-screen` |

实测（Edge 158，全新无登录 Profile）：B 站视频 `BV1uT1QzbEmM` 通过签名/匿名链路取到 409 句 AI 字幕，侧栏虚拟列表正常渲染。

## 3. 翻译能力

| 引擎 | 关键事实 | 本实现 |
|---|---|---|
| Google `translate_a/single` | 免费无 Key；无 CORS 头 | background 代发，默认 |
| Chrome 内置 Translator | Chrome 138+；下载语言包需用户手势 | MAIN world 调用 + 设置页下载按钮 |
| DeepL | 不允许浏览器端调用；需 background | 支持 free/pro 端点 |
| Azure / OpenAI 兼容 / LibreTranslate | HTTP + Key | 支持，用户自带 Key |
| 自定义 HTTP API | URL/头/体模板 + 响应路径 | 支持 `{{text}} {{from}} {{to}}` |

实测环境无法访问 `translate.googleapis.com`（`Failed to fetch`），因此默认引擎在该网络下会进入熔断并提示切换引擎；这不影响 B 站字幕链路。

## 4. 同类产品

| 产品 | 事实 |
|---|---|
| Language Reactor | A/S/D/Q 快捷键、右侧整片字幕、云端订阅；B 站支持缺失 |
| Trancy | 同款快捷键、8+ 平台、云端订阅；无字幕时用服务端 Whisper |
| asbplayer | WXT + React 19 + Vite 的完整 MV3 字幕扩展；可参考架构，AGPL 代码不可复制 |

## 5. 上架与合规

- Chrome：一次性 $5、2FA、Trader 声明；新发布者默认 2 个扩展位；预留 2–3 周。
- Edge：免费、审批更快，复用 Chromium 包，**首发渠道**。
- 隐私政策必填：字幕文本、API Key、缓存/设置、桥数据四类都要覆盖。
- 红线：只读当前页、内存处理、不下载/导出字幕全文、不绕过登录/付费/地区限制。
- 名称不含第三方商标；描述加 "works with …" 与 "not affiliated"。

## 6. 工程栈结论

- WXT 0.21.x + React 19 + TypeScript + Vite 7 + Vitest；`@tanstack/react-virtual` 做侧栏虚拟列表。
- Plasmo 停更不选；CRXJS 备选；不引入 `webextension-polyfill`。
- 本仓库已按 `packages/core` + `packages/contract` + `extension/src` 落地，并有 63 个单元测试与 Edge 冒烟脚本。

## 来源

- <https://dev.to/jamhimself/why-your-youtube-transcript-scraper-started-returning-empty-strings-and-how-to-fix-it-in-2026-20ed>
- <https://github.com/asbplayer/asbplayer/pull/978>
- <https://github.com/jdepoix/youtube-transcript-api/issues/429>
- <https://github.com/pskdje/bilibili-API-collect/blob/master/docs/misc/sign/wbi.md>
- <https://github.com/ymt200120/bili-subtitle/blob/main/docs/PROTOCOL.md>
- <https://github.com/IndieKKY/bilibili-subtitle>
- <https://www.languagereactor.com/help/tips>
- <https://manual.trancy.org/en/get-started/use-extension/keyboard-shortcuts>
- <https://github.com/asbplayer/asbplayer>
- <https://wxt.dev/guide/essentials/content-scripts.html>
- <https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle>
- <https://developer.chrome.com/docs/webstore/register>
- <https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension>
- <https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/captureStream>
- <https://developer.mozilla.org/en-US/docs/Web/HTML/CORS_enabled_image>
