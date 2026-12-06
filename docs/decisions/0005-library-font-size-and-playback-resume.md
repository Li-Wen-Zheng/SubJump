# 离线播放页字幕字号快捷调节与播放进度续播

- 状态：已解决
- 日期：2026-12-06
- 相关文件：
  - `extension/src/entrypoints/library/App.tsx`
  - `extension/src/storage/offline-videos.ts`
- 相关 ADR：无；相关决策：`docs/decisions/0003-library-fullscreen-split-layout.md`

## 问题提出

用户提供离线视频库播放页截图，并提出两点需求：

> 增加快捷字体大小调整（包括视频中的和右侧的）；增加这个本地视频播放的进度保存，下一次进入回从上次离开位置继续。

截图中红框标在右侧字幕栏顶部、`字幕跳句（5/152）` 标题与「译文」按钮之间的空白位置，说明字号入口应落在该区域。

现状问题：

- 播放页右侧字幕列表字号在 `LIBRARY_STYLES` 中写死为 `14px`，译文为 `12.5px`，与设置页的「侧栏字幕字号」无关联；
- 视频内字幕虽然读取了 `settings.overlayFontSize`，但播放页没有快捷入口，必须离开当前页进入插件设置才能调整；
- 离线视频播放完全无记忆，每次重新进入都从 `0:00` 开始，长视频学习体验差。

## 初始假设与备选方案

### 字号快捷调节

1. **在播放页内嵌两组完整滑杆**：占用高度大，右侧栏顶部空间有限，否决。
2. **把 `+ / −` 按钮直接铺在标题行**：视频与右侧各需一组，窄栏下会挤压「字幕跳句」标题，否决。
3. **复用设置页跳转**：仍要离开播放页，不符合「快捷」，否决。
4. **在标题行放一个 `Aa` 按钮，点击弹出小型字号面板**（最终采用）：入口位置与截图红框一致，弹层内提供「视频内字幕」「右侧字幕」两组 `− / 数值 / +` 步进按钮，一次点击即可生效。

### 播放进度保存

1. **在 `OfflineVideoRecord` 上增加 `lastPosition` 字段**：需要重写整条记录，而记录内包含全部字幕 cue，频繁保存会反复序列化大对象，否决。
2. **使用 localStorage**：与离线媒体数据（IndexedDB）分离，清理逻辑分散，且跨窗口同步语义不同，否决。
3. **复用 IndexedDB 的 `meta` 键值表，以 `progress:<id>` 为键单独保存进度**（最终采用）：结构轻、无需升级数据库版本，删除视频时可同事务清理。

## 排查与研究过程

1. 确认字号设置早已存在于 `Settings`：`overlayFontSize`（14–36）与 `sidebarFontSize`（12–24），网页内字幕面板已通过 `patchSettings` + 滑杆调整。本次只需给离线播放页补入口并让右侧列表真正读取该设置。
2. 检查 `offline-videos.ts`：`meta` 对象仓已用于保存导出文件夹句柄，是通用键值表，可直接存放进度对象，不需要修改 `DB_VERSION`。
3. 检查删除路径：`deleteOfflineVideo` 原事务只覆盖 `videos`、`chunks`，需要把 `meta` 一并纳入并在同一事务删除进度；`clearOfflineVideos`（设置页清空离线库）同样要清理 `progress:` 前缀键，但必须保留导出文件夹句柄。
4. 设计保存时机：
   - 播放中在 `requestAnimationFrame` 同步循环里按 4 秒节流写入；
   - `pause`（含句末自动暂停、悬停查词暂停）时立即写入；
   - `navigateTo`（返回列表 / 切换视频）、`popstate`、`pagehide`、`visibilitychange=hidden` 时冲刷；
   - 视频自然结束 `ended` 时清除进度。
5. 设计恢复时机与阈值：
   - 媒体加载时并行读取进度，存入 `resumeRef`；
   - `loadedmetadata` 后把 `video.currentTime`（及已就绪的音频轨）定位到上次位置；
   - 进度小于 3 秒时不恢复，避免刚点开就打断；
   - 距结尾不足 5 秒时清除进度并从 0 开始，避免「看完后下次直接停在片尾」。
6. 检查句末自动暂停状态机：恢复定位会触发 `seeking`，`AutoPause.onSeek` 会按新位置重新武装，不会一进入就误暂停。

