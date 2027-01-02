# 0025 · Android 平板端路线 C 升级：原生主页应用外壳、SQLite 词典与翻译缓存、启动与渲染深度优化及双向可拖拽分栏（v0.3.0）

- **日期**：2026-12-31
- **状态**：已实施并真机实测验证（OPPO Pad Air 5 / `OPD2501` / Android 16 / `v0.3.0` `versionCode=6`）
- **关联记录**：[0024-android-tablet-video-offset-and-single-tap-jump-fix.md](./0024-android-tablet-video-offset-and-single-tap-jump-fix.md)
- **影响范围**：`android/app/*`、`android/bridge/src/index.ts`（未修改 `packages/*` 或 `extension/*`）

---

## 1. 问题提出

在完成 `v0.2.3` 的视频居中与字幕单击跳转修复后，对整机性能、内存、启动耗时与大屏交互进行全面审计并结合用户反馈，识别出五大可显著提升体感的优化方向：

1. **内存占用与冷启动 GC 偏高**：实测主进程 `Dalvik Heap` 达 `37.3 MB`（`Java Heap PSS 38.47 MB`），主因是 `SubDictEngine` 每次冷启动全量解压 `3.1 MB` gzip 词典并构建两个 65K 容量 `HashMap` 常驻堆内存。
2. **启动体感慢于原生 App**：退出返回键直接 `destroy()` 销毁 `GeckoSession`；`GeckoRuntime` 直到 `Activity.onCreate()` 才创建；首页骨架屏依赖 `850ms` 定时轮询和 `280ms` 额外延迟才撤除；翻译结果仅内存缓存，重开视频需重新请求。
3. **120Hz 渲染与高频通道冗余开销**：`CueCard` 切句动画在 Composition 阶段读取 `activeProgress`/`depthAlpha` 导致可见卡片每帧重组；30Hz `wordProgress` 经过 `toString()` -> 切后台线程 `JSONObject(...)` 二次解析；视频字幕叠层默认 `frosted` 播放时每帧执行实时 `backdrop-filter: blur(8px)` 且切句存在 `offsetWidth` 强制同步回流。
4. **主页仍呈“网页布局”感**：YouTube 桌面网页顶栏、左侧窄边栏、悬停视频预览等元素割裂且拥挤，缺乏平板原生应用的导航结构与「继续上次学习」入口。
5. **大屏学习交互与控件手感可进一步增强**：横/竖屏分栏比例固定不可调；底部控制栏按钮在 1244dp 宽屏下偏小且靠左拥挤；查词弹窗关闭后不会自动恢复播放；缺少长按视频 2.0x 临时倍速；设置页竖屏强制双栏挤压。

---

## 2. 初始假设与备选方案

- **主页重构备选**：
  - 路线 A：纯原生 App 外壳（左导航栏 + 顶原生搜索 + 继续学习条）+ 深度净化网页画布。
  - 路线 B：100% 原生 Compose 首页卡片流 + 本地缓存 + 私有 YouTube JSON 解析（启动最快但接口维护风险高）。
  - **路线 C（用户选定）**：以原生 App 外壳 + 净化网页画布 + 冷热启动提速 + SQLite 词典/翻译持久化缓存作为稳健底座，同时将「继续学习」与导航结构原生化，兼顾零兼容风险与原生应用观感。
- **可拖拽分栏实现备选**：
  - 方案 1：拖拽每帧直接改 `Modifier.weight()` 实时重排 `GeckoView` —— 易触发 `SurfaceView` 高频重建闪烁。
  - **方案 2（采用）**：拖拽过程仅由 Compose 120Hz `SplitDragGuideOverlay` 渲染实时引导线与百分比胶囊，松手瞬间单帧提交最终比例并持久化，兼顾 120Hz 跟手度与零 `SurfaceView` 抖动。

---

## 3. 排查与研究过程

真机多轮实测中发现了 4 个仅在真实设备上暴露的关键工程问题并逐一闭环：

