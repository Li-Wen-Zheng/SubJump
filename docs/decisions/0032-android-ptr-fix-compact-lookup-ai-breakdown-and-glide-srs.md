# 0032 - Android 主页下拉刷新修复、重播键顺移、紧凑查词与 Glide 风格逐词拆解/复习系统

- 日期：2027-01-02
- 版本：Android 0.3.7（13），arm64-v8a
- 关联：[0030 主页与动效](0030-android-tablet-home-navigation-and-motion.md)、[0031 横竖屏字号与播放栏](0031-android-orientation-sizes-and-refresh-rate.md)
- 范围：仅 `android/`（原生 Kotlin UI、SRS 调度、SQLite 词库升级、AI 客户端、内置网页桥与 JVM 单元测试），不改动 Chrome / Edge 扩展及公共包。

## 1. 问题提出

用户针对 Android 平板端提出 7 项具体问题与改造需求：
1. 主页下拉视频列表不刷新，且界面顶部的圆形刷新箭头会卡在视频卡片上方不消失。
2. 横屏底栏的「重播」按钮仍在「上一句」与「播放」之间，需移到「下一句」右侧（与竖屏一致）。
3. 查单词弹窗过宽过笨重，遮挡视频且不利于平板单手/触控笔操作；需参考 `E:\Glide` 的查词卡片设计改造。
4. 原「AI 拆解本句词组与固定搭配」体验单一，需改为参考 `E:\Glide` 的逐词拆解与统一精讲格式。
5. 用户已关闭系统帧率浮层，设置页（及主页/复习页）返回按钮无需再向左避让帧率区域。
6. 颜色主题数量过多（6 套），精简保留 3 套即可。
7. 复习逻辑参考 `E:\Glide` 的两步确认、每日通关分数线与 FSRS 调度体系。

## 2. 初始假设与备选方案

- **主页刷新箭头卡死**：最初怀疑是 GeckoView 原生组件或 YouTube 网页自带的下拉组件。检查 GeckoView AAR 与 `omni.ja` 确认其不包含刷新圆标资源；真机复现并抓 `uiautomator dump` 定位到卡死元素为 YouTube 网页 DOM 节点 `#refresh`（子节点 `#icon`）。原因是在 GeckoView APZ 下，无阻止默认行为的顶部下拉会触发 `touchcancel`，导致 YouTube 的 `#refresh` 丢失 `touchend`、既不刷新又永久僵在屏幕上。
  - 备选方案 A：仅用 CSS 隐藏 `#refresh`，不提供下拉刷新。缺点：用户习惯下拉刷新列表。
  - 备选方案 B（采用）：CSS 彻底隐藏 YouTube 缺陷节点 `#refresh` 与 `overscroll-behavior-y: none`，同时在 `android/bridge/src/index.ts` 实现仅在首页顶栏 `scrollY <= 2` 时动态挂载 `passive: false` 的轻量化自研下拉刷新（松手通过原生 `reloadPage()` 刷新，且带 1.8s 兜底自动收起，正常滚动时零监听、保持 120Hz APZ）。
- **查词与 AI 拆解**：参考 `E:\Glide` 的 `DictPanel.tsx`、`AiPanel.tsx`、`AiMarkdownView.tsx`、`prompt.ts` 与 `terms.ts`，摒弃居中 600dp 大弹窗，改为贴靠字幕侧边浮动的紧凑卡片（查词 348dp / 展开内嵌 AI 时 388dp，整句精读 420dp），离线 SubDict 0ms 响应，底部提供「加入复习」「问 AI」「循环」一键单手操作，整句拆解统一采用 Glide `explain.v6` 逐词拆解 + `explain.backbone.v1` 拆分主干模板，并在 Markdown 列表项中自动解析英文词条挂载「查词 / + 复习」。
- **颜色主题**：在 6 套主题中收敛保留 3 套代表性配色——`OBSIDIAN`（石墨，默认暖暗）、`OCEAN`（深海，冷暗）、`PAPER`（暖纸，护眼浅色），旧持久化值（`amber`/`violet`→`OBSIDIAN`，`emerald`→`PAPER`）自动兼容迁移。
- **复习系统**：完整移植 Glide `core/srs/` 核心机制（`grade.ts` 6 条客观评分映射 + 每日 5 分通关线、`schedule.ts` FSRS 稳定度/难度曲线 + 自动毕业 + 撤销快照、`queue.ts` 15 分钟/90 张预算不加班 + 5 种排序）与 `Card.tsx` 两步确认流程（先判「不认识 / 认识」→ 展开句中释义与整句翻译 → 280ms 防误触后选「选错了 / 下一个词」）。

