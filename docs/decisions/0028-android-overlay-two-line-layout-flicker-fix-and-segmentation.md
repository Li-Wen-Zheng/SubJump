# 0028 — 安卓平板视频内字幕三行挤压、切句闪烁修复与智能断句深度优化

- **日期**：2027-01-02
- **范围**：`packages/core/src/cues.ts`、`packages/core/test/cues.test.ts`、`android/bridge/src/index.ts`、`android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt`、`android/app/build.gradle.kts`（`v0.3.3` / `versionCode = 9`）
- **关联记录**：[0027-android-tablet-ui-motion-typography-themes-and-ergonomic-layout.md](0027-android-tablet-ui-motion-typography-themes-and-ergonomic-layout.md)

---

## 1. 问题提出

在 OPPO Pad Air 5 实机播放 YouTube 视频精听时，用户截屏反馈了三个直接影响阅读体验的问题：

1. **视频内双语字幕被挤成三行**：例如 62 字符的 `#3 "I started when I was at middle school and also at high school,"` 在宽屏分屏播放器中明明横向空间充裕，却只占中间 ~56% 宽度并被硬拆成三行（`I started when I was` / `at middle school and` / `also at high school,`）。
2. **切句时明显闪烁（先三行突然跳成两行）**：切换到下一条字幕的瞬间，字幕先以三行闪现，随后突然展开跳变为两行。
3. **断句出现残缺与孤儿尾词**：例如 `#5` 为 `"I learned English when I was at university, but it wasn't because of the"`，而 `#6` 仅剩孤零零一个单词 `"university."`，既破坏语义完整度又导致机器翻译失真。

---

## 2. 初始假设与备选方案

### 初始假设
- 视频内三行与切句闪烁可能源于 `max-width` 过窄、GeckoView 下 `text-wrap: balance` 的折行行为，以及旧字幕宽度缓存与异步重排的竞态。
- `"because of the" | "university."` 源于 `mergeBalancedCues` 在合并过程中直接按字符上限硬截断，未能先看完整句再全局均匀切分。

### 备选方案对比
- **视频字幕层方案 A（仅调小字号或去掉 shrink-wrap）**：虽能减少三行概率，但无法解决无 `width` 收缩时磨砂底框左右大块留白的问题，且长句在窄分屏仍可能折出三行。
- **视频字幕层方案 B（同步单帧自适应布局 + 保护性 `text-wrap: balance` + 去除 `scale` 入场失真，最终采用）**：切句同一帧内、在绘制和入场动画前同步清除旧 `width`、实测自然行数、必要时微调字号约束英文 `<= 2` 行、仅在不增加行数时启用 `text-wrap: balance`、带安全余量 shrink-wrap 并做行数回退复验。
- **断句算法方案 A（仅调大 `maxVisualLength`）**：治标不治本，更长的句段反而加剧三行挤压，且照样可能在新的阈值处截出孤儿尾词。
- **断句算法方案 B（两阶段语义均衡断句 + 原始片段时间戳锚定，最终采用）**：第一阶段先合成为完整语义句（并记录原始片段字符偏移与起止时间锚点），第二阶段按子句标点 → 词间真实语音气口（`>= 0.22s`）→ 连词边界做全局均匀切分，对冠词/介词/助动词等向后黏着词施加重罚并禁止砍出单字孤儿尾。

---

## 3. 排查与研究过程

通过 `adb shell screencap` 抓取用户正在观看的视频画面并结合 `android/bridge/src/index.ts` 与 `packages/core/src/cues.ts` 逐行核对，定位到全部根因：

1. **切句“先三行、闪一下变两行”的直接元凶**：
   - `fitOverlayWidth()` 给上一句字幕设置了内联 `style.setProperty('width', 'xxxpx', 'important')`。
   - `updatePlayerOverlay()` 切到新句时未先清除旧 `width`，直接写入新文本并把 `fitOverlayWidth()` 推迟到下一帧 `requestAnimationFrame`，导致第 1 帧新句被死锁在上一句的窄框内挤成三行，第 2 帧清除 `width` 后突然跳回两行。
2. **静止后仍被死锁成三行的连环套**：
   - 入场动画 `overlayInnerEl.animate` 使用了 `scale(0.97) -> scale(1)`；下一帧 `fitOverlayWidth()` 通过 `range.getClientRects()` 测得的宽度被 `scale(0.97)` 缩小了约 3%，锁死后的容器在动画恢复 `1.0` 时无法容纳两行而强行溢出第 3 行。
   - 静态 CSS 无条件开启 `text-wrap: balance !important` 且 `max-width: min(88%, 820px)`、`.sj-ov-word` 水平 `padding: 0 2px`，一旦折出第 3 行，`balance` 会把 60 字符均分成 `20+20+20` 三窄行并锁死在窄框中。
3. **`mergeBalancedCues` 断句截出孤儿尾词的根因**：
   - 原算法边合并边受 `maxVisualLength = 78` 截断：当原始字幕为 `"I learned English when I was at"` + `"university, but it wasn't because of the"`（72 字符）+ `"university."`（11 字符）时，前两条合并为 72 字符未达上限且逗号在句中未触发切分，遇第三条超 78 字符直接硬断，导致 `"because of the"` 与 `"university."` 分家。