1. **GeckoView 多进程重复初始化崩溃**：在 `SubJumpApplication.onCreate()` 预热 `GeckoRuntime` 后，GeckoView 拉起的 `:tab*` / `:gpu` 子进程同样会实例化 `SubJumpApplication`，子进程误调 `GeckoRuntime.create()` 触发 `exit_self` 信号终止主进程。通过 `Application.getProcessName() == packageName` 严格限定仅主进程预热后彻底消除。
2. **首页 `#frosted-glass.with-chipbar` 遮挡首排视频封面上缘**：YouTube 桌面端 `#frosted-glass.with-chipbar` 高度为 `112px`（顶栏 56 + 分类条 56），将其移至 `top: 0` 后下半段覆盖了首排卡片顶部约 60px。改为在 `html.subjump-app-shell` 下直接隐藏 `#frosted-glass`，并将 `ytd-feed-filter-chip-bar-renderer #chips-wrapper` 设为 `52px` 粘性吸顶。
3. **从分栏视频页返回首页时视口残留 62% 宽度**：`GeckoSessionSettings.VIEWPORT_MODE_DESKTOP` 在 `GeckoView` 从 `1668px` 扩张回 `2631px` 时保留了旧缩放视口宽度。保持 `USER_AGENT_MODE_DESKTOP`（继续获取完整桌面版 YouTube），并将 `viewportMode` 切为 `VIEWPORT_MODE_MOBILE`（按平板真实 1:1 `dp` 宽动态回流），配合 `AndroidView(update = { view.requestLayout() })` 与 `OnLayoutChangeListener -> forceResize`，实现 Watch ↔ Home 毫秒级全宽回流。
4. **隐藏网页顶栏后 `a#logo.click()` 被 Gecko 忽略**：原先 `navigateHome()` 依赖点击 `ytd-masthead` 内的 `a#logo`，在 App 外壳隐藏 `ytd-masthead` 后点击失效导致白等 1 秒才走兜底重载。改为直接向 `ytd-app` 派发官方 SPA 路由事件 `yt-navigate`（携带 `FEwhat_to_watch` / `FEsubscriptions` / `FEhistory` / `VLWL` / `searchEndpoint`），并在 `html.subjump-app-shell` 下屏蔽过渡帧残留的 `ytd-watch-flexy`。

---

## 4. 最终方案