## 3. 排查与研究过程

1. 核对 `E:\Glide\docs\15-复习系统设计.md`、`src/core/ai/prompt.ts`、`src/core/ai/terms.ts`、`src/core/srs/{grade,schedule,queue}.ts`、`src/renderer/src/components/{DictPanel,AiPanel,AiMarkdownView}.tsx` 与 `src/renderer/src/pages/Review.tsx`、`components/review/Card.tsx`。
2. 审查 Android 端 `HomeAppShell.kt`、`ControlDock.kt`、`InspectorDialog.kt`、`SettingsScreen.kt`、`ReviewScreen.kt`、`Theme.kt`、`Models.kt`、`SettingsStore.kt`、`VocabDatabase.kt`、`AiApiClient.kt`、`SubJumpViewModel.kt`、`MainActivity.kt` 及 `android/bridge/src/index.ts`。
3. 首轮真机安装（OPD2501，2800×1980）验证时捕获两个关键细节并立即修复：
   - Compose 中 `Modifier.fillMaxWidth().widthIn(max = ...)` 会让 `fillMaxWidth` 抢占最小宽度约束导致查词/AI 卡片仍撑满全屏；调换为 `Modifier.widthIn(max = ...).fillMaxWidth()` 后卡片精准贴靠字幕侧浮动。
   - 首轮用 `passive: true` 拦截下拉仍被 GeckoView APZ 抢走并下发 `touchcancel`，通过 `uiautomator dump` 确认残留圆标为 YouTube DOM `#refresh`，改为隐藏 `#refresh` 并在 `scrollY <= 2` 时按需动态绑定 `passive: false` `touchmove` 后彻底消除残留并正常触发刷新。

## 4. 最终方案