## 最终方案

### 存储层（`extension/src/storage/offline-videos.ts`）

- 新增：

  ```ts
  export interface PlaybackProgress {
    position: number;
    duration: number;
    updatedAt: number;
  }

  savePlaybackProgress(id, position, duration)
  getPlaybackProgress(id)
  clearPlaybackProgress(id)
  ```

- 键名：`progress:<OfflineVideoRecord.id>`，存放在现有 `meta` 仓；写入前校验 `position` 为有限非负数。
- `deleteOfflineVideo`：事务范围增加 `META_STORE`，同事务删除对应进度键。
- `clearOfflineVideos`：清空 `videos` / `chunks` 后，只删除 `meta` 中 `progress:` 前缀的键，保留 `exportFolderHandle`。

### 播放页字号（`extension/src/entrypoints/library/App.tsx`）

- 右侧字幕栏增加 CSS 变量：

  ```tsx
  <aside
    className="lib-sidebar"
    style={{ '--lib-sb-font-size': `${settings.sidebarFontSize}px` } as CSSProperties}
  >
  ```

  `.lib-cue-text` 使用 `var(--lib-sb-font-size, 14px)`，译文使用 `calc(var(--lib-sb-font-size, 14px) * 0.86)`。
- 标题行右侧新增 `Aa` 按钮（位于「译文」左侧，即截图红框位置），点击展开 `.lib-font-pop` 浮层：
  - 「视频内字幕」：`−` / 当前 px / `+`，范围 14–36；
  - 「右侧字幕」：`−` / 当前 px / `+`，范围 12–24；
  - 支持点击浮层外部或 `Esc` 关闭。
- `adjustFontSize(target, delta)` 同步更新本地 `settings` 并调用 `patchSettings`，因此会与网页内字幕面板的字号设置双向共用。

### 播放进度（`App.tsx`）

- `saveProgress()`：读取当前 `video.currentTime` / `duration`，有效时写入 `savePlaybackProgress`；`currentTime < 1s` 或 metadata 未就绪时跳过，避免进入页面但未播放就覆盖旧进度。
- 加载媒体时并行调用 `getPlaybackProgress(selectedId)`，结果放入 `resumeRef`。
- `onLoadedMetadata`：满足阈值时执行 `video.currentTime = saved.position`，若音频轨已就绪同步 `audio.currentTime`，并提示「已从上次离开的 xx:xx 继续播放」。
- 播放中 RAF 循环每 4 秒节流保存；`onPause`、`navigateTo`、`popstate`、`pagehide`、`visibilitychange` 冲刷；`onEnded` 清除进度。
- 删除视频前先 `navigateTo(null)` 触发最后一次保存，随后 `deleteOfflineVideo` 在同一事务内删除记录与进度，避免残留。

## 验证结果

执行 `npm.cmd run lint`：零告警。

执行 `npm.cmd run compile`：

- 类型检查通过（core / contract / extension）；
- Vitest：9 个测试文件、85 个用例全部通过；
- WXT build 成功，`library` 入口正常产出。

执行 `npm.cmd run zip`：

- `release/subjump-0.1.0-chrome.zip`、`release/subjump-0.1.0-edge.zip` 生成成功；
- `release/subjump-0.1.0-chrome` 已重新解压为最新代码。

待用户在 Chrome 中刷新扩展后实测验收：
1. 点 `Aa` 分别调整视频内字幕与右侧列表字号，刷新页面后设置保留；
2. 播放到任意位置后返回列表 / 关闭页面，再次进入同一视频应从上次位置继续；
3. 视频播放到结尾后再次进入应从 0:00 开始。

## 经验与后续风险

- 大记录（含全部字幕）不适合高频写回；把高频小状态拆到独立 key 是更稳妥的做法。
- IndexedDB 同一数据库的事务按创建顺序排队，删除前先触发保存不会产生孤儿进度；`clearOfflineVideos` 只清 `progress:` 前缀，避免误删导出文件夹句柄。
- 当前播放中保存节流为 4 秒，若浏览器进程被强杀，最多可能丢失约 4 秒进度；正常的关闭页签 / 切后台 / 返回列表均已覆盖。
- 字号上限沿用全局设置（视频 36px、右侧 24px）；后续若需要「每视频独立字号」或列表卡片显示“上次看到 xx:xx”，可在此记录基础上扩展。
