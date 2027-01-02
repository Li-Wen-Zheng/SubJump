# 0054：Android 平板端极简现代几何应用图标重设计

- **日期**：2027-01-02
- **状态**：已完成
- **涉及模块**：`android/app/src/main/res/drawable/ic_launcher_background.xml`、`ic_launcher_foreground.xml`、`ic_launcher_monochrome.xml`

## 1. 问题提出

原 Android 平板端启动图标采用深空极光多光晕 + 磨砂视频框 + 多层渐变叠加风格，在大屏平板桌面或较小图标尺寸下视觉元素偏繁杂、轮廓对比度不够利落。用户希望重新设计一款**极简现代几何**风格的 Android 端自适应图标，提升大屏与桌面的辨识度与精致感。

## 2. 初始假设与备选方案

- **方案 A（极简现代几何，已采纳）**：保留 SubJump 核心的「播放 + 双语高亮字幕」视觉隐喻，去除外框、模糊光晕与复杂多层渐变，仅使用深石墨微渐变底板 + 纯白几何播放三角 + 电光青/纯白双行字幕胶囊，严格落在 Adaptive Icon 中心 66×66dp 安全区内。
- **方案 B（3D 玻璃拟态）**：延续磨砂与高光质感，但小尺寸下细节易糊，不符合极简几何偏好。
- **方案 C（纯字母 S/SJ 徽标）**：抽象度高，但丢失了「视频播放 + 字幕精听」的直观功能联想。

## 3. 排查与研究过程

1. 检查了 `android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`、`ic_launcher_round.xml` 及 `drawable/ic_launcher_*.xml`，确认 Android 端完全基于 VectorDrawable Adaptive Icon（108×108dp viewport）实现，并支持 Android 13+ `monochrome` 主题图标。
2. 对比了桌面 Chrome 扩展图标（亮蓝底 + 白色播放三角 + 单条字幕）与 Android 端默认石墨主题配色，确立了「深石墨底 + 纯白主形 + 电光青高亮词」的克制配色体系。

## 4. 最终方案

- **`ic_launcher_background.xml`**：简化为干净的深石墨-深海线性微渐变（`#1E293B` → `#131C2E` → `#0B1120`），移除双径向光晕。
- **`ic_launcher_foreground.xml`**：
  - 居中偏上绘制圆角克制的纯白播放三角（视觉重心校准在 `x=54`）。
  - 下方绘制紧凑的双行字幕胶囊：第一行由电光青（`#38BDF8`，代表当前高亮词）与纯白（`#FFFFFF`，代表句子其余部分）组成；第二行为柔和灰白（`#8C94A3B8`，代表双语译文）。
  - 整体图形边界控制在 `x: 30..78`、`y: 28..78.5`，完全位于 66dp 安全裁切圈内。
- **`ic_launcher_monochrome.xml`**：同步更新为与前景几何完全对齐的纯白单色矢量，确保系统主题图标（Material You）裁切与着色一致。

## 5. 验证结果

- 执行 `.\gradlew.bat :app:processDebugResources` 验证三份 VectorDrawable 资源编译通过，无路径语法或 AAPT2 警告。

## 6. 经验与后续风险

- **经验**：Adaptive Icon 在不同平板桌面（圆形、圆角矩形、超椭圆）裁切差异较大，将核心几何收敛在 `30..78` 区间内可彻底避免边缘被切。
- **后续风险**：当前仅更新了 Android 端图标，与 Chrome 扩展图标风格略有差异；若后续需要双端品牌完全统一，可按同一几何规范同步生成扩展 PNG 图标。

## 后续修复：T2-A 极致纯净琥珀图标定稿与 YouTube/X 风格开屏动画

