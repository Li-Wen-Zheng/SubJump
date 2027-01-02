# 0029 - Android 平板端全栈动效契合主题体系、图标修复与桌面图标重设计

- **日期**：2027-01-02
- **状态**：已完成并真机验收（`v0.3.4` / `versionCode = 10`）
- **影响范围**：
  - `android/app/src/main/java/com/subjump/tablet/model/Models.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/theme/Theme.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/theme/MotionTokens.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/theme/SubJumpIcons.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt`
  - `android/app/src/main/java/com/subjump/tablet/ui/screens/ReviewScreen.kt`
  - `android/app/src/main/java/com/subjump/tablet/MainActivity.kt`
  - `android/app/src/main/java/com/subjump/tablet/viewmodel/SubJumpViewModel.kt`
  - `android/app/src/main/java/com/subjump/tablet/webview/YouTubeWebViewController.kt`
  - `android/app/src/main/assets/subjump_ext/content.js`
  - `android/bridge/src/index.ts` → `android/app/src/main/assets/subjump_ext/subjump-bridge.js`
  - `android/app/src/main/res/drawable/ic_launcher_background.xml`
  - `android/app/src/main/res/drawable/ic_launcher_foreground.xml`
  - `android/app/src/main/res/drawable/ic_launcher_monochrome.xml`
  - `android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` & `ic_launcher_round.xml`
  - `android/app/build.gradle.kts`
  - `android/app/src/test/java/com/subjump/tablet/viewmodel/SubJumpViewModelHelpersTest.kt`
