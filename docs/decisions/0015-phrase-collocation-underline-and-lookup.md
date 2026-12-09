# 0015 · 词组与固定搭配下划线标注及悬停直查

- **日期**：2026-12-09
- **状态**：已实现并验证
- **关联仓库**：`E:\SubDict`（词库与匹配原语）、`E:\SubJump`（扩展 UI、设置与通信）

---

## 1. 问题提出

在英文视频字幕学习场景中，大量短语动词（如 `take on`、`go through`、`look forward to`）、固定搭配（如 `in front of`、`on the other hand`）与日常复合词（如 `boarding pass`、`carry-on`）如果只按单个英文单词切分和查词，学习者既难以一眼识别词组边界，悬停单个词也无法直接看到词组的完整语义。

需要在视频字幕层、侧栏字幕列表及离线视频库中支持：
1. 自动在词组/固定搭配与日常复合词下方绘制下划线提示；
2. 鼠标悬停到词组任意词时，直接弹出词组释义卡片（并允许一键切换查看当前单个单词）；
3. 支持词形变化匹配（如 `took on` 命中 `take on`，`boarding passes` 命中 `boarding pass`）；
4. 在快捷设置与完整设置页中提供独立开关（`phraseUnderlineEnabled`）。

---

## 2. 初始假设与备选方案

- **方案 A（仅复用 SubDict 现有 `2,407` 条双词动词短语）**：无需增补词库，但缺少 3 词及以上固定搭配（如 `look forward to`、`on the other side`）以及日常复合名词（如 `boarding pass`、`carry-on`）。
- **方案 B（在 SubDict 中构建精选词组清单 + 自动提取洁净短语动词，供前端轻量索引）**：在 `E:\SubDict\data\phrases_curated.json` 维护高频短语动词、3~4 词固定搭配与日常复合词，在 `build-dict.mjs` 中与 `dict_v0.4.1.db` 内洁净双词短语动词合并（共 `2,275` 条），导出至 `dict_v0.4.1.json.gz` 的 `p` 字段；前端通过 `subjump:dict-phrases` 拉取一次并缓存为 `PhraseMatcher`。
- **方案 C（引入本地 NLP 句法/词性库或在线大模型）**：可降低同形误报，但体积、延迟和成本过高，不适合离线纯本地即时渲染。

最终采用 **方案 B**，兼顾准确率、体积（`dict_v0.4.1.json.gz` 仅 `2.95 MB`）与纯离线零延迟体验。

---

## 3. 排查与研究过程

1. 检查 `E:\SubDict\data\dict_v0.4.1.db`：`91,429` 个词条中已有 `29,251` 个双词词条（其中 `pos="v"` 占 `2,407` 条，`pos="n"` 占 `26,380` 条），但名词词条混杂大量冷门专名/医学词汇，且 `dict_form` 中带空格的变形映射为 `0` 条，同时缺少 3 词及以上搭配。
2. 检查 `extension/src/ui/DictHoverCard.tsx`：当前句渲染使用 `CueWord[]` 逐词时间轴高亮（`is-active` / `is-past` / `is-upcoming`），若合并 DOM 节点会破坏逐词同步高亮，因此需保留单 `CueWord` span 结构，并通过相邻词和内部空格附加 `.sj-dict-phrase` / `.sj-dict-phrase-gap` 实现连续虚线下划线。

---

## 4. 最终方案

1. **SubDict 词库与匹配原语（`E:\SubDict`）**：
   - 新增 `data/phrases_curated.json`，补充高频短语动词、3~4 词固定搭配与日常复合名词及中文释义（新增 `phr -> 短语` 词性标签）。
   - 更新 `scripts/build-dict.mjs`，合并 `dict_v0.4.1.db` 中洁净双词短语动词（`1,956` 条）与精选清单，输出 `p` 索引字段（总计 `2,275` 条）及 `91,610` 个主词条。
   - 在 `src/dict.ts` 中新增不规则动词词形表 `IRREGULAR_VERB_LEMMAS`、多词查询词形回退（支持 `took on` / `looking forward to` / `boarding passes`），以及贪心最长匹配器 `createPhraseMatcher` 与 `matchPhrasesInTokens`。
2. **后台与前端桥接（`E:\SubJump`）**：
   - 在 `extension/src/shared/protocol.ts`、`extension/src/dict/service.ts`、`extension/src/entrypoints/background.ts` 与 `extension/src/dict/client.ts` 中新增 `subjump:dict-phrases` 通道与客户端缓存 `getPhraseMatcherClient`。
3. **UI 下划线、悬停查词与设置开关**：
   - 在 `extension/src/ui/DictHoverCard.tsx` 与 `extension/src/ui/dict-styles.ts` 中，为 `InteractiveCueWords` 的双路径（`CueWord[]` 与 `tokenizeSubtitleText`）接入词组匹配与连续虚线下划线样式；悬停词组时直接查词组释义，并在 `DictHoverCard` 顶部提供 `单词 <word>` 一键切换按钮。
   - 新增 `phraseUnderlineEnabled` 设置项（默认开启），同步至 `storage/settings.ts`、`ui/state.ts`、`ui/actions.ts`、`content/controller.ts`、`ui/Overlay.tsx`、`ui/App.tsx`、`ui/SettingsPopover.tsx`、`entrypoints/options/App.tsx` 与 `entrypoints/library/LibraryPlayer.tsx`。

---

## 5. 验证结果

- `E:\SubDict`：`npm.cmd run dict:build` 成功生成 `91,610` 词条与 `2,275` 词组索引；`npm.cmd run typecheck` 与 `npm.cmd run test`（9/9 tests）全部通过。
- `E:\SubJump`：`npm.cmd run compile`（`typecheck`、`vitest run` 11 个测试文件共 92 个用例、`wxt build`）全部通过。
- `E:\SubJump`：`npm.cmd run zip` 成功生成发布包并更新解压目录 `E:\SubJump\release\subjump-0.2.1-chrome`。

---

## 6. 经验与后续风险

1. **同形误报边界**：纯词表匹配无法区分语法结构，例如 `take on the plane`（把某物带上飞机）在字面相邻时也会命中 `take on`；后续如需进一步降噪，可考虑在局部窗口加入简单冠词/介词启发式或基于本地轻量 POS 规则过滤。
2. **可分离短语动词**：当前仅支持连续相邻词匹配（含 `carry-on` 连字符形式），暂未支持 `put it on` 等中间插入代词的分离结构。