- **定稿方案**：经多轮视觉迭代，最终确定 **T2-A（极致纯净琥珀）** 方案——深石墨满版上卡（带 `-12°` 品牌斜向底纹）+ 底部纯净琥珀金撞色 + 斜切分界线即纯白进度轨道与骑线游标圆点 + 破格凸出的纯白 `-12°` 播放键与琥珀跃迁双翼。
- **开屏动画**：新增 [SubJumpSplashOverlay.kt](file:///e:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubJumpSplashOverlay.kt) 并在 [MainActivity.kt](file:///e:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 挂载，最终定稿为 **R1 斜切追逐擦屏 + 主界面同步进场版**——播放键点击触发琥珀波纹并同步将 T2-A 图标撑满全屏、进度条落至底部持续冲刺至 100%，随后**琥珀橙色箭头**以 1.95x 速度拉伸率先飞驰刷出双色 `SUB` `JUMP`，**纯白色主箭头**紧随尾流带着 `-12°` 斜角切幕横扫收尾，同时通过 `onWipeProgress` 实时驱动主界面同步动量归位（`-28dp → 0dp`）与景深定焦（`0.965 → 1.0`）。同时将 `values-v31/themes.xml` 冷启动底色统一为 `#FF141821` 实现 0 闪烁衔接。

## 后续修复：1:1 像素对齐 Android 12+ 系统开屏首帧（消除方盒跳变）

- **问题现象**：在 OPPO Pad Air5 真机截图验证中发现，Android 12+ 系统冷启动 SplashScreen 仅渲染 `ic_launcher_foreground.xml`（悬浮在 `#141821` 纯深石墨背景正中央 `288dp` 区域内的纯白 `-12°` 播放键 + 琥珀跃迁翼 + 下方短斜白线进度条与圆环节点），不渲染方盒外框和底部橙色块；原 `SubJumpSplashOverlay` 首帧绘制了带圆角方盒的完整图标再撑满全屏，导致系统开屏切入 Compose 动画时出现明显跳变。
- **修复方案**：重构 [SubJumpSplashOverlay.kt](file:///e:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubJumpSplashOverlay.kt) 首帧几何与动效衔接：
  1. 以 `unit = 288dp / 108` 按 `ic_launcher_foreground.xml` 原始路径坐标 1:1 复刻系统开屏首帧，移除突兀的圆角方盒容器，实现系统开屏到 Compose 动画的零跳变交接。
  2. 点击播放键触发后，原本托在播放键底部的短斜白线进度条顺势展平、向两侧拉长并下沉至屏幕最底部（下方同步升起一条琥珀色底边光带），圆环节点持续冲刺至 100%。
  3. 后续保持琥珀箭头拉伸刷出双色 `SUBJUMP` + 纯白主箭头 `-12°` 斜切收尾并驱动主界面同步进场的完整编排。

## 后续修复：开屏动画真机卡顿根因排查与 120Hz 零重组优化

- **卡顿根因**：
  1. `MainActivity.installNaturalSplashExitAnimation()` 仍保留了 420ms 的原生系统开屏缩放退出动画，与 Compose `SubJumpSplashOverlay` 重叠竞争渲染。
  2. 冷启动第 0 帧直接挂载了 `SubJumpAppRoot`（含 GeckoView 初始化、首页流测量与图片解码），抢占主线程导致前段动画掉帧。
  3. `SubJumpSplashOverlay` 内每帧新建 `Path`/`Brush`、在 `@Composable` 作用域直接读取 `textPaintFrac.value` 触发重组，且未擦屏阶段仍执行全屏非矩形 `clipPath`。
- **优化措施**：
  1. 在 `MainActivity.kt` 中立即 `splashView.remove()` 交接系统开屏；延迟 `260ms` 再挂载 `SubJumpAppRoot`，并改用 `mutableFloatStateOf` 在 `graphicsLayer` Draw 阶段读取擦屏进度，避免主界面重组。
  2. 在 `SubJumpSplashOverlay.kt` 中通过 `remember` 预分配所有 `Path`、`Brush`、`Stroke` 与 `AnnotatedString`，将 `SUBJUMP` 文字改为常驻 + Draw 阶段 `clipRect`，未进入擦屏阶段时跳过 `clipPath`，实现 0 重组、0 每帧对象分配。
- **二次深挖与 Release 验证**：
  - 通过 `adb shell dumpsys gfxinfo com.subjump.tablet framestats` 真机抓取逐帧指标，发现 Debug 包无 R8/ART Profile 导致中位帧耗时达 `12ms`（超 120Hz `8.3ms` 预算），且延迟 `260ms` 挂载 `SubJumpAppRoot` 在动画正中央砸出 `768ms` 单帧冻结，叠加 10 个并发 `Animatable` 与 2.8K `scale` 重采样导致擦屏阶段掉至 ~10 FPS。
  - 最终将 [SubJumpSplashOverlay.kt](file:///e:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubJumpSplashOverlay.kt) 重构为**单层纯 `Canvas` + 单一 `LinearEasing` 时间轴 + `rememberTextMeasurer()` 预测量直绘**；在 [MainActivity.kt](file:///e:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 中于首帧静态图标期间完成 `SubJumpAppRoot` 一次性挂载（动画启动前用 `withFrameNanos` 沉降 3 帧），擦屏阶段移除 2.8K `scale` 重采样仅保留轻量 `translationX`，并以 `.\gradlew.bat assembleRelease -Pabi=arm64-v8a` 编译安装带 R8 与 ART Profile 的 Release 包。
  - **真机实测对比（OPPO Pad Air5）**：冷启动 `TotalTime` 从 `1160ms` 降至 `522ms`；Janky 掉帧率从 `38.60%` 降至 **`3.88%`**；50th 中位帧耗时从 `12ms` 降至 **`7ms`**（50th GPU 仅 `3ms`）；90th 从 `150ms` 降至 `21ms`；95th 从 `650ms` 降至 `29ms`；动画中途 0 冻结。
- **动效编排精修（消除白键居中滞留与底部多余橙条）**：
  - 点击播放键后，纯白主箭头与琥珀翼同步向左后撤蓄力（立刻让出屏幕正中央，不再僵停在中心遮挡 `SUBJUMP`）；琥珀翼先发向右刷出 `SUBJUMP` 期间，白键在左侧轻微压紧蓄能，随后无缝接力高速横扫并斜切擦屏。
  - 彻底移除底部凭空升起的橙色横条，仅保留来自图标本身的纯白进度线与圆环播放头展平落底冲刺至 100%。
- **四项收尾级 120Hz 性能优化**：
  1. 在 [MainActivity.kt](file:///e:/SubJump/android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 的 `onCreate` 中提前调用 `applyHighRefreshRate()`，让窗口从首帧起直接请求 120Hz，减少开屏期间 60Hz↔120Hz 动态跳变。
  2. 在 [SubJumpSplashOverlay.kt](file:///e:/SubJump/android/app/src/main/java/com/subjump/tablet/ui/components/SubJumpSplashOverlay.kt) 中用 4 顶点斜边多边形直绘深色幕布 + 底部进度线解析裁切取代全屏 2.8K `clipPath`，仅在斜边穿过文字时局部裁切文本带，大幅压低擦屏阶段 RenderThread 耗时。
  3. 在 `t == 0f` 静态首帧阶段以 `alpha = 0.01f` 预热 `SUBJUMP` 大字形进入 GPU Glyph Cache，消除首次刷字时的 `17.8ms` 单帧尖刺。
  4. 将首帧静置对齐缓冲从 `60ms` 微调至 `150ms`，错开冷启动头 `350ms` 封面图纹理上传与 Gecko 预热高峰。
- **回归修复（恢复真 120Hz + 物理锁死文字/斜切与箭头咬合）**：
  - 真机验证发现：在 `onCreate` 窗口未附着时提前调用 `applyHighRefreshRate()` 会导致 `params.preferredRefreshRate` 提前置为 `120f`，使得 `onResume` 的 `if` 判断跳过向 WindowManager 提交高刷请求，叠加 `150ms` 静置触发 ColorOS 降回 60Hz（`16.67ms`），导致卡顿感反而加重；同时 `SUBJUMP` 的独立时间曲线跑在了琥珀箭头前面导致文字提前露出。
  - 修复：撤销 `onCreate` 提前调用、将首帧静置缩短回 `40ms` 恢复 120Hz；将 `SUBJUMP` 显露右边界与 `-12°` 斜切擦屏线**直接按像素坐标物理锁死在琥珀箭头与纯白箭头的实时 X 位置后缘**（并在 `1x1` 角落不可见裁切区内预热字形），彻底杜绝文字提前出现或脱节。
- **应用内衔接进场动画修复（消除首帧左跳抽搐 + 增加 Follow-through 柔和余韵）**：
  - 根因：原 `MainActivity` 中使用 `if (p > 0.001f) translationX = wipeSlidePx * (1f - p)` 且 `onWipeProgress` 延迟至 `815ms` 才起跑，而斜切擦屏早在 `770ms` 就已揭开左侧画面，导致主界面先静止露出 `45ms`，随后突然原地向左闪跳 `-20dp` 再向右急刹，观感抽搐生硬。
  - 修复：改由 `SubJumpSplashOverlay` 在白箭头起飞擦屏的同一毫秒（`t = 770ms`）一次性触发 `onRevealStart()`；主界面自始至终预置于 `-34dp`（彻底消灭首帧闪跳），收到信号后以 `620ms` 长尾 `ExpoOut(0.12, 1.0, 0.22, 1.0)` 曲线顺着白箭头风向滑入归位（比幕布消失多 `~150ms` 柔和减速余韵），并叠加纯 Draw 阶段零重组的柔和曝光淡出遮罩（不修改含 `SurfaceView` 父级的 `alpha`）。
- **双端品牌图标统一、README 更新与 GitHub Release 发布**：
  - 重写 [generate-icons.mjs](file:///e:/SubJump/scripts/generate-icons.mjs) 生成与 Android T2-A 极致纯净琥珀图标 1:1 对应的 `16/32/48/96/128.png` 同步至 `extension/public/icon/`（同时更新 README 顶部 Logo 与 Chrome/Edge 扩展图标）。
  - 更新 [README.md](file:///e:/SubJump/README.md) 中的 Android 平板端版本至 `v0.3.29` 与最新特性列表，运行 `npm.cmd run compile`、`npm.cmd run zip` 刷新 `release/subjump-0.3.1-chrome`，并将 `subjump-tablet-0.3.29-arm64.apk` 发布至 GitHub Release `android-v0.3.29`。

