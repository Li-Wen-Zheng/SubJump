# 核心引擎与契约包指南（`packages/core` & `packages/contract`）

返回总索引：[AGENTS.md](../../AGENTS.md)

两个 workspace 包均为**纯 TypeScript、零浏览器 DOM 依赖**，可直接在 Node/Vitest 下高速单元测试。

---

## 1. `packages/core/src/` — 核心算法与解析引擎

统一导出入口：`packages/core/src/index.ts`（同时 re-export `subdict` 词典查询工具）。

| 文件路径 | 核心职责与导出 |
| :--- | :--- |
| `types.ts` | 核心领域类型：`Site`、`Track`、`Cue`、`CueWord`、`TranslationEngineId`、`CaptionProvider`、`PlayerAdapter`、`VideoContext` |
| `cues.ts` | `CueIndex`（二分查找当前/上/下一句、高亮索引）、`mergeFragmentedCues`（智能合并断句）、`dedupeRollingCues`（去重滚动字幕）、`wordProgressAt`（词级同步进度） |
| `autopause.ts` | `AutoPause` 状态机：句末自动暂停的武装（arm）、触发（tick）、跳转/倍速/人工暂停防误触处理 |
| `download-quality.ts` | `DOWNLOAD_QUALITY_OPTIONS`、`DownloadQuality`、`downloadQualityTargetHeight`、`qualityMatchScore`（多清晰度流匹配打分） |
| `scroll-motion.ts` | `SidebarScrollEffect`、`SIDEBAR_SCROLL_EFFECTS`、`DEFAULT_SCROLL_EFFECT`、`normalizeScrollEffect` 与 6 套 60/120fps 字幕滚动物理积分原语（`stepSpring`/`stepExpo`/`computeDeadzoneTarget`/`computeCascadeDelay`/`computeTeleprompterProgress`） |
| `errors.ts` | `SubJumpError` 结构化错误类型与用户友好提示 |
| `languages.ts` | 语言码规范化、站点语言匹配工具 |
| `md5.ts` | 纯 TS MD5 实现（供本地翻译缓存生成键名使用） |
| `parsers/youtube.ts` | YouTube TimedText `json3`（含词级时间戳）与 `xml` 解析、`normalizeYouTubeTimedTextUrl`、`pickTrack` |
| `parsers/subtitle-file.ts` | 本地手动导入字幕解析（`.srt` / `.vtt` / `.txt` / `.xml`） |
| `translate/cache.ts` | 本地翻译结果缓存（LRU / 持久化读写接口） |
| `translate/queue.ts` | 分批并发翻译队列：按视口优先级调度、防重入、重试与错误回传 |
| `export/subtitles.ts` | 字幕导出：`cuesToSrt`、`cuesToVtt`、`sanitizeDownloadFilename`、`sanitizeFileSystemFilename` |

### 对应单元测试（`packages/core/test/`）

- `cues.test.ts` — 断句合并、滚动去重、词级高亮与二分跳句
- `autopause.test.ts` — 自动暂停边界状态机
- `parsers.test.ts` — YouTube / 本地字幕解析
- `translate.test.ts` — 翻译队列调度与缓存命中
- `md5.test.ts` — 纯 TS MD5 校验
- `download-quality.test.ts` — 清晰度打分与规范化
- `scroll-motion.test.ts` — 6 套滚动动效目录规范化、弹簧/指数帧率无关性、舒适区、级联延迟与提词器进度
- `languages.test.ts` — 语言代码归一
- `subtitles-export.test.ts` — SRT / VTT 导出与文件名清洗

---

## 2. `packages/contract/src/` — 生态契约包

| 文件路径 | 核心职责与导出 |
| :--- | :--- |
| `index.ts` | 聚合导出 `export.ts`、`bridge.ts`、`fixtures.ts` |
| `export.ts` | 离线/学习包导出的 Zod Schema 定义与版本校验 |
| `bridge.ts` | 外部扩展/复习工具通信桥协议定义 |
| `fixtures.ts` | 契约测试固定样例数据 |
| `../test/export.test.ts` | 导出契约单测 |
