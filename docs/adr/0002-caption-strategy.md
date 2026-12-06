# ADR-0002：字幕抓取走 MAIN world + 播放器运行时 URL

- 状态：已采纳
- 日期：2026-12-05
- 相关：方案 4.1 / 4.2 / 5.4

## 背景

YouTube 自 2025 年起 `api/timedtext` 需要 PoToken，缺失时返回 HTTP 200 + 空 body；B 站自 2025 年起未登录时 `x/player/wbi/v2` 可能返回空字幕列表并带 `need_login_subtitle`。静态 `baseUrl` 已不可靠。

## 决策

- YouTube：在 MAIN world 读取 `#movie_player`，优先用包含 `pot` 的运行时字幕 URL；同时 hook fetch/XHR 记录真实 timedtext 请求作为兜底；全失败时区分「无字幕 / 被限流 / 需登录」，并提供手动加载 `.srt/.vtt`。
- B 站：纯前端完成 WBI 签名；签名接口失败后走匿名 `x/v2/dm/view` 并校验归属；再失败按 `-101/-352/-403/412` 分类提示。
- 隔离世界只接收通过形状校验的 `postMessage`，不信任页面回传的时间/文本范围。

## 结果

- YouTube 在 PoToken 被限制的网络/账号下会明确显示「返回空内容」，而不是静默失败。
- B 站未登录路径已实测能取到 AI 字幕（409 句）。
- MAJOR 平台改版时只需替换 provider，不动控制器与 UI。
