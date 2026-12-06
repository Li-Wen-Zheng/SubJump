# 决策记录-0002：指定分辨率下载、固定导出文件夹与外部视频导入

- 状态：已解决
- 日期：2026-12-06
- 相关文件：
  - `packages/core/src/download-quality.ts`
  - `packages/core/src/export/subtitles.ts`
  - `extension/src/storage/settings.ts`
  - `extension/src/content/controller.ts`
  - `extension/src/ui/App.tsx`
  - `extension/src/ui/styles.ts`
  - `extension/src/media/video-downloader.ts`
  - `extension/src/storage/offline-videos.ts`
  - `extension/src/media/folder-export.ts`
  - `extension/src/shared/fs-access.ts`
  - `extension/src/entrypoints/options/App.tsx`
  - `extension/src/entrypoints/library/App.tsx`
- 相关 ADR：`docs/decisions/0001-youtube-background-download.md`

## 1. 问题提出

用户原始诉求：

> 视频下载改成指定分辨率，同时下载视频的位置支持主动指定，也支持外部导入视频和字幕，在浏览器里观看（快速跳转等）

拆成三件事：

1. 下载视频时不再固定按「720p 优先」自动挑流，而是允许用户指定分辨率。
2. 下载/导出的位置可以由用户主动指定。
3. 外部导入视频与字幕后，可以在浏览器里逐句跳转观看。

澄清过程中用户确认：

- 保存位置采用「设置里固定文件夹」的方式。
- 选好文件夹后，下载的视频**只存离线库**（IndexedDB），文件夹不自动保存下载内容。
- 外部视频导入继续采用「复制进离线库」的方式。

因此最终语义是：

- 「下载分辨率」作用于 `下载视频`。
- 「固定文件夹」作用于离线库的 `导出` 动作。
- 外部导入继续复制进离线库，并增强可用性。

## 2. 初始假设与备选方案

| 方案 | 说明 | 结论 |
| --- | --- | --- |
| A. 设置页固定导出文件夹 + File System Access API | 用户选一次文件夹，句柄存 IndexedDB；导出时直接写入 | 采用 |
| B. 每次下载弹出「另存为」 | 每次 `chrome.downloads` / 文件选择器选位置 | 用户选择固定文件夹，未采用 |
| C. 下载完成后自动复制一份到文件夹 | 离线库与磁盘各一份 | 用户明确选择「只存离线库」，未采用 |
| D. 下载阶段只写磁盘，离线库引用文件 | 省空间，但每次会话可能重新授权 | 未采用 |
| E. 新增 offscreen 文档负责后台写盘 | 可让后台自动写入文件夹 | 用户不需要自动写盘，未采用，避免额外复杂度 |
| F. 外部导入只记住文件路径 | 不复制，省空间 | 用户选择复制进离线库，未采用 |
| G. 外部导入复制进 IndexedDB | 断网可用，和现有播放链路一致 | 采用 |

画质方案：

| 方案 | 说明 | 结论 |
| --- | --- | --- |
| 固定选项（自动 / 1080 / 720 / 480 / 360） | 下载前选择，实际流不足时选最接近的 | 采用 |
| 先解析再弹出「当前视频可用分辨率」列表 | 更精确，但每次点击下载都要先请求并等待 | 未采用，交互更重 |
| 只支持 muxed（单文件） | 720p 以上多需音视频分离 | 未采用，会限制高分辨率 |

## 3. 排查与研究过程

### 3.1 现状确认

- 当前 `下载视频` 的结果写入扩展自己的 IndexedDB（`subjump_offline_v1`），在资源管理器中不可见。
- 只有离线库的「导出视频文件」才会生成真实文件，默认走浏览器下载目录。
- DASH 视频导出时原本会拆成视频与音频两个文件。

### 3.2 File System Access API 可行性

- `showDirectoryPicker()` 在 Chrome / Edge 的扩展页面可用。
- `FileSystemDirectoryHandle` 不是 JSON，不能放 `chrome.storage`，只能放 IndexedDB（结构化克隆）。
- 文件夹权限可能在浏览器重启后变为 `prompt`，必须由用户点击触发 `requestPermission()`。
- 因此设置页和离线库都提供「重新授权」入口；未授权时导出回退到浏览器默认下载目录。

### 3.3 文件名兼容性

Chrome 的 File System Access 比 Windows 更严格，会拒绝 `# ^ [ ] ~`、零宽连接符、孤立代理项和 `CON` 等设备名。新增 `sanitizeFileSystemFilename()`：

- 去掉非法字符与控制/格式字符；
- 规避 Windows 保留名；
- 按 UTF-8 字节数截断（180 字节），避免中文文件名超长；
- 导出视频、音频、字幕统一使用该函数。

### 3.4 画质选择