### 4.1 性能、内存与启动加速
- [SubDictEngine.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/SubDictEngine.kt)：新增本地 SQLite 数据库 `subdict_cache.db`（主键索引 `entries`/`forms`/`phrases`），首次按版本流式导入一次；后续冷启动仅加载轻量短语表（~2275 条），查词走主键索引 + 256 条 LRU 缓存，与单元测试共享 `SubDictData.lookupWith`。
- [TranslationCacheStore.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/TranslationCacheStore.kt)：新增 `subjump_translation_cache.db`（保留最近 60 个视频/音轨/断句桶），重开视频秒出双语。
- [SubJumpApplication.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/SubJumpApplication.kt) & [MainActivity.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：主进程预热 `GeckoRuntime`；根页面按返回键调用 `moveTaskToBack(true)` 保活会话。
- [YouTubeWebViewController.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt) & [SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)：GeckoView 原生端口消息直传 `JSONObject`，消除 30Hz `wordProgress` 二次序列化与调度器切换。
- [SubtitlePanel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)：`CueCard` 将 `activeProgress`/`depthAlpha`/`depthScale`/`pressScale` 全部下沉至 `drawBehind` 与 `graphicsLayer` 延迟读取，切句动画期间零多余重组。
- [index.ts](file:///E:/SubJump/android/bridge/src/index.ts)：引入一次性 `MutationObserver` 首卡即撤骨架屏；视频字幕切句改用 Web Animations API 去掉 `offsetWidth` 同步回流；`frosted` 仅在暂停态开启实时 `backdrop-filter: blur`，播放态改用轻量高光暗渐变；`document.hidden` 后台自动停表省电。

### 4.2 路线 C 原生主页应用外壳
- [HomeAppShell.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt)、[SubJumpIcons.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/SubJumpIcons.kt)、[SkeletonPlaceholders.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SkeletonPlaceholders.kt)：
  - 横屏提供 `74dp` 左侧极简导航栏（`SJ` / 发现 / 订阅 / 历史 / 稍后 / 复习角标 / 设置），竖屏切换底部导航栏；
  - 顶部居中原生搜索栏 + 后退/刷新 + 「账号」一键显隐网页原顶栏开关；
  - 首页同步渲染「继续学习」条（从 `SettingsStore` 同步读取上次视频标题与时间点，第 0 帧即可直达）；
  - 冷启动骨架仅覆盖内容画布区，原生壳体即时可交互；[content.js](file:///E:/SubJump/android/app/src/main/assets/subjump_ext/content.js) 与 [index.ts](file:///E:/SubJump/android/bridge/src/index.ts) 隐藏网页顶栏、窄边栏、悬停预览、Shorts 与广告。

### 4.3 交互与排版升级
- [SplitDragHandle.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt) & [SettingsStore.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt)：支持横屏（44%–76%）与竖屏（28%–64%）双向 `18dp` 热区拖拽调比例、120Hz 预览引导线与双击恢复默认，两套比例独立持久化。
- [index.ts](file:///E:/SubJump/android/bridge/src/index.ts)：视频画面长按 `380ms` 临时 2.0x 倍速播放并显示顶部速度胶囊，松手即恢复原倍速。
- [SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)：记录 `pausedByInspector`，关闭查词/拆搭配弹窗自动恢复播放（可在设置开关）。
- [ControlDock.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)：栏高放大至 `64dp`、图标 `17dp`、字号 `13–13.5sp`，宽屏（≥1060dp）自动启用左导航 / 中核心播放 / 右开关三段式对称布局，窄屏平滑回退横向滚动。
- [SettingsScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)：按 `maxWidth >= 720dp` 横/竖屏自适应双栏/单栏，新增查词自动续播开关与手势提示。

---

## 5. 验证结果

1. **静态检查与单元测试**：
   - `npx.cmd tsc -p E:\SubJump\android\bridge\tsconfig.json --noEmit` 与 `npm.cmd run android:bridge` 通过（`subjump-bridge.js` `69.3 KB`）。
   - `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a --no-daemon` 零警告通过（含 `SubDictEngineTest`、`Sm2SchedulerTest`、`AiApiClientParserTest`、`lintVitalRelease`、R8 混淆与 ART Profile）。
2. **OPPO Pad Air 5（`CUD6V495AU5X8DXO`）真机实测**：
   - **内存实测**：`Java Heap PSS` 由优化前 **`38.47 MB`** 降至 **`5.36–6.65 MB`**（下降约 **83%–86%**）；`Dalvik Heap Alloc` 仅 `4.96–5.99 MB`。
   - **启动实测**：冷启动首帧 `Activity TotalTime = 390–414 ms`，SQLite 词典热打开仅 **`74–84 ms`**；退后台后二次打开热启动仅 **`113–121 ms`** 秒开。
   - **UI 与全链路验证**：实机截屏逐像素核验通过——原生主页外壳（左导航 + 顶搜索 + 继续学习条 + 全宽 3 列卡片无顶部遮挡）、视频学习分栏（居中画面 + 放大三段式控栏 + 竖向拖拽手柄）、SQLite 点词查词（`giving` 秒出离线释义）、关闭查词自动续播、分栏点首页秒回全宽 3 列主页以及左侧导航切换「订阅」均正常，`logcat` 零崩溃与异常。

---

## 6. 经验与后续风险

- **多进程 `Application` 铁律**：凡集成 GeckoView（或任何多进程 SDK）的 Android 应用，在 `Application.onCreate()` 执行单进程初始化前必须校验 `getProcessName() == packageName`。
- **YouTube SPA 路由演进风险**：`yt-navigate` 事件的 `browseId`（`FEwhat_to_watch` / `FEsubscriptions` / `FEhistory` / `VLWL`）若未来随 YouTube 前端改版失效，现有 `260–300ms` 超时后会自动兜底 `session.loadUri(...)`，不会导致导航卡死。
- **后续演进路径**：当前路线 C 已将原生导航壳、搜索栏与继续学习入口解耦落地；若后续希望实现“冷启动 0.3 秒直接展示离线缓存首页卡片墙”，可在此底座上平滑升级为路线 B（原生卡片流 + 网页兜底）。
