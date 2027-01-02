# 0035 - Android 平板设置侧栏零延迟高亮、固定宽度防挤压底栏、顶置双语/字幕层/设置与可定制三挡倍速

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.10` (`versionCode = 16`)
- 影响范围：仅 `E:\SubJump\android`（不动浏览器插件）
- 相关前置记录：[0034-android-speed-wheel-haptics-subtitle-wrap-visual-blocks-ai-stream-tts.md](0034-android-speed-wheel-haptics-subtitle-wrap-visual-blocks-ai-stream-tts.md)

## 1. 标题与元信息

本记录归档安卓平板端 `0.3.10` 的四项交互与布局精修：消除设置左侧分类切换时的底色拖尾延迟、全局锁定动态按键宽度以根除倍速等状态切换挤压相邻控件的抖动、将“双语字幕 / 字幕层 / 设置”整体上移至视频播放页最顶部 `WatchTopBar`，以及在底栏新增默认 `0.5x / 1.0x / 1.5x` 且可在设置中自由修改的三挡倍速快捷切换。

## 2. 问题提出

用户在平板真机体验 `0.3.9` 后提出以下明确问题与需求：
1. **设置左侧切换底色延迟**：点击左侧分类时，高亮底色与边框缓慢过渡，有明显拖尾延迟感，观感难受。
2. **倍速及状态切换挤压相邻按键**：调节视频倍速（如 `1.0x` 切 `0.75x`/`1.25x`）或切换按钮文字/态时，按钮宽度变化导致整行按键间距来回晃动，要求杜绝所有同类布局抖动。
3. **顶部信息架构重排**：将底栏的“双语字幕”、“字幕层”、“设置”三个控件统一放到视频页最上面。
4. **底栏新增可定制三挡倍速**：在底部控制栏新增三挡点按快捷倍速切换，默认数值为 `0.5 / 1 / 1.5`，且这三个数值均可在设置中自定义修改。

## 3. 初始假设与备选方案

### 3.1 设置侧栏底色延迟
- **初始假设**：`SettingsScreen.CategorySidebarItem` 使用了 `animateColorAsState`。
- **备选方案**：
  - A. 缩短弹簧时长（仍有数帧过渡拖尾）；
  - B. **彻底移除侧栏底色/边框/图标色动画，并在 `BouncySurface` 中支持 `animateColors = false`（采用）**。实际排查还发现 `CategorySidebarItem` 外层做了 `animateColorAsState`，传入 `BouncySurface` 后又叠加了第二层 `animateColorAsState`，双重动画叠加导致严重延迟。

### 3.2 “双语字幕 / 字幕层 / 设置”上移位置
- **备选方案**：
  - A. 塞入右侧 `SubtitlePanel` 顶栏：横屏右侧仅占 38% 宽度（~420dp）已排布 7 个控件，塞入文字按钮必然拥挤；竖屏位于屏幕中部而非“最上面”；且切换“原网页”隐藏字幕栏时设置按钮会消失。
  - B. **新增视频页专属全宽纤薄顶栏 `WatchTopBar`（采用）**：横竖屏始终位于最顶部（全屏自动隐藏），左侧展示当前视频标题块，右侧以高对比度胶囊块承载“双语字幕 / 字幕层 / 设置”，同时移除 `SubtitlePanel` 顶栏冗余的重复翻译图标。

### 3.3 防挤压与三挡倍速布局
- **方案**：通过 `adb shell "wm size; wm density"` 实测 OPPO Pad 逻辑尺寸为 `1244dp × 880dp`（`2800×1980 @ 360dpi`）。将“双语 / 字幕层 / 设置”移至顶栏后，底栏右侧释放出约 255dp 空间，恰好容纳 `[0.5x | 1.0x | 1.5x] | [1.0x 滚轮]` 统一倍速岛，且全栏所有动态按钮统一锁定固定宽度（`width(...)`）、恒定 `1.dp` 透明/高亮边框、`FontWeight` 恒定与 `TabularNumTextStyle` 等宽数字，从根源消除一切水平挤压。

## 4. 排查与研究过程

1. 检查 [SettingsScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt) 与 [MotionTokens.kt](../../android/app/src/main/java/com/subjump/tablet/ui/theme/MotionTokens.kt)，定位双重 `animateColorAsState` 叠加是设置侧栏底色拖尾根因；同时顺查 [HomeAppShell.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt) 中的 `NavItem`，一并改为即时切换高亮色。
2. 逐项审计 [ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt) 与 [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt) 所有会变宽的控件：
   - `AppleSpeedWheelControl`：`"1.0x"`（4 字符）与 `"1.25x"`（5 字符）宽度差约 7dp；
   - `DockButton`：`"原网页"`（3 字）与 `"分栏"`（2 字）宽度突变；激活态 `border = null` 切 `BorderStroke(1.dp)` 与 `FontWeight.Medium` 切 `SemiBold` 引起 1–3px 微抖；
   - `SpringPlayPauseButton`：`AnimatedContent` 切换“播放/暂停”无固定外框宽度；
   - `SubtitlePanel` 顶栏：句号计数 `"9/270"` → `"100/270"` 与 `"选词"` → `"选词中"` 会推动相邻按钮。
3. 核查 `YouTubeWebViewController.setPlaybackRate` 直接透传浮点倍速至 HTML5 `<video>.playbackRate`，支持 `0.25x–2.0x` 全区间。

## 5. 最终方案

1. **三挡倍速模型与持久化**：
   - [Models.kt](../../android/app/src/main/java/com/subjump/tablet/model/Models.kt)：`AppSettings` 新增 `speedPreset1 = 0.5f`、`speedPreset2 = 1.0f`、`speedPreset3 = 1.5f` 与 `speedPresets` 便捷属性。
   - [SettingsStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt)：新增 `SPEED_PRESET_MIN = 0.25f`、`SPEED_PRESET_MAX = 2.0f`、`normalizeSpeedPreset()`（0.05x 量化与越界/NaN 保护）及持久化键 `speed_preset_1/2/3`。
2. **设置左侧零延迟切换与三挡倍速配置**：
   - [MotionTokens.kt](../../android/app/src/main/java/com/subjump/tablet/ui/theme/MotionTokens.kt)：`BouncySurface` 新增 `animateColors: Boolean = true` 开关。
   - [SettingsScreen.kt](../../android/app/src/main/java/com/subjump/tablet/ui/screens/SettingsScreen.kt)：`CategorySidebarItem` 与竖屏分类标签关闭底色/边框/图标色动画（瞬时切换、零拖尾）；`播放与精听` 分类顶部新增「视频倍速快捷三挡」卡片，支持三挡各自 `−/+` 0.05x 微调、滑动条调节与「恢复默认」。
   - [HomeAppShell.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/HomeAppShell.kt)：`NavItem` 高亮底色与指示条改为即时切换。
3. **顶置 `WatchTopBar` + 固定宽度防抖底栏**：
   - [ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)：
     - 新增 `WatchTopBar`（48dp 纤薄顶栏）：左侧视频标题块，右侧分组胶囊块固定宽度承载「双语字幕 (`90dp`) / 字幕层 (`78dp`) | 设置 (`66dp`)」。
     - 底栏移除上述三项，新增 `SpeedPresetButtons`（3 颗锁定 `48dp` 宽度的等宽数字快捷键），与锁定 `74dp` 宽度的 `AppleSpeedWheelControl`（扩展至 `0.25x–2.0x`）组成统一倍速岛；横屏单行布局与竖屏双层布局均完整支持。
     - `DockButton` 全量改为恒定 `BorderStroke(1.dp, ...)`、恒定 `FontWeight.Medium`、即时高亮与可选 `fixedWidth`；`SpringPlayPauseButton` 锁定 `92dp` 宽；`PlaybackClockPill` 居中锁定 `112dp / 58dp`。
   - [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)：移除顶栏重复翻译图标；锁定句号计数最小宽度 `66dp` 与“选词/选词中”固定宽度 `68dp`（关闭色彩延迟）。
   - [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：横竖屏播放页最顶部接入 `WatchTopBar`，向 `ControlDock` 传入 `settings.speedPresets`。
4. **版本与单测**：
   - [build.gradle.kts](../../android/app/build.gradle.kts)：升级至 `versionCode = 16`、`versionName = "0.3.10"`。
   - [SubJumpViewModelHelpersTest.kt](../../android/app/src/test/java/com/subjump/tablet/viewmodel/SubJumpViewModelHelpersTest.kt)：补充 `speedPresetDefaultsAndNormalization` 单元测试。

## 6. 验证结果

- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：`BUILD SUCCESSFUL`，Kotlin Debug/Release 编译、全部单元测试（含新增倍速预设测试）、R8 混淆与 LintVital 全部通过。
- `adb install -r E:\SubJump\android\app\build\outputs\apk\release\app-release.apk`：已成功覆盖安装至已连接的 OPPO Pad（`versionName=0.3.10`, `versionCode=16`）。

## 7. 经验与后续风险

- **避免嵌套隐式动画**：当外层已控制状态色、内层通用组件（如 `BouncySurface`）又内置 `animateColorAsState` 时，会形成两级低通滤波，造成明显的“底色晚半拍”迟滞感；导航切换类高亮应优先瞬时切换，仅保留按压缩放与位移动效。
- **防挤压规范**：凡文本长度或字重会随状态变化的横排控件（倍速、计时、句号、中英双字/三字切换键），必须同时满足固定宽度（或充分 `minWidth`）、等宽数字（`tnum`）、恒定边框占位与恒定字重，方能确保 120Hz 交互下零布局抖动。
- **后续观察点**：若用户在极高系统字体缩放（>1.15x）下使用，底栏会自动降级为双层紧凑模式；可按真机视觉反馈微调 `WatchTopBar` 按钮固定宽度余量。

## 后续修复（2027-01-02 · `0.3.11` / `versionCode = 17`）

- **用户调整**：希望释放顶部空间，将「双语字幕」与「字幕层」两个开关收进字幕栏右上角的「快捷设置」弹窗中，同时将「设置」按钮放回底部 `ControlDock`。
- **改动文件**：
  - [SubtitlePanel.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SubtitlePanel.kt)：在 `QuickMotionPopover` 顶部常驻置顶一行「双语字幕」与「字幕层」一键切换胶囊按钮（无需切换 Tab 即可一键开关，关闭色彩拖尾）。
  - [ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)：移除 `WatchTopBar`；将「设置」放回底栏右侧工具岛（横屏单行与竖屏双层均保留），并紧凑微调各固定宽度按键使横屏 `1244dp` 下包含三挡倍速 + 滚轮 + 复习 + 设置仍有 >100dp 留白且全程零挤压抖动。
  - [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：移除 `WatchTopBar` 挂载，向 `SubtitlePanel` 透传 `showVideoOverlay` / `onToggleTranslations` / `onToggleVideoOverlay`，向 `ControlDock` 恢复 `onOpenSettings`。
  - [build.gradle.kts](../../android/app/build.gradle.kts)：升级至 `versionCode = 17`、`versionName = "0.3.11"`。

