# 扩展运行时架构指南（`extension/src/`）

返回总索引：[AGENTS.md](../../AGENTS.md) · UI 与页面见：[ui-and-pages.md](ui-and-pages.md)

SubJump 基于 **WXT + Chrome MV3**，运行时分为三层隔离上下文：
1. **MAIN world 内容脚本**：可访问页面原生 JS 对象（YouTube `ytInitialPlayerResponse` / `WebPoClient`、B 站 `__INITIAL_STATE__` / 字幕 Hook、Chrome 内置 `Translator`）。
2. **ISOLATED world 内容脚本**：控制字幕生命周期、快捷键、UI 挂载与状态管理，通过 `PageRpcClient`（`window.postMessage`）与 MAIN world 通信。
3. **Background Service Worker**：代理跨域翻译请求、YouTube Innertube 流探测、离线视频分片流式写入 IndexedDB、离线英汉词典解压查询与 TTS 朗读。

---

## 1. 入口脚本（`extension/src/entrypoints/`）

| 文件 | 上下文 | 职责 |
| :--- | :--- | :--- |
| `background.ts` | Service Worker | 消息总线：翻译分发、离线库打开/查询、YouTube Innertube 流请求、离线视频长连接下载（`subjump:offline-download`）、词典查询与 `chrome.tts` 朗读 |
| `youtube.content.ts` | ISOLATED | YouTube 视频页入口，实例化并启动 `SubjumpController('youtube')` |
| `youtube-main.content.ts` | MAIN | 拦截 YouTube 字幕请求 URL、读取播放器音轨/字幕轨、获取音视频流候选、WebPoClient PO Token 铸造、广告跳过 |
| `bilibili.content.ts` | ISOLATED | B 站视频页入口，实例化并启动 `SubjumpController('bilibili')` |
| `bilibili-main.content.ts` | MAIN | 拦截 B 站字幕与播放信息、解析 `aid/bvid/cid/pages` |
| `popup/` / `options/` / `library/` | 扩展页面 | 见 [ui-and-pages.md](ui-and-pages.md) |

---

## 2. 内容脚本核心（`extension/src/content/`）

| 文件 | 职责 |
| :--- | :--- |
| `controller.ts` | `SubjumpController` 总控：SPA 路由切换监听、播放器绑定、字幕抓取与断句合并、词级高亮 RAF 循环、自动暂停/循环、双语翻译调度、视频离线下载、Popup 指令响应 |
| `shortcuts.ts` | `bindShortcuts`：全局键盘监听（自动跳过输入框、Shadow DOM 内部输入与 IME 组合态） |
| `youtube-state.ts` | YouTube 广告检测/自动跳过辅助与原生字幕开关状态检测 |

---

## 3. 站点适配、媒体与通信模块

| 目录 / 文件 | 职责 |
| :--- | :--- |
| `main/rpc.ts` | MAIN world 侧 RPC 服务端 `startPageRpc` |
| `main/builtin-translator.ts` | Chrome 138+ 内置 `Translator` API 封装与语言包可用性探测 |
| `player/adapter.ts` | `<video>` 元素适配器：定位主视频、控制播放/暂停/跳转/倍速 |
| `providers/youtube.ts` | YouTube 字幕 Provider：优先 Hook URL、支持 json3/xml 回退与轨切换 |
| `providers/bilibili.ts` | B 站字幕 Provider：WBI 签名接口 + 页面 Hook 双路径获取字幕 |
| `media/video-downloader.ts` | YouTube / B 站音视频流筛选、清晰度匹配、分片下载与经由 Background Port 落盘 IndexedDB，并在下载时预翻译字幕 |
| `media/folder-export.ts` | 基于 File System Access API 将离线视频+字幕直接写入用户指定文件夹 |
| `translate/engines.ts` | 远程翻译引擎实现（Google / DeepL / Azure / OpenAI 兼容 / LibreTranslate / 自定义 HTTP）与动态 Origin 权限推导 |
| `dict/service.ts` | Background 侧加载并解压 `public/dict/dict_v0.4.1.json.gz`，提供内存级查词 |
| `dict/client.ts` | 内容页/离线库侧查词客户端（含 240 条本地 LRU 缓存与 TTS 触发） |

---

## 4. 存储与通用工具（`storage/` & `shared/`）

| 文件 | 职责 |
| :--- | :--- |
| `storage/settings.ts` | `Settings` 类型、默认值、数值边界清洗、`loadSettings` / `saveSettings` / `patchSettings` / `watchSettings`、快捷键预设解析 |
| `storage/offline-videos.ts` | IndexedDB 离线视频库（元数据、分片 Blob 读写、断点续播进度、导出目录句柄持久化、存储统计） |
| `shared/protocol.ts` | MAIN ↔ ISOLATED（`PageRpcClient`）、Content ↔ Background、Popup ↔ Content 三套消息协议类型定义 |
| `shared/format.ts` | 统一时间格式化 `formatTime`、站点文案 `siteLabel`、倍速循环 `nextPlaybackRate`、紧凑快捷键文本 `compactShortcut` |
| `shared/download.ts` | 浏览器触发文件下载：`downloadBlob` 与 `downloadText` |
| `shared/fs-access.ts` | File System Access API 目录选择器与读写权限查询/申请封装 |
| `shared/languages.ts` | Chrome 内置翻译语言代码映射 `mapBuiltinLanguage` |