- **关联记录**：[0027-android-ui-motion-typography-themes-and-ergonomic-layout.md](file:///E:/SubJump/docs/decisions/0027-android-ui-motion-typography-themes-and-ergonomic-layout.md)、[0028-android-overlay-two-line-layout-flicker-fix-and-segmentation.md](file:///E:/SubJump/docs/decisions/0028-android-overlay-two-line-layout-flicker-fix-and-segmentation.md)

---

## 1. 问题提出

在 OPPO Pad Air 5 真机实测中，用户反馈了四个直观痛点：
1. **主题浮于表面（敷衍换色）**：v0.3.2 的 6 套配色仅替换了静态纯色，没有独立的光影氛围、圆角气质与物理动效性格；且切换到浅色「暖纸」主题后，原生顶栏与侧栏变浅，而内嵌 YouTube 网页仍保持纯黑底色，割裂感强烈。
2. **左上角 `SJ` 图标多余**：左侧导航栏顶部 `SJ` 徽章不仅显得冗余，在开启刷新率悬浮层时还会与之重叠。
3. **左下角设置齿轮图标畸形**：导航栏左下角「设置」齿轮图标中心孔明显偏向左上，整体歪斜不对称。
4. **桌面启动图标简陋**：原桌面图标仅为纯色三角形配两条色块，缺乏现代平板应用的精致感与品牌辨识度。

---

## 2. 初始假设与备选方案

### 备选方案分析
- **方案 A（仅微调浅色背景 + 更换矢量图标）**：修复最省事，但 6 套主题依然只是扁平色板替换，无法回应用户“与动效契合的真正主题”诉求。
- **方案 B（全栈多维主题引擎：光影氛围 + 几何圆角 + 120Hz 物理动效性格 + 全浅/深色 YouTube WebView 联动 + 新一代自适应桌面图标）**：
  - 将每套主题建模为完整设计系统（`SubJumpPalette` + `ThemeMotionSpec` + `ThemeShapeSpec` + 完整 WebView/Overlay CSS 变量包）；
  - 动效引擎 `SubJumpMotion` 动态读取当前主题的阻尼、刚度与按压缩放，让不同主题拥有真实可感知的物理触感差异，并叠加 120Hz 主题切换径向光波；
  - 彻底打通 `content.js` → `subjump-bridge.js` → YouTube DOM，实现真正的浅色/深色一体化网页主题与播放器字幕层质感联动；
  - 采用基于精确极坐标对称的 8 齿齿轮修复设置图标，移除 `SJ` 徽章，重绘多层玻璃棱镜与卡拉 OK 字幕律动风格的 Android Adaptive Icon（含 Material You 单色层）。

最终采纳 **方案 B**。

---

## 3. 排查与研究过程

1. **真机截屏定位设置图标畸形原因**：
   - 检查 `SubJumpIcons.Settings` 矢量路径，发现内圆中心在 `(12, 12)`，而外齿轮顶点坐标分布在 `x ∈ [6.3, 20.9]`、`y ∈ [6.8, 21.0]`，几何中心偏移至 `(13.6, 13.9)`，导致内孔相对外齿严重偏左上。
2. **真机二次截屏暴露 WebView 浅色主题两大隐藏缺陷**：
   - **冷启动竞态与硬编码背景**：`content.js` 在 `document_start` 注入了硬编码 `background:#09090b!important;color-scheme:dark!important;`，且在 `subjump-bridge.js` 尚未执行完毕注册 `message` 监听前，`connectPort()` 就已触发原生端冲刷 `setThemePalette`，导致冷启动首帧主题消息丢失。
   - **YouTube 现代组件在浅色画布下文字仍偏白**：YouTube 现代 DOM（`yt-lockup-view-model`、`chip-shape` / `.ytChipShapeInactive`）在 `PREF f6=400` 暗色样式表中对 `h3` / `a span` / 未选中分类标签赋予高优先级浅色字体，在切换到「暖纸书房」「晴空薄荷」浅色画布时导致视频标题与分类芯片近乎隐形。

---

## 4. 最终方案

### 4.1 6 套「光影 + 几何 + 物理动效」全栈主题体系
在保持原有 6 个持久化枚举 code（`obsidian` / `ocean` / `amber` / `violet` / `paper` / `emerald`）100% 兼容的前提下，重构为 4 套深色 + 2 套完整浅色主题：

| 主题 | 视觉氛围与几何 | 动效性格（120Hz Spring） | WebView 与播放器字幕层 |
| :--- | :--- | :--- | :--- |
| **曜石流光** | 极黑曜石 + 钛银冷光顶边，锐利 `14dp` 圆角 | **精密阻尼**（`damping 0.72 / stiffness 640`） | 极暗工作室画布 + 钛银细边磨砂字幕层 |
| **极光液态** | 深海藏青 + 青绿双极径向极光，`20dp` 液态圆角 | **液态弹性**（`damping 0.46 / stiffness 430`） | 深海极光画布 + 青绿微光玻璃字幕层 |
| **黑胶暖夜** | 浓缩咖啡黑 + 琥珀暖金光晕，`17dp` 柔和圆角 | **黑胶缓震**（`damping 0.64 / stiffness 340`） | 暖褐暗夜画布 + 暖金影院字幕层 |
| **星云脉动** | 深邃星云紫 + 紫粉霓虹双晕，`16dp` 灵动圆角 | **动感回弹**（`damping 0.40 / stiffness 580`） | 宇宙暗紫画布 + 紫粉光晕弹入字幕层 |
| **暖纸书房**（浅色） | 温润宣纸 `#F3EDE2` + 朱砂暖橙 `#C2410C`，`12dp` 书页圆角 | **纸页轻弹**（`damping 0.80 / stiffness 520`） | 全浅色宣纸 YouTube 首页 + 深褐墨色标题 |
| **晴空薄荷**（浅色） | 瓷白晨雾 `#ECF4F7` + 晴海青蓝 `#0284C7`，`20dp` 轻盈圆角 | **轻盈微风**（`damping 0.54 / stiffness 440`） | 全浅色瓷白 YouTube 首页 + 深蓝灰标题 |

- 新增 GPU 零额外布局开销的 `Modifier.themeAtmosphere(...)` 与 `SubJumpStyle` 动态圆角/渐变系统；
- 新增 `ThemeTransitionAuraOverlay`，切换主题时在 120Hz 屏幕释放径向光波过渡；
- `CueCard` 激活态叠加主题双极渐变氛围底光、顶部高光细线与双色垂直渐变焦点条；
- `SettingsScreen` 主题画廊卡片与左侧栏快捷主题菜单全面展示双色渐变圆点、氛围光晕及各主题专属动效标签。

### 4.2 全浅/深色 YouTube WebView 同步与竞态根除
- `content.js` 移除硬编码 `#09090b` 与 `color-scheme:dark`，改为消费 `--sj-web-canvas`；
- `android/bridge/src/index.ts` 在消息监听器注册完毕后立即 `emit('bridgeReady', {})`，保证冷启动 100% 收到原生端完整主题配置；
- `YouTubeWebViewController.setThemePalette(...)` 同步设置 `geckoView.setBackgroundColor(...)` 并下发 18 项主题 CSS 与动效曲线变量（`--sj-web-*` / `--sj-ov-*`）；
- 为 `html.subjump-theme-light` 补充高优先级规则覆盖 `yt-lockup-view-model`、`ytd-rich-item-renderer`、现代 `chip-shape` / `.ytChipShapeActive` / `.ytChipShapeInactive`，同时保留缩略图时长角标与播放器控制条为高对比纯白文字。

### 4.3 导航栏与图标修复
- 移除 `HomeNavigationRail` 左上角 `SJ` 方形图标；
- 使用以 `(12, 12)` 为精确圆心的 8 齿极坐标对称路径重写 `SubJumpIcons.Settings`。

### 4.4 新一代旗舰自适应桌面图标
- 重写 `ic_launcher_background.xml`（深邃极光青紫双极径向光晕底板）与 `ic_launcher_foreground.xml`（严格位于 66dp 安全区内的磨砂玻璃影院视窗、青蓝紫渐变圆角播放棱镜与下方双语卡拉 OK 律动字幕条）；
- 新增 `ic_launcher_monochrome.xml` 并在 `mipmap-anydpi-v26/ic_launcher*.xml` 中注册，适配 Android 13–16 Material You 主题图标。

---

## 5. 验证结果

- `npx.cmd tsc -p android/bridge/tsconfig.json --noEmit`：通过（0 错误）。
- `npm.cmd run android:bridge`：成功构建 `subjump-bridge.js`（`81.0 KB`）。
- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a --no-daemon`：13/13 单元测试通过（含 6 套主题独立阻尼参数与双浅色主题校验），Release APK 0 警告构建成功。
- `adb install -r` 安装至 OPPO Pad Air 5（`v0.3.4`）并逐项真机截屏核验：
  - **暖纸书房首页**：原生壳层与 YouTube 首页无缝融合为宣纸浅色世界，视频标题/频道信息/分类标签（选中朱砂色、未选中纸纹灰）清晰锐利，时长角标保持白字黑底；
  - **极光液态首页与设置页**：深海极光氛围光晕、6 套带双语预览与动效标签的主题卡片、双色渐变滑块分段控件渲染完整；
  - **导航栏细节**：左上角 `SJ` 图标已彻底取消，左下角设置齿轮图标居中对称清晰；
  - **平板桌面图标**：ColorOS 抽屉中 `SubJump` 新图标层次通透、居中无裁切；
  - `adb logcat -d -s AndroidRuntime:E DEBUG:F`：无崩溃日志。

---

## 6. 经验与后续风险

- **经验**：涉及 GeckoView/WebView 主题联动时，必须同时检查 `document_start` 注入脚本的静态样式与脚本加载后与原生桥之间的消息竞态，并在真机上核验浅色模式下的每一类第三方动态 DOM（如 YouTube 新版 `yt-lockup-view-model` 与 `chip-shape`）。
- **后续风险**：若 YouTube 后续迭代再次变更首页卡片或分类芯片类名，可能需要在 `android/bridge/src/index.ts` 的 `html.subjump-theme-light` 规则中补充新类名选择器；此外本次仅改动 `android/` 目录，未涉及 Chrome 扩展构建产物。