- **主页下拉刷新**：
  - [index.ts](file:///E:/SubJump/android/bridge/src/index.ts)：设置 `overscroll-behavior-y: none !important`，隐藏 YouTube `#refresh` 及 pull-to-refresh 节点；在非 `/watch` 页面且 `scrollY <= 2` 时动态绑定下拉手势，渲染主题配色同步的 `#subjump-ptr-indicator`，松手越过阈值触发 `pullRefresh` 事件并在取消/滚动/超时时保证复位隐藏。
  - [SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)：处理 `pullRefresh` 调用 `reloadWebPage()`。
- **播放控制栏与帧率留白清理**：
  - [ControlDock.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)：横屏播放控制区顺序调整为 `上一句 | 播放/暂停 | 下一句 | 重播`。
  - [SettingsScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)、[ReviewScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt)、[HomeAppShell.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt)：移除为帧率浮层预留的 `74.dp` / `56.dp` / `54.dp` 顶部左侧偏移。
- **精简三套颜色主题**：
  - [Models.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/model/Models.kt)、[Theme.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/theme/Theme.kt)、[SettingsScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)：保留 `OBSIDIAN`（石墨）、`OCEAN`（深海）、`PAPER`（暖纸）三套，兼容旧主题码迁移，设置页单行三卡并排展示。
- **紧凑查词浮窗与统一 AI 逐词拆解**：
  - 新增 [AiMarkdownTerms.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/AiMarkdownTerms.kt) 移植 Glide 词条与简明释义解析。
  - [AiApiClient.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/network/AiApiClient.kt)：接入 Glide `EXPLAIN_SYSTEM_PROMPT`（翻译 → 结构分析 → 分句逐层逐词拆解 → 整体结构）、`BACKBONE_SYSTEM_PROMPT`（拆分主干）与 `WORD_SYSTEM_PROMPT`（AI 此处意思），同时支持 OpenAI 兼容与 Gemini 原生 `systemInstruction`。
  - [InspectorDialog.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/InspectorDialog.kt)、[SubtitlePanel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)、[SubJumpViewModel.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt)、[MainActivity.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：重做为贴靠字幕侧的紧凑浮窗（查词 348dp / 拆解 420dp），支持「我的释义」置顶、按词性分组义项、内嵌「问 AI（此处意思）」、提示词结果 LRU 缓存、AI 列表项直接「查词 / + 复习」及层级返回栈，字幕卡按钮改为「逐词拆」。
- **Glide 风格复习系统**：
  - 新增 [GlideSrsScheduler.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/GlideSrsScheduler.kt)，实现客观评分映射、每日 5 分通关线、未过线同轮重插（间隔 2/4/6）、FSRS 长期调度、自动毕业与 15 分钟预算组装。
  - [VocabDatabase.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/VocabDatabase.kt)：数据库无损升级 v1 → v2，新增 `srs_state`、`stability`、`difficulty`、`mastered`、`daily_score`、`daily_date`、`last_review_at` 列，并兼容旧版 JSON 导入导出。
  - [SettingsStore.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt) 与 [ReviewScreen.kt](file:///E:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt)：支持两步确认卡片、今日分数徽标、280ms 防误触保护、撤销上一张、手动已掌握/恢复复习、5 种出词排序与 3 档新卡自动读音。

## 5. 验证结果

- `npm.cmd run android:bridge` 与 `tsc -p android/bridge/tsconfig.json --noEmit` 通过，生成 `subjump-bridge.js`（86.2 KB）。
- `.\gradlew.bat testDebugUnitTest` 全部通过，含新增的 `GlideSrsSchedulerTest`、`AiMarkdownTermsTest` 及更新后的 `HomeShellTest`、`SubJumpViewModelHelpersTest`。
- `.\gradlew.bat assembleRelease -Pabi=arm64-v8a`（R8 混淆与 LintVital）构建成功，版本号 `0.3.7 (13)`。
- 真机（OPD2501，2800×1980）安装覆盖验收：
  - 主页顶部下拉后不再残留 `#refresh` 刷新圆标并正常触发刷新。
  - 横屏底栏顺序为 `上一句 | 播放/暂停 | 下一句 | 重播`。
  - 设置页与复习页返回键紧贴左边缘，设置页仅显示 石墨 / 深海 / 暖纸 3 套主题。
  - 查词浮窗与 AI 精读（逐词拆解 / 拆分主干）贴靠字幕侧紧凑呈现，AI 列表词条可一键查词或加入复习。
  - 复习页实测新词两步确认（「不认识 / 认识」→ 展开释义与翻译 →「选错了 / 下一个词」）、今日分数 1/5 递增及顶部撤销/已掌握按钮均工作正常；测试临时词条验收后已清理。
- `git status` 确认未修改任何浏览器扩展（`packages/*`、`extension/*`）文件。

## 6. 经验与后续风险

- Compose 布局中 `Modifier.widthIn(max = ...)` 必须置于 `Modifier.fillMaxWidth()` 之前，否则最大宽度限制会被前置的填满最小宽度约束吞掉。
- GeckoView 在移动视口模式下开启 APZ 滚动合成，若网页侧下拉刷新使用 `passive: true`，APZ 会接管手势并发送 `touchcancel`，这是 YouTube 原生 `#refresh` 卡死的根因；后续若 YouTube 更改该节点 ID，需同步维护隐藏选择器。
- AI 逐词拆解当前为整段返回后渲染（带本地会话 LRU 缓存），如后续希望进一步降低首字等待体感，可在 `AiApiClient` 增量接入 SSE 流式输出。
