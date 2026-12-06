# ADR-0005：整句原声用 replay-record + 极小音量

- 状态：已采纳
- 日期：2026-12-05
- 相关：方案 5.8 / 里程碑 M5.5

## 背景

`HTMLMediaElement.captureStream()` 只能取实时流，无法事后截取已经播过的音频；`video.muted = true` 时音轨可能被移除，导致录到静音。

## 决策

- 收藏时短暂静音回放：区间 `cue.start-0.2 ~ cue.end+0.2`，32kbps Opus，单卡上限 200KB。
- 回放期间 `muted = false`、`volume = 0.00001`；录音结束后恢复 `volume/muted/currentTime/播放态`。
- 快照/恢复播放现场；导航、切 P、用户取消时通过 `AbortController` 中止。
- 失败/无音轨/DRM/超时 → 卡片照常保存为文本，标记缺原声并提示补录。
- 帧图在句首 +0.5s 用 canvas 截取（640 宽，JPEG 0.7），跨域污染则跳过。
- 原声仅本机、默认 30 天过期、随收藏一键清除；`.glide.json` 导出时才内联。

## M5.5 spike 记录（2026-12-05，Edge 158 headless，B 站真实视频）

- **发现并修复**：`video.captureStream()` 返回视频 + 音频轨；把混合流直接交给 `audio/webm` 的 `MediaRecorder` 会报 “error starting the MediaRecorder”。改为 `new MediaStream(captureStream().getAudioTracks())` 后正常。
- 正常路径：约 2.3s 句子录到 7.9KB Opus；帧图 25.5KB JPEG；收藏后播放位置恢复到 5.58s 且保持暂停态。
- 导出：`.glide.json` 的 `glide.import/v1` 校验通过，clip/thumb 均内联，文件名为 `subjump-bilibili-<BV>-<date>.glide.json`。
- 采集期间页面 `play/pause/seeking` 事件被控制器忽略，结束后重新武装自动暂停。

## 仍需实测

- DRM 视频无音轨、后台标签页、`muted` 场景、超长句 >200KB、用户中途取消、站点切 P。
- 采集时用户手动暂停/恢复竞态；不同浏览器（Chrome/Edge 非 headless）的编码器差异。