- YouTube 的 muxed 流通常最高 720p；1080p 及以上需要 adaptive 视频 + 独立音频。
- 离线库已经支持「视频元素 + 同步 audio 元素」播放 DASH，因此高分辨率无需额外转封装。
- 选择策略：按目标高度的距离排序；低于目标按差值计分，高于目标轻微加权；mp4 与 muxed 只做轻微优先，避免为了兼容性牺牲目标分辨率。
- B 站：把画质映射到 `qn`（1080→80、720→64、480→32、360→16），DASH 候选按 `id` 与目标 `qn` 的距离排序，同距离优先 `avc1`。

### 3.5 外部导入

- 原导入实现一次性 `arrayBuffer()` 读取整个文件，大文件有内存风险。
- 改为按 512 KB 分片读取文件并写入 IndexedDB。
- 导入前用临时 `video` 元素读取元数据时长，失败不阻塞导入。
- 新增拖拽导入：视频与字幕文件可直接拖进离线库页面。

## 4. 最终方案

### 4.1 下载分辨率

- 设置项：`Settings.downloadQuality`，类型 `DownloadQuality = 'auto' | '1080' | '720' | '480' | '360'`，默认 `auto`。
- 侧栏媒体栏新增画质 `<select>`，选择后立即持久化。
- `downloadVideoToOffline()` 接收 `quality`：
  - `resolveYouTubePlans()` 使用 `qualityMatchScore()` 排序；
  - `resolveBilibiliPlan()` 使用目标 `qn` 请求与排序；
  - 记录实际 `videoHeight`，离线库卡片与详情显示如「1080p」。
- `downloadQualityTargetHeight()`、`qualityMatchScore()`、`isDownloadQuality()` 放在 `packages/core/src/download-quality.ts`，便于复用与单测。

### 4.2 固定导出文件夹

- 设置页「离线视频与本地存储」新增：
  - 视频下载分辨率下拉框；
  - 导出文件夹选择 / 重新授权 / 清除。
- 文件夹句柄保存于 IndexedDB 的 `meta` store（`subjump_offline_v1` 升级到 v2），key 为 `exportFolderHandle`。
- 离线库：
  - 顶部显示「导出到：文件夹名」或「设置导出文件夹」；
  - 点击「导出」时，若已配置文件夹，则流式把视频分块写入 `<title>.mp4`；
  - DASH 音频写入 `<title>.audio.m4a`；
  - 有字幕时同时写入 `<title>.srt`；
  - 未配置文件夹或权限不可用时，回退到原来的浏览器默认下载。
- 导出不经过整体 Blob，按 512 KB 分块从 IndexedDB 读取并写入 `FileSystemWritableFileStream`，降低内存占用。

### 4.3 外部导入

- 离线库「导入本地视频」支持：
  - 视频（mp4/webm）+ 字幕（srt/vtt/xml/txt）；
  - 拖拽文件到页面；
  - 显示写入进度；
  - 自动读取视频时长。
- 导入数据继续复制进 IndexedDB，播放、逐句跳转、悬停查词、快捷键均复用现有离线库能力。

## 5. 验证结果

- `npm.cmd run typecheck`：通过。
- `npm.cmd run test`：9 个测试文件、85 个测试全部通过（新增画质与严格文件名用例）。
- `npm.cmd run lint`：通过。
- `npm.cmd run compile`：typecheck + test + build 全部通过。
- 浏览器端到端验证（Playwright + Edge，加载未打包扩展）：
  - 扩展页面 `typeof window.showDirectoryPicker === 'function'`。
  - 使用 OPFS 目录句柄模拟导出文件夹，写入 IndexedDB 后被离线库识别为「导出到：export-test」。
  - 导入 1.5 MB 测试视频 + SRT，导出成功生成：
    - `export-test.mp4`，1,500,000 字节；
    - `export-test.srt`，124 字节；
  - 设置页确认画质选项为 `auto / 1080 / 720 / 480 / 360`。
- 侧栏渲染确认出现画质下拉框（自动 / 1080p / 720p / 480p / 360p）。
- 说明：真实系统文件夹选择器需要用户手势，无法在无头浏览器中自动点击；已用 OPFS 句柄覆盖写入链路。

## 6. 经验与后续风险

经验：

- 「下载位置」在扩展里不是一个 API 就能解决：浏览器内部离线库与真实磁盘文件是两套存储，必须先和用户确认语义。
- File System Access 的权限会过期，必须把「重新授权」做成显式入口，并准备默认下载目录回退。
- DASH 离线播放已经由双媒体元素同步支持，因此高分辨率下载不需要转封装；但导出到磁盘仍是视频/音频两个文件。
- 文件名必须按 File System Access 规则而不是操作系统规则清洗。

后续风险 / 待办：

- 1080p 及以上导出为 `.mp4` + `.audio.m4a` 两个文件，外部播放器需要自行合并；后续可评估轻量 fMP4 封装方案。
- 文件夹权限在浏览器重启后可能需要重新授权。
- Brave 默认关闭 File System Access API，按钮会禁用。
- 指定分辨率不存在时按最接近高度回退，实际高度以离线库显示为准。
- 部分视频仅提供 SABR 流时，下载仍可能失败，与画质选择无关。