4. **实机复测额外发现的隐藏问题（翻译缓存错位）**：
   - 升级断句后同一视频从 115 句变为 117 句，但 `SubJumpViewModel.translationCacheKey` 未包含字幕内容指纹，导致 SQLite 命中旧版本的 `#5/#6` 译文并张冠李戴地显示在重新断句后的英文下。

---

## 4. 最终方案

1. **核心断句引擎升级（`packages/core/src/cues.ts`、`packages/core/test/cues.test.ts`）**：
   - 将 `mergeBalancedCues` 重构为两阶段流水线：第一阶段放宽至句级上限合并未完结句子（支持向后黏着词残尾跨轻停顿回补），并记录每段原始 `SourceSpan` 边界时间锚点；第二阶段在 `findBalancedSplitRanges` 中按 **子句标点 > 词级真实语音停顿气口（`>= 0.22s`）> 连词边界 > 普通词边界** 评分。
   - 引入 `DANGLING_HEAD_WORD_RE`（冠词/限定词/介词/助动词/连词后重罚 `+38`）、`SUBJECT_PRONOUN_RE`（主语代词后轻罚 `+16`）与拉丁文本至少保留 2 词的孤儿尾保护，默认 `maxVisualLength = 74`、`minClauseVisualLength = 22`。
   - `splitCueByRanges` 接入 `SourceSpan` 分段线性/精确边界时间戳还原，保证无词级时间戳的字幕切分后仍与原始时间轴零漂移对齐。
2. **视频内字幕层零闪烁两行自适应排版（`android/bridge/src/index.ts`）**：
   - 放宽 `#subjump-player-overlay` 的 `max-width` 至 `min(94%, 900px)`，优化内边距与行高（`line-height: 1.34`、`gap: 4px`），精简 `.sj-ov-word` 水平占位（`padding: 0 1.5px`）并去除静态无条件 `text-wrap: balance`。
   - 移除入场动画的 `scale(0.97)`，改为纯位移渐现 `translate3d(0, 4px, 0)` + `opacity`（`150ms`），彻底消除动画对几何测量的缩放失真。
   - 新增同步 `layoutOverlaySync()` 与基于纵轴中点聚类的 `measureOverlayLines()`：在 `updatePlayerOverlay()` 更新文本后、入场动画与浏览器绘制之前同步清除旧 `width`，若英文超过 2 行则自动逐像素微调字号至舒适 2 行；仅在复测不增行时为 2 行字幕启用 `.is-balanced`；shrink-wrap 后再次复验行数，若意外增行立即回退 `width`。
3. **翻译缓存指纹防错位（`android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt`）**：
   - 在 `translationCacheKey` 中加入 FNV-1a 字幕文本指纹 `cueListFingerprint(cues)`（含句数与全量文本哈希），断句算法升级或轨道变更时自动失效旧索引缓存并重新对齐翻译。
4. **版本号与同步构建**：
   - 安卓版本号升级至 `0.3.3`（`versionCode = 9`）；因修改共享包 `packages/core`，同步运行桌面扩展 `compile` 与 `zip` 更新本地未打包目录。

---

## 5. 验证结果

- **核心与扩展测试/打包**：
  - `npx.cmd tsc -p E:\SubJump\android\bridge\tsconfig.json --noEmit` 通过；
  - `npm.cmd run android:bridge` 生成 `subjump-bridge.js`（`74.8 KB`）；
  - `npm.cmd run compile`：11 个测试文件、**98/98 测试全部通过**（含新增的 `"because of the | university."` 完整合句切分测试与词间语音气口断句测试）；
  - `npm.cmd run zip` 成功生成并刷新 `E:\SubJump\release\subjump-0.3.1-chrome`。
- **安卓测试、构建与 OPPO Pad Air 5 实机核验**：
  - `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a --no-daemon` 零警告 `BUILD SUCCESSFUL`；
  - `adb install -r` 安装 `v0.3.3` 成功；
  - 实机重开同一视频（`"Are English Classes at School a Waste of Time?"`）并截屏核验：
    - `#3` 在视频内稳稳排成均衡两行（`I started when I was at middle` / `school and also at high school,`），切句无三行闪跳；
    - `#5` / `#6` 精准断为 `"I learned English when I was at university,"` 与 `"but it wasn't because of the university."`，且中文译文重新对齐为 `"我大学的时候就学过英语"` 与 `"但这并不是因为大学。"`；
    - 120Hz 绿标常驻，`logcat` 中 `AndroidRuntime:E` / `DEBUG:F` 为空（零崩溃）。

---

## 6. 经验与后续风险

- **经验**：在测量 DOM 文本视觉折行宽度（`getClientRects()`）时，绝对不能在带有 `scale()` 变换的动画帧或延迟 rAF 中写回内联 `width`；所有基于几何测量的容器尺寸修正必须在绘制前同步完成并带行数不变性复验。
- **经验**：任何按 `cueIndex` 索引存储的持久化缓存（如译文缓存）都必须将字幕文本集合指纹纳入缓存键，否则断句策略优化后会复现难以察觉的旧译文错位。
- **后续风险**：极端超长无空格文本（如长 URL 或连续德语复合词）在极窄竖屏小窗下仍可能触达 `minEnSize` 下限并折至三行，这是可读性最小字号保护的预期兜底行为。
