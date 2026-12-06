# ADR-0003：翻译引擎抽象 + background 代发 + Google 默认

- 状态：已采纳
- 日期：2026-12-05
- 相关：方案 4.3 / 5.7

## 背景

Google 免费端点无 CORS 头，页面无法直连；DeepL、Azure、OpenAI 兼容接口都需要 Key 且不适合把 Key 暴露在页面上下文；Chrome 内置 Translator 完全本地但需要语言包下载与用户手势。

## 决策

- 统一 `TranslationEngine` 概念，实际拆为：
  - `background` 代发：Google / DeepL / Azure / OpenAI 兼容 / LibreTranslate / 自定义 HTTP。
  - `MAIN world`：Chrome 内置 Translator（需语言包时就绪）。
- 默认 Google；内置翻译语言包未就绪时自动回退 Google，并在侧栏提示。
- 队列并发 3、当前句 ±20 优先、失败重试 2 次、连续 5 次失败熔断 30 秒。
- 缓存键 `md5(engine|from|to|text)`，内存 LRU 5000 条 + `storage.local` 精简持久化（≤2MB）。
- Key 仅存 `storage.local`；除所选引擎外不发送字幕文本。

## 结果

- 自定义/付费引擎的 host 权限通过 `optional_host_permissions` 在设置页按用户手势申请。
- 翻译失败行可点击重试；熔断时提示切换引擎。
