# SubJump × Glide：浏览器字幕跳句插件与学习生态 —— 项目方案

> 版本：v1.0（2026-12-05）
> 状态：调研完成，方案定稿，代码未开始
> 工作目录：`E:\TYSY-Engllish Reactor`（产品名暂定 **SubJump**，中文名「字幕跳句」）
> 关联项目：`E:\Glide`（通阅溯源，Windows 本地阅读器，MIT，v0.3.0）
> 2026-12-05 范围调整：跨项目默认不互通；第 6 节 Glide 桥/生态联动降为后续可选，当前只做本地学习包导出。

---

## 目录

1. [摘要](#1-摘要)
2. [背景与问题](#2-背景与问题)
3. [产品定义](#3-产品定义)
4. [调研结论](#4-调研结论)
5. [技术方案](#5-技术方案)
6. [生态：与 Glide 联动](#6-生态与-glide-联动)
7. [成本模型](#7-成本模型)
8. [里程碑](#8-里程碑)
9. [验收标准](#9-验收标准)
10. [风险与假设](#10-风险与假设)
11. [参考资料](#11-参考资料)
12. [附录：决策记录与待确认项](#12-附录决策记录与待确认项)

---

## 1. 摘要

**一句话**：在 YouTube 与 B 站视频页提供「逐句高亮 + 快捷键跳句/倍速 + 双语翻译 + Language Reactor 式右侧字幕栏」，并能把**整句原声 + 一帧画面 + 文本 + 来源徽标**一键收进 Glide 的 FSRS 复习系统——本地优先、无账号、无自有服务器。

**差异化**（与 Language Reactor / Trancy 相比）：

| 维度 | Language Reactor | Trancy | SubJump |
|---|---|---|---|
| B 站 | 不支持 | 部分支持 | **一等公民** |
| 数据位置 | 云端 | 云端 | **本机** |
| 价格 | $5.95/月 | 约 $3.49/月起 | **免费（首发）** |
| 复习闭环 | 导出 Anki | 自带 | **与 Glide 本地打通** |
| 自定义翻译 API | 无 | 有限 | **支持** |

**成本**：v1.0 无服务器；固定支出 ≈ Chrome $5（一次性）+ 域名 ¥60–80/年（可不买）。月均 ≤¥12。

**技术判断**：功能可行；真正的风险不在功能，而在平台接口的持续变更（YouTube PoToken、B 站登录门控）与商店审核。

---

## 2. 背景与问题

看视频学英语的真实痛点不是「没有字幕」，而是：

1. **跟不上**：一句话没听清，进度条已经跑远，回拖又找不准。
2. **记不住**：遇到好句子、生词，看完就忘，没有进入复习系统。
3. **复习断链**：LR/Trancy 能收藏，但数据在云端，且与本地阅读器（Glide）不通。
4. **中文用户被忽略**：B 站字幕接口与登录态更复杂，海外产品基本不覆盖。

现有产品的空白：**B 站 + 中文 + 本地优先 + 免费 + 与本地学习数据打通**。这是本项目的切入口。

---

## 3. 产品定义

### 3.1 目标用户

- 用 YouTube / B 站看英语内容（课程、访谈、vlog、纪录片）的中文学习者。
- 已经或愿意使用 Glide 读书、用 FSRS 复习词句的人。
- 对云端账号、订阅、隐私敏感的用户。

### 3.2 核心闭环

```
看视频 → 逐句高亮/跳句 → 遇到好句 → 收藏（整句原声 + 帧图 + 文本）
      → 进入 Glide 卡片 → 次日 FSRS 复习 → 听原声回忆 → 回到视频语境
```

### 3.3 功能范围

| 阶段 | 内容 |
|---|---|
| **v1.0（MVP，独立发布）** | 字幕轨解析、逐句高亮、上一句/重播/下一句、句末自动暂停、单句循环、倍速快捷键（Z/X/C）、双语层、LR 式右侧字幕栏、多引擎翻译、设置页、`.glide.json` 导出 |
| **v1.1（桥）** | 本地桥、加入 Glide 复习、桥内查词、复用 Glide AI 配置、整句原声与帧图上传 |
| **v1.2（生态）** | 书/视频/播客统一「今日待复习」与来源筛选（只做徽标/统计/筛选，不做应用内嵌站点） |
| **明确不做** | 字幕下载/导出/批量抓取、字幕库、Anki 导出、内嵌视频网站、Netflix 等第三方站点、自建 Whisper/OCR、番剧/课程/直播完整支持、付费订阅、插件 SDK、云同步、移动端 |

### 3.4 快捷键

| 动作 | 默认键 | 说明 |
|---|---|---|
| 上一句 | `A` | Language Reactor 兼容 |
| 重播本句 | `S` | 可长按预览（后续） |
| 下一句 | `D` | B 站 `D=弹幕` 冲突 → B 站默认 `Alt+→` |
| 句末自动暂停 | `Q` | LR/Trancy 同款 |
| 单句循环 | `R` | — |
| 0.5x / 1x / 1.5x | `Z` / `X` / `C` | 用户指定默认；**YouTube `C=CC` 冲突** |
| 字幕层开关 | `Alt+Shift+S` | 页面内处理 |
| 侧栏开关 | `Alt+Shift+L` | 页面内处理 |
| 收藏当前句 | `Alt+Shift+C` | v1.1 起 |

**冲突处理**：
- YouTube `C`：首次触发弹一次提示「已接管 C 键（1.5x），原生字幕开关请用播放器设置」；设置里可关闭接管或改键。
- B 站 `D`：默认不占用，改用 `Alt+→`；首次在 B 站启用时提示可切回 LR 兼容预设。
- 页面内 `keydown` 走 capture 阶段；输入框、`contenteditable`、输入法组合态一律放行。

---

## 4. 调研结论

> 以下结论来自 4 路并行调研（YouTube / B 站 / 上架合规 / 同类产品与工程栈）与交叉核验；标注「未证实」的条目落地前需实测。

### 4.1 YouTube 字幕

| 结论 | 说明 |
|---|---|
| 字幕轨仍在 `ytInitialPlayerResponse` | `captions.playerCaptionsTracklistRenderer.captionTracks[]`，含 `baseUrl`、`languageCode`、`kind='asr'`、`isTranslatable` |
| 2025 年起 `api/timedtext` 要 **PoToken** | 缺失时返回 **HTTP 200 + 空 body**（不是报错），这是「静默失败」的根源 |
| 有效路径是**播放器运行时 URL** | `#movie_player.getPlayerResponse()` / `getAudioTrack().captionTracks[].url`，其中已带 `pot`；再追加 `fmt=json3|srv3&c=WEB` |
| isolated world 读不到页面全局 | 必须 MAIN world 取数，再经 `postMessage` 回传 |
| SPA 切换后 `ytInitialPlayerResponse` 不更新 | 用 `getVideoData().video_id` 校验；监听 `yt-navigate-finish` + `yt-page-data-updated` + `popstate`，去抖 + 单飞锁 |
| content script fetch 同源 | 按页面源发起，带 Cookie 与正确 Referer；CORS 不是问题，`pot` 才是 |
| `tlang=` 自动翻译不稳 | 实测 0/4 成功；只能作「尽力而为」，不能作核心依赖 |
| ASR 非全覆盖 | 语言、时长、音质、直播都可能没有；必须区分「无字幕 / 取字幕失败 / 需登录」 |
| 官方 `C` = 开关 CC | 与 `C=1.5x` 冲突 |

**降级链**：运行时 URL → hook 到的真实请求 URL → InnerTube ANDROID（最后手段）→ 三类错误文案 + 「手动加载 .srt/.vtt」。

### 4.2 B 站字幕

| 结论 | 说明 |
|---|---|
| 2025 年起未登录取不到字幕列表 | `x/player/wbi/v2` 返回空 `subtitles` + `need_login_subtitle: true`（不是错误） |
| WBI 签名可纯前端完成 | `nav` 取 key → `MIXIN_KEY_ENC_TAB` 重排取前 32 → 参数排序过滤 `!'()*` → md5；Web Crypto 无 MD5，需自带实现 |
| 不签名有时也能返回 | 但存在风控降级返回「别的视频字幕」的案例 → 必须签名 + 归属校验 |
| 匿名旁路 | `x/v2/dm/view?aid=&oid=<cid>&type=1` 不登录也返回同构 `subtitles[]` |
| 字幕 JSON 只认 `auth_key` | 短时效；`subtitle_url` 可能 `//` 或 `http://` 开头，必须 https 化；带 `ACAO:*` 可直取 |
| 播放器已改用 Protobuf | `x/v2/subtitle/web/view`；拦截时要嗅探首字节 |
| 错误谱系 | `-101` 未登录、`-352` 频繁、`-403` 签名/无权限、`HTTP 412` IP 级风控（勿自动重试） |
| 多 P | `pages[].cid` 切 P |
| 番剧/课程 | 端点不同、受会员/地区限制；MVP 不承诺 |
| 全屏 | 原生 Fullscreen（浮层须在全屏元素子树内）+ 网页全屏（`data-screen`） |
| 原生快捷键 | 空格、`←/→`、`↑/↓`、`F`、`D`(弹幕)、`W`、`T`、`M`、`Esc` |

**降级链**：签名 `x/player/wbi/v2` → 匿名 `x/v2/dm/view` → 拦截 `x/v2/subtitle/web/view` 或 `PerformanceObserver` 捕获 CDN → 明确提示。

### 4.3 翻译能力

| 引擎 | 特点 | 是否默认 |
|---|---|---|
| Google `translate_a/single` | 免费、无 Key；无 CORS 头，页面直连不可，扩展 background 带 host 权限可绕；非官方接口有限流风险 | **默认** |
| Chrome 内置 Translator | `Translator.availability()`；需下载语言包时必须用户手势；Chrome 138+ 桌面、Edge 亦支持；完全本地、隐私最好 | 可选（推荐） |
| DeepL | 明确不允许浏览器端调用；只能 background 代发，用户自担条款风险 | 可选 |
| Azure / OpenAI 兼容 / LibreTranslate | HTTP + Key，background 代发 | 可选 |
| 自定义 HTTP API | URL 模板 + 响应路径 + 测试连接 | 可选 |

### 4.4 同类产品

| 产品 | 事实 |
|---|---|
| Language Reactor | `A` 上一句、`S` 重播、`D` 下一句、`Q` 自动暂停；右侧整片字幕清单 + 跟随高亮；云端订阅（$5.95/月）；YouTube/Netflix 为主，未见 B 站支持 |
| Trancy | 同为 `A/S/D/Q/R`；双语覆盖 8+ 平台；无字幕视频用 Whisper 服务端转写（YouTube，Premium 配额）；云端订阅 |
| asbplayer | 1500+★，AGPL-3.0，WXT + React 19 + Vite 的完整 MV3 字幕扩展；`entrypoints/ + controllers/ + handlers/ + services/ + pages/<site>` 分层；可参考架构，不可复制代码 |

### 4.5 上架与合规

| 结论 | 说明 |
|---|---|
| Chrome | 一次性 $5、2FA、Trader 声明；2026-08 起新发布者默认 **2 个扩展位**；新账号按 2–3 周预留 |
| Edge | 免费、认证 ≤7 个工作日、可复用 Chromium 包 → **首发渠道** |
| Firefox AMO | MV3 差异（`background.scripts`、`gecko.id`、`data_collection_permissions`、host 权限确认）→ 后置 |
| 隐私政策 | 即使只在本地处理字幕，也属于「处理用户数据」，**必须有隐私政策 URL**；接翻译须披露「字幕文本发给所选服务」「Key 仅存本地」 |
| 法律 | YouTube ToS 与 B 站协议均禁止自动化获取内容/数据；红线：只读当前页、内存处理、不下载/导出字幕全文、不绕过登录/付费/地区 |
| 商标 | 名称不得含 `YouTube`/`Bilibili`/`Language Reactor`；描述用 "works with …™" + "not affiliated" |
| 变现 | Chrome Web Store 内置支付已废弃；后续 ExtensionPay/Paddle，许可证校验不得用远程代码 |

### 4.6 工程栈

- **WXT 0.21.x + React 19 + TypeScript + Vite + Vitest + Playwright + @tanstack/react-virtual**。
- Plasmo 自 2025-05 实质停更，不选；CRXJS 仅备选；不引入 `webextension-polyfill`（WXT 已统一 `browser`）。
- 参考 asbplayer 的分层，但只参考架构与思路（AGPL 不复制代码）。

---

## 5. 技术方案

### 5.1 总体架构

```
┌──────────────────────────── 视频页（youtube.com / bilibili.com） ────────────────────────────┐
│                                                                                            │
│  MAIN world（页面上下文）                                                                   │
│  ├─ 读 #movie_player / __INITIAL_STATE__ / __playinfo__                                    │
│  ├─ hook fetch / XHR（拿播放器真实字幕请求）                                                │
│  └─ 内置 Translator（Chrome 138+）                                                          │
│         ↕ postMessage({source:'subjump', v:1, type, payload})                              │
│  ISOLATED content script                                                                   │
│  ├─ Provider（YouTube / Bilibili）→ CueIndex → AutoPause                                   │
│  ├─ PlayerAdapter（时间 / seek / play / pause / rate）                                      │
│  ├─ Overlay（Shadow DOM）+ Sidebar（虚拟列表）                                              │
│  └─ 整句原声采集（captureStream + MediaRecorder）                                           │
│         ↕ chrome.runtime.sendMessage                                                       │
└────────────────────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌──────────────────────────── background service worker ─────────────────────────────────────┐
│ 设置 / 缓存（chrome.storage.local）· 翻译 HTTP 代理（绕 CORS）· optional host 权限申请       │
│ Glide 桥客户端（http://127.0.0.1:17650）                                                    │
└────────────────────────────────────────────────────────────────────────────────────────────┘
                                    │ 本机回环
                                    ▼
┌──────────────────────────── Glide（Electron 主进程） ──────────────────────────────────────┐
│ 桥服务 · sources v11 · cards.source_id · cache/clips|thumbs（LRU + 30 天过期）              │
│ 词库查询 · FSRS 调度 · AI 配置复用                                                          │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

**关键原则**：
- 页面状态全部留在 content script；SW 只做设置、代理与桥客户端（30s 空闲会被回收）。
- 页面可伪造 `postMessage`，所有回传做形状/范围校验。
- 抓取类逻辑只存在于扩展，Glide 不承担平台风险。

### 5.2 目录结构（规划）

```
subjump/
├─ package.json                      # npm workspaces
├─ packages/
│  ├─ core/                          # 纯 TS，可单测
│  │  ├─ cues.ts  autopause.ts  wbi.ts
│  │  ├─ translate/{queue,cache,types}.ts
│  │  ├─ parsers/{youtube,bilibili}.ts
│  │  ├─ media/{capture,thumb}.ts
│  │  └─ test/
│  └─ contract/                      # 与 Glide 共享契约（zod + 版本）
│     ├─ bridge.ts  export.ts  assets.ts
│     └─ fixtures/
├─ extension/
│  ├─ entrypoints/
│  │  ├─ background.ts
│  │  ├─ youtube.content/  bilibili.content/
│  │  ├─ youtube-main.content/  bilibili-main.content/
│  │  ├─ popup/  options/
│  ├─ src/{bridge,providers,player,translate,media,ui,storage}
│  └─ wxt.config.ts
├─ docs/{research,adr,store}/
└─ scripts/{zip.mjs,bump.mjs}
```

### 5.3 核心接口

```ts
export interface Cue {
  id: string; start: number; end: number;
  text: string; translation?: string;
  translating?: 'idle' | 'loading' | 'error';
}

export interface Track {
  id: string; language: string; label: string;
  kind: 'cc' | 'asr'; translatable: boolean;
}

export interface VideoContext {
  site: 'youtube' | 'bilibili';
  videoId: string; cid?: string; url: string;
}

export interface CaptionProvider {
  readonly site: 'youtube' | 'bilibili';
  match(url: URL): boolean;
  onNavigate(cb: (ctx: VideoContext) => void): () => void;
  listTracks(ctx: VideoContext): Promise<Track[]>;
  fetchCues(ctx: VideoContext, track: Track): Promise<Cue[]>;
}

export interface PlayerAdapter {
  getTime(): number; getDuration(): number;
  isPaused(): boolean; getRate(): number;
  seek(t: number): void; play(): void; pause(): void; setRate(r: number): void;
  onTick(cb: (t: number) => void): () => void;
  onFullscreenChange(cb: () => void): () => void;
}

export interface TranslationEngine {
  id: 'google' | 'chrome-builtin' | 'deepl' | 'azure' | 'openai' | 'libretranslate' | 'custom';
  runtime: 'page' | 'background';
  availability(): Promise<'ready' | 'needs-setup' | 'unavailable'>;
  translate(
    req: { texts: string[]; source: string; target: string },
    o?: { signal?: AbortSignal },
  ): Promise<string[]>;
}

export interface SentenceCapture {
  clip?: Blob; thumb?: Blob;
  start: number; end: number; duration: number;
} // 失败返回空对象，不抛
```

### 5.4 字幕抓取降级链

**YouTube（MAIN world）**
1. 等 `#movie_player`，校验 `getVideoData().video_id === URL 的 v`。
2. `getPlayerResponse()` 取 `captionTracks`。
3. 取含 `pot` 的运行时 URL（轮询 ≤5s），追加 `fmt=json3&c=WEB`。
4. 失败 → 用 hook 到的真实 timedtext URL。
5. 再失败 → InnerTube ANDROID（可能 `LOGIN_REQUIRED`）。
6. 全失败 → 区分「无字幕 / 被限流 / 需登录」，提供「手动加载 .srt/.vtt」。

**B 站（MAIN world）**
1. `__INITIAL_STATE__.videoData` 取 `aid/bvid/cid/pages`，校验 bvid 与 URL。
2. `nav` 取 WBI key（缓存 15min）→ 签名 `x/player/wbi/v2`。
3. 空且 `need_login_subtitle=true` → 匿名 `x/v2/dm/view`，用 `prod/<aid><cid>` 校验归属。
4. 再失败 → 拦截 `x/v2/subtitle/web/view`（嗅探 Protobuf/JSON）或 `PerformanceObserver` 捕获 CDN URL。
5. `subtitle_url` https 化后立即下载；`-352/-403` 刷新 key 仅重试一次；`412` 停止并提示。

**多 P / 番剧**：`pages[].cid` 切 P；番剧走独立降级链，取不到明确提示「暂不支持番剧」。

### 5.5 时间轴与播放控制

- `CueIndex`：按 `start` 排序 + 二分 `cueAt/next/prev`；文本/译文惰性渲染。
- 高亮：`requestAnimationFrame` 读 `video.currentTime`；`timeupdate` 兜底；seek 后立即重算。
- 跳转：`seek(cue.start + 0.01)` 保持播放态；`prev` 在句内 >1.5s 时回本句开头。
- 自动暂停：`Idle → Armed(cueId) → PausedAt(cueId)`，仅正向跨 `cue.end` 触发；手动播放/seek/改倍速后重新武装；rAF 与 timeupdate 双触发需幂等。
- 单句循环：`end` 处 `seek(start)`，与自动暂停互斥（循环优先）。
- 广告/直播：`ad-showing` 或 `isLive` 时暂停字幕逻辑并隐藏层。

### 5.6 右侧字幕栏（LR 式）

**布局**
- YouTube：挂 `#secondary` 栏目并替换推荐列表（theater/全屏回退 fixed overlay）。
- B 站：默认 fixed overlay 贴 `#bilibili-player` 右缘（宽 380，可拖 280–600）；可选「推挤模式」用 CSS 变量缩窄 `#playerWrap`。
- 通用回退：viewport 右侧 fixed 面板。**挂载点失效必须 fail-open，绝不隐藏页面主体。**

**内容**：头部（标题、原文/译文轨、引擎、目标语言、开关）；列表（时间戳 + 原文 + 译文，当前句高亮居中）；底部快捷键图例；本地过滤。

**交互**：单击跳转、双击循环、hover 播放；用户手动滚动后暂停跟随 3s 并出现「回到当前」；虚拟化只渲染可视区 ±10；`scrollIntoView` 节流 250ms。

**全屏**：侧栏隐藏；`Alt+Shift+L` 或按钮在播放器子树内唤出半透明抽屉（右侧 1/3，Esc 关闭）。

**主题**：跟随站点深/浅色 + 手动覆盖；`role=listbox` + `aria-selected`。

### 5.7 翻译子系统

**引擎**（统一 `TranslationEngine`）
- `google`（默认）：background 代发 `translate_a/single`；逐句、并发 2、429/4xx 退避 30s。
- `chrome-builtin`：MAIN world `Translator`；`available` 直用；`downloadable` 显示「下载语言包」按钮（用户手势触发并展示进度）；不可用自动降级 google。
- `deepl` / `azure` / `openai`（兼容自定义 baseURL+model）/ `libretranslate`：background 代发，用户填 Key。
- `custom`：`{ url, method, headers, body, responsePath }`，占位符 `{{text}} {{from}} {{to}}`，支持 `data.translations[0].text` 这类路径；提供「测试连接」。

**调度**：优先级队列（当前句 ±20 优先）；并发 3；切视频/切轨 `AbortController` 全撤；重试 2 次（500ms/2s）；连续 5 次失败熔断并提示。

**缓存**：`sha1(engine|from|to|text)`；内存 + `storage.local` LRU（≤5000 条 / 2MB）；跨视频复用；隐私政策披露。

**展示**：原文先出，译文骨架；失败行「重试」角标；未开启翻译不发任何请求。

**安全**：Key 仅存 `storage.local`（本地明文，UI 掩码）；日志与诊断包不含 Key；除所选引擎外不向任何域发送字幕文本。

**CORS 与权限**：默认 host 含 `https://translate.googleapis.com/*`；其他引擎/自定义域用 `optional_host_permissions: ["https://*/*"]`，配置时按 origin 调 `chrome.permissions.request`。

### 5.8 整句原声采集（重点）

**核心约束**：`captureStream()` 只能取实时流，**无法事后截取已经播过的音频**。因此「收藏整句」必须短暂静音回放这一句。

**流程（replay-record）**
1. 快照：`t0 = video.currentTime`、`wasPaused`、`volume`、`muted`。
2. 计算区间：`from = cue.start - 0.2`（≥0），`to = cue.end + 0.2`；校验有限数且 `end > start`；异常 cue 钳制到 `[0, duration]`。
3. `seek(from)` → 等 `seeked` + `canplay`（≤3s 超时）。
4. 设 `muted = false`、`volume = 0.00001`（**不能 `muted = true`**，否则 `captureStream()` 的音轨会静音甚至被移除）。
5. `new MediaRecorder(video.captureStream(), { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 32000 })` → `start()` → `play()`。
6. 到达 `to`（`rAF` 轮询）或 `ended` 或超时（`to - from + 2s`）→ `stop()`。
7. 恢复 `volume/muted`、`t0` 与播放态；若期间导航/切 P → `AbortController` 中止并恢复。
8. 帧图：`cue.start + 0.5s` 处 canvas 截帧 → JPEG 640px 宽、quality 0.7；canvas 被污染则跳过。
9. 失败/超时/无音轨（DRM）→ 卡片照常保存，标记「缺原声」，UI 给「补录」按钮。

**UX**：点击收藏后显示「正在生成整句原声…」进度环，时长 ≈ 句子长度；期间不可重复触发。

**体积**：32kbps opus，4 秒 ≈ 16KB；30 秒 ≈ 120KB；单卡上限 200KB，超出降码率或拒绝。

**约束**：opt-in（首次收藏弹说明）、仅本机、不导出、默认 30 天自动过期、可一键清除；日志不含片段内容。

### 5.9 权限与 manifest

```json
{
  "manifest_version": 3,
  "permissions": ["storage"],
  "host_permissions": [
    "*://*.youtube.com/*",
    "*://*.bilibili.com/*",
    "*://*.hdslb.com/*",
    "https://translate.googleapis.com/*"
  ],
  "optional_host_permissions": ["https://*/*", "http://127.0.0.1/*"]
}
```

- 不申请 `tabs` / `scripting` / `webRequest` / `cookies` / `<all_urls>`；静态 `content_scripts` 注入。
- MAIN world 用 `defineContentScript({ world: 'MAIN', runAt: 'document_start' })`；站点 CSP 阻断时回退 `defineUnlistedScript` + `web_accessible_resources`。
- **固定扩展 ID**：manifest 加 `"key"`，使 `chrome-extension://<id>` 稳定，供桥白名单与设置迁移。

---

## 6. 生态：与 Glide 联动

### 6.1 为什么不「跳转」

复习是沉浸流。跨源跳转意味着：离开应用 → 等加载 → 广告/登录/地区限制 → 找回句子 → 再切回。偶尔一次可以，每天几十张卡就是灾难。

**结论**：卡片自包含（文本 + 整句原声 + 帧图 + 来源徽标），复习时在 Glide 内直接播放；「在原站打开」只作次要逃生口。

**明确不做**：应用内嵌视频网站（`WebContentsView`/`webview`）——它会把 Glide 从「本地优先阅读器」变成半个浏览器，还要处理登录、广告、Cookie、DRM、地区限制与站点改版。

### 6.2 数据契约

`packages/contract` 用 zod 定义三个契约，两侧各自引用，不合并仓库、不发 npm：

- `glide.bridge/v1`：桥请求/响应。
- `glide.import/v1`：`.glide.json` 导出格式。
- `glide.asset/v1`：音频/帧图元数据。

### 6.3 本地桥 API

**传输**：Glide 主进程 `http.createServer`，绑定 `127.0.0.1`，端口 17650（占用顺延 17651–17659），写 `%APPDATA%\Glide\bridge.json` 供诊断。

**安全**：只接受 `Origin: chrome-extension://<fixed-id>` + `X-Glide-Bridge: 1`（强制预检，挡网页 CSRF）；`ACAO` 只回该 origin；限 60 req/min；不记录正文。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/v1/health` | `{app, version, schemaVersion, capabilities}` |
| GET | `/v1/dict?word=` | 词条、音标、义项、是否有音频 |
| POST | `/v1/cards` | 落卡：`kind/surface/lemma/gloss/context/contextTranslation/source/assets` |
| POST | `/v1/assets` | 二进制上传（`X-Glide-Asset: clip\|thumb`），≤512KB，sha256 去重 |
| GET | `/v1/review/stats` | `{due:{main,sentence}, total}` |
| POST | `/v1/ai/translate` | 复用 Glide AI 配置翻译 |

**降级**：桥不可用 → 导出 `.glide.json`（二进制 base64 内联上限 1MB，超出省略）。

### 6.4 Glide 侧改造（单独排期）

```sql
CREATE TABLE sources (
  id         TEXT PRIMARY KEY,
  type       TEXT NOT NULL,   -- 'book' | 'video' | 'podcast'
  title      TEXT NOT NULL,
  ref        TEXT NOT NULL,   -- JSON: {platform,videoId,cid,url} 或 {bookId,cfi}
  created_at INTEGER NOT NULL
);

ALTER TABLE cards ADD COLUMN source_id TEXT REFERENCES sources(id);
```

- 书卡继续用 `book_id`，视频卡用 `source_id`；迁移 v10→v11 只加列/表，不改既有行。
- 视频 locator：`{ platform: 'youtube'|'bilibili', videoId, cid?, start, end }`；「回到视频」用 `t=` 参数。
- 资产：`%APPDATA%\Glide\cache\clips|thumbs`，LRU 512MB + 30 天过期。

### 6.5 生态路线与退出条件

| 阶段 | 内容 | 启动条件 |
|---|---|---|
| 第 0 步 | SubJump 独立发布 + `.glide.json` 导出 | 现在 |
| 第 1 步 | 本地桥 + 加入 Glide 复习 + 查词 + AI 复用 | v1.0 发布后**连续 4 周、每周 ≥3 天真实使用** |
| 第 2 步 | 书/视频/播客统一复习与来源筛选 | 第 1 步有真实数据 |

达不到退出条件就保持「导出文件」形态，不做桥。

### 6.6 品牌与法务隔离

- 商店条目、隐私政策、官网入口分开；插件的高风险（抓取/风控/下架）不连累 Glide 口碑。
- 名称不含第三方商标；描述加 "not affiliated with Google LLC / Bilibili"。
- 抓取类能力只存在于扩展；Glide 保持「读本地书」的干净形象。

---

## 7. 成本模型

### 7.1 结论

**v1.0 不需要服务器。** 字幕请求由用户浏览器直连站点；翻译默认用户侧直连 / 自带 Key / 内置模型；Glide↔扩展走 `127.0.0.1`。

### 7.2 固定与一次性

| 项目 | 方案 | 成本 |
|---|---|---|
| Chrome 开发者注册 | 一次性 | $5 |
| Edge Add-ons | 免费 | ¥0 |
| 官网 / 隐私政策 | GitHub Pages（100GB/月软限）或 Cloudflare Pages | ¥0 |
| Glide 安装包分发 | GitHub Releases | ¥0 |
| 域名 | Cloudflare Registrar `.com` 成本价 | ≈$9–11/年 |
| CI | GitHub Actions 2000 分钟/月 | ¥0 |

首年 ≈ ¥140（含 $5），月均 ≈ ¥12。

### 7.3 可选增强（按需，非 v1）

| 需求 | 方案 | 成本 |
|---|---|---|
| 统一翻译代理（免 Key） | Cloudflare Workers：免费 10 万请求/天；付费最低 $5/月（含 1000 万请求） | $0–5/月 |
| 代理需大陆稳定访问 | 阿里云 / 腾讯云轻量 2核2G | 活动 ¥45–55/月，年付约 ¥459；域名需 ICP 备案 |
| 跨设备同步 | Supabase Pro / 自建 WebDAV | $25/月（免费档够个人） |
| 付费授权 | ExtensionPay（5% + Stripe）或 Paddle（5% + $0.50/笔） | 按流水 |
| Windows 签名 | Azure Artifact Signing（≈$10/月）或 OV 证书（$129–300/年） | $10/月或年付 |
| 对象存储 | Cloudflare R2（$0.015/GB-月，出站免费） | 前 10GB 几乎 ¥0 |

### 7.4 什么时候才需要服务器

只有 4 个触发条件，均非 v1 必需：

1. 想给用户免 Key 的统一翻译。
2. 想做跨设备同步。
3. 想做集中式使用统计/崩溃收集（可用 Cloudflare Analytics 免费替代）。
4. 想做集中式授权与配额（ExtensionPay / Paddle 已代劳）。

### 7.5 存储估算（整句原声）

- 平均句子 4s @32kbps ≈ 16KB；30s 长句 ≈ 120KB；单卡上限 200KB。
- 1000 张卡：音频 ≈16MB + 帧图 ≈60MB ≈ 76MB；Glide LRU 512MB 可容纳约 6000 张。

---

## 8. 里程碑

| 里程碑 | 内容 | 交付物 |
|---|---|---|
| **M0** | 调研落盘 + 工程初始化（git、workspace、WXT 骨架、lint/测试/CI） | 本文档、ADR 0001–0006、可 `npm run build` 空壳 |
| **M1** | `packages/core` + `packages/contract` + 单测 | 单测全绿、fixtures |
| **M2** | YouTube 端到端：MAIN bridge、取轨、Overlay、快捷键（含 Z/X/C）、自动暂停/循环、右侧字幕栏 | 真实视频冒烟通过 |
| **M3** | B 站端到端：签名 + 匿名兜底 + 拦截兜底 + 多 P + 冲突预设 | 登录/未登录双路径冒烟通过 |
| **M4** | 翻译引擎全套 + 设置页 + 自定义 API | 各引擎实测 + 降级验证 |
| **M5** | 全屏抽屉、主题、i18n、错误态、性能、`.glide.json` 导出 | 可日常自用 + 导出可用 |
| **M5.5** | **整句原声 spike**：正常 / `volume=0.00001` / 后台 / DRM 无音轨 / 状态恢复 | 结论写入 ADR |
| **M6** | 打包、商店素材、隐私政策、Edge 提交 → Chrome 提交 | v1.0 上架 |
| **E1** | Glide 侧：`sources` v11 + 桥服务 + assets 落盘 + 导入 `.glide.json` | 桥 6 端点 + 导入 |
| **E2** | SubJump 侧：桥客户端、收藏当前句、整句原声上传、桥内查词、AI 复用 | v1.1 发布 |
| **E3** | 统一「今日待复习」与来源筛选（不做内嵌） | v1.2 |

粗估：M0–M1 约 2–3 天，M2 约 4–6 天，M3 约 3–5 天，M4 约 3–5 天，M5 约 2–3 天，M5.5 约 1 天，M6 约 2 天 + 审核等待；E1 属 Glide 排期，E2 约 3–5 天。

---

## 9. 验收标准

1. `npm run typecheck` / `lint` / `test` / `build` / `zip` 全绿，产出 chrome/edge 两个 zip。
2. YouTube 矩阵（CC、ASR、无字幕、多语言、广告、长视频）无崩溃；有字幕 ≤3s 出字幕、高亮偏差 ≤100ms。
3. B 站矩阵（登录、未登录兜底、多 P、无字幕、番剧提示）符合预期；连续切 3 个视频不串稿。
4. 快捷键：`A/S/D/Q/R`、`Z/X/C` 生效、可重绑、HUD 正确；B 站默认不破坏 `D/F/W/T/空格/方向键`；YouTube `C` 有一次性提示且可关闭；输入框/输入法不拦截。
5. 侧栏：5000 cue ≥50fps、跟随/点击/全屏抽屉正常、挂载失效回退 overlay。
6. 翻译：首屏 ≤2s、缓存 <50ms、切换重翻、失败可重试不影响它行、内置下载有手势、自定义 API 测试通过。
7. 权限仅 `storage` + 4 host（其余按需）；无远程代码；抓包无额外出站。
8. `.glide.json` 契约往返通过。
9. **整句原声**：时长 = cue 区间 ±0.2s；`muted` 场景能取到音轨；采集后位置与播放态恢复；后台/无音轨/超时静默降级并可补录；单卡 ≤200KB；Glide 卡片内直接播放，不跳转；30 天过期可清除。
10. 隐私政策覆盖四类数据（字幕文本、API Key、缓存/设置、桥数据）；商店素材齐备；Edge 审核通过。
11. 成本：v1.0 无服务器；月固定支出 ≤¥10（域名摊销；不含可选代理/签名）。

---

## 10. 风险与假设

### 10.1 假设

- 用户愿意登录 B 站以获得稳定字幕；扩展只用现有会话，不索取、不存储凭据。
- 首发免费、无账号体系；付费仅预留接口。
- 首发只保证 Chrome/Edge；Firefox、番剧、直播、Whisper 为后续。
- `SubJump` 为占位名，可替换，但须保持中性、不含第三方商标。
- Glide 侧改动由 Glide 仓库单独排期，本方案只定义契约与端点。
- 整句原声默认保留 30 天、仅本机；用户可关闭；收藏时接受句子长度的静音回放等待。

### 10.2 风险

| 风险 | 等级 | 缓解 |
|---|---|---|
| YouTube 接口/PoT 变更 | 高 | provider 策略化 + 降级链 + 快速发版；不承诺永久可用 |
| B 站风控/登录门控收紧 | 高 | 签名 + 匿名旁路 + 明确提示 + 限频；412 不重试 |
| Google 非官方端点限流 | 中高 | 缓存 + 降并发 + 熔断；推荐内置 Translator |
| 翻译供应商 CORS/条款 | 中 | background 代发 + 按需 host；UI 标注条款风险 |
| 商标/权限致商店拒审 | 中 | 中性名 + 最小权限 + 可复现审核步骤 + 归属声明 |
| 平台 ToS/法务 | 中 | 只读当前页、不导出字幕全文、不绕过限制；原声仅本机 + 过期 |
| 原声版权争议 | 中 | 整句、仅本机、不导出、30 天过期、可关；TTS 兜底 |
| 采集静音/后台失效 | 中 | `volume=0.00001` + M5.5 spike；无音轨降级 TTS |
| 采集打断播放 | 中 | 快照/恢复 `t0` 与播放态；显示进度；可 abort |
| 侧栏挂载点随改版失效 | 中 | fail-open 回退 overlay + E2E 快照 |
| 自定义 API 泄露 Key | 中 | 仅本地、掩码、日志脱敏 |
| 同时维护两个产品 | 高 | MVP 独立、桥后置、退出条件；Glide 保持主线 |
| 桥被 CSRF/端口冲突 | 中 | 固定 ID + Origin + 自定义头；端口顺延 + 明确文案 |
| Glide schema 迁移破坏书卡 | 中 | 只加列/表、可空、v11 迁移脚本 + 备份测试 |
| Firefox MV3 差异 | 中 | 后置，单独构建 |

---

## 11. 参考资料

### YouTube
- [Why your YouTube transcript scraper started returning empty strings（PoToken）](https://dev.to/jamhimself/why-your-youtube-transcript-scraper-started-returning-empty-strings-and-how-to-fix-it-in-2026-20ed)
- [asbplayer PR #978：POT-gated caption URLs](https://github.com/asbplayer/asbplayer/pull/978)
- [youtube-transcript-api issue #429](https://github.com/jdepoix/youtube-transcript-api/issues/429)
- [YouTube 官方键盘快捷键](https://support.google.com/youtube/answer/7631406)

### B 站
- [bilibili-API-collect 镜像（WBI / player 字段）](https://github.com/pskdje/bilibili-API-collect/blob/master/docs/misc/sign/wbi.md)
- [ymt200120/bili-subtitle PROTOCOL（签名、匿名 dm/view、Protobuf、资源捕获）](https://github.com/ymt200120/bili-subtitle/blob/main/docs/PROTOCOL.md)
- [IndieKKY/bilibili-subtitle](https://github.com/IndieKKY/bilibili-subtitle)
- [bilibili-distill：2025 起字幕列表登录态可见](https://pypi.org/project/bilibili-distill/0.2.0/)

### 同类产品
- [Language Reactor 帮助：快捷键与长按预览](https://www.languagereactor.com/help/tips)
- [Trancy Manual：Keyboard shortcuts](https://manual.trancy.org/en/get-started/use-extension/keyboard-shortcuts)
- [asbplayer](https://github.com/asbplayer/asbplayer)

### 工程栈
- [WXT 文档](https://wxt.dev/guide/installation.html)
- [WXT Content Scripts（Shadow Root UI / MAIN world）](https://wxt.dev/guide/essentials/content-scripts.html)
- [Chrome MV3 Service Worker 生命周期](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)

### 上架与合规
- [Chrome 开发者注册](https://developer.chrome.com/docs/webstore/register)
- [Privacy practices 表单](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
- [审核流程与时长](https://developer.chrome.com/docs/webstore/review-process)
- [2026 审核与发布限额更新](https://developer.chrome.com/blog/cws-review-updates-2026)
- [Chrome 品牌指南](https://developer.chrome.com/docs/webstore/branding)
- [Edge 扩展发布](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)
- [Firefox 签名与分发](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)
- [YouTube Terms of Service](https://www.youtube.com/t/terms)
- [哔哩哔哩用户使用协议](https://www.bilibili.com/protocal/licence.html)
- [hiQ v. LinkedIn 第九巡回判决](https://cdn.ca9.uscourts.gov/datastore/opinions/2022/04/18/17-16783.pdf)

### 成本
- [Cloudflare Workers 定价](https://developers.cloudflare.com/workers/platform/pricing/)
- [Cloudflare R2 定价](https://developers.cloudflare.com/r2/pricing/)
- [Supabase Pro 定价](https://supabase.com/kb/faqs/platform/database-only-cost)
- [阿里云轻量应用服务器价格](https://developer.aliyun.com/article/1794231)
- [Windows 代码签名选项（Azure Artifact Signing ≈$10/月）](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- [ExtensionPay 定价（5% + Stripe）](https://extensionpay.com/)
- [Paddle 定价（5% + $0.50）](https://www.paddle.com/pricing)
- [GitHub Pages 限制（100GB/月软限）](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

### 采集
- [MDN：HTMLMediaElement.captureStream](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/captureStream)
- [muted 导致 captureStream 无音轨的规避（volume≈0）](https://www.volcengine.com/article/51894)
- [Canvas 跨域污染](https://developer.mozilla.org/en-US/docs/Web/HTML/CORS_enabled_image)

---

## 12. 附录：决策记录与待确认项

### 12.1 决策记录（ADR 摘要）

| 编号 | 决策 | 理由 |
|---|---|---|
| ADR-0001 | 栈：WXT + React 19 + TS + Vitest + Playwright | asbplayer 已验证；Plasmo 停更；WXT 支持 MV3 + MAIN world + 多浏览器 |
| ADR-0002 | 抓取：MAIN world + 播放器运行时 URL + 降级链 | 静态 `baseUrl` 已不可用；PoToken 只在运行时 URL 里 |
| ADR-0003 | 翻译：引擎抽象 + background 代发 + 默认 Google | 绕 CORS、统一队列/缓存；内置 Translator 作隐私优先选项 |
| ADR-0004 | 生态：本地桥 + 文件契约，不做插件 SDK | 单人维护；1+1 的数据闭环优于平台化 |
| ADR-0005 | 原声：整句 replay-record + `volume=0.00001` + TTS 兜底 | `captureStream` 无法事后截取；`muted` 会丢音轨 |
| ADR-0006 | 成本：v1 零服务器，按触发条件再上 | 字幕/翻译都在客户端；桥走回环 |
| ADR-0007 | 复习不跳转，卡片自包含 | 跳转破坏 FSRS 沉浸流；内嵌站点与本地优先哲学冲突 |

### 12.2 待确认项（按默认执行，不阻塞开工）

| # | 问题 | 默认 |
|---|---|---|
| 1 | 界面语言 | 中文优先 + 英文 |
| 2 | 是否收费 | 首发免费 |
| 3 | 首发渠道 | Edge 优先、Chrome 次之 |
| 4 | 产品名 | 暂定 `SubJump` |
| 5 | 原声默认 | 开启 + 首次说明 + 30 天过期；可改关闭 |
| 6 | 域名 | 先不买，用 `github.io` |
| 7 | 生态桥启动 | v1.0 后按「连续 4 周、每周 ≥3 天」退出条件 |

---

> 本文档是当前唯一的方案基准。调研原始记录（4 路报告全文、来源清单、未证实标注）在开发启动时补充到 `docs/research/`。
