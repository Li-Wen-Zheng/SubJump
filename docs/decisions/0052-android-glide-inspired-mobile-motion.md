# 0052 - Android 移动端借鉴 Glide 的克制动效重构

## 1. 标题与元信息

- 日期：2027-01-02
- 范围：Android 移动端（`android/app/src/main/java/com/subjump/tablet/...`），不动 Chrome 扩展与 `packages/*`。
- 参考基线：`E:\Glide`（`docs/12-视觉与动效设计.md`、`global.css`、`ui.css`、`use-sliding-thumb.ts`、`ReviewTransition.tsx`、`review.css`、`dict.css`、`toast.css`、`library.css`）以及本仓既有 [0046](0046-android-motion-and-interaction-review.md)、[0047](0047-android-motion-and-reading-continuity.md)。

## 2. 问题提出

原 Android 端动效偏"弹性过冲 + 装饰性特效"（例如 Ocean 主题 `heroDamping=0.42f`、`popDamping=0.50f`、按键缩放到 `0.84f–0.88f`、播放键每次点击发散冲击波圆环、查词浮窗从 `0.42x` 畸变放大、复习过关固定爆出 14 颗彩带粒子、底部导航栏硬切无过渡）。相比 `E:\Glide` "控件低语、内容说话" 的克制触感，缺少统一的减速曲线、手势跟手连续性与移动端专属反馈。

用户明确要求：参考 `E:\Glide` 的动效气质，但**改造成适合手机/触屏端的版本，禁止无脑照搬桌面端悬停/3D 书页效果，且不改动插件版**。

## 3. 初始假设与备选方案

- **方案 A（直接照搬 Glide 桌面端动效）**：复制 3D 卡片悬停倾角、鼠标扫光、书本开合 3D 翻盖。缺点：触屏无 hover、视频精听产品不是电子书，且大面积 3D 变换在手机上拖慢首帧与交互节奏。放弃。
- **方案 B（全量改成静态无动画）**：响应快但丧失触屏空间连续性、页面来源感与状态确认。放弃。
- **方案 C（提炼 Glide 动效内核 + 移动端触屏再造，采用）**：
  - 引入 Glide 指数减速曲线体系，将时长收紧约 15%–20% 以匹配手指直触预期；
  - 去掉悬停依赖与过度弹跳，强化手指拖拽/滑动连续性（分段控件指滑磁吸、查词浮窗竖屏下滑关闭、底栏滑块、封面圆角融合过渡）；
  - 严格遵守 `MotionProfile`（丰富灵动 / 均衡顺滑 / 精简专注）三级降级与 0% 静默 GPU 开销。

## 4. 排查与研究过程

1. 梳理 `E:\Glide` 的动效设计文档与核心源码，识别出真正让 Glide 手感高级的 5 项设计原语：
   - 统一的指数减速与克制落位曲线（`--ease-out (0.16,1,0.3,1)`、Apple 曲线 `(0.32,0.72,0,1)`、编辑态 `(0.22,1,0.36,1)`、微落位 `(0.22,1.10,0.36,1)`）；
   - `use-sliding-thumb` 的拖拽磁吸、飞行微拉伸、定向扫光与底部高亮发丝线；
   - `ReviewTransition` 从入口按钮出发的圆形揭幕 + 暖色光晕 + 对称收尾；
   - `review.css` 的卡顶 1px 渐变发丝线、核对态语义色边框与柔和错峰浮入；
   - `toast.css` 底部倒计时细线、`use-animated-height` 高度平滑插值，以及 `library--no-card-intro` 避免返回重播的纪律。
2. 逐一排查 SubJump Android UI 层（`MotionTokens.kt`、`Theme.kt`、`MainActivity.kt`、`HomeAppShell.kt`、`NativeHomeFeedScreen.kt`、`InspectorDialog.kt`、`SubtitlePanel.kt`、`ControlDock.kt`、`ShadowingBar.kt`、`ReviewScreen.kt`、`SettingsScreen.kt`），定位过冲参数、突兀硬切与桌面化残留。
3. 核对现有单测约束（如 `HomeShellTest.nativeAndFeedCanvasAgreeAndPressMotionIsRestrained` 要求 `pressedScale in 0.97f..1f` 且 `pressDamping >= 0.9f`），确保所有改动兼容既有断言。

## 5. 最终方案

- **底层曲线与物理令牌**（`ui/theme/MotionTokens.kt`、`ui/theme/Theme.kt`）：
  - 新增 `EaseOut`、`EaseApple`、`EaseEditorial`、`EaseInOut`、`EaseSettle` 与移动端收紧时长档位 `DurMicro` / `DurFast` / `DurBase` / `DurStage`；
  - 统一抬升三套主题与弹簧阻尼下限（`hero/pop/slide >= 0.76f`、`focus >= 0.88f`、`press >= 0.90f`），并由 `resolvePressedScale` 收敛按压缩放至 `0.92..0.992f`；
  - 升级 `SubJumpSegmentedControl`：保留点击切换的同时支持手指按住左右拖拽（48% 手指 + 52% 槽位磁吸混合 + 跨格 `wheelDetent` 震动反馈），附带飞行微拉伸、定向柔光扫过与纸感模式底部高亮发丝线；
  - `CelebrationBurstOverlay` 从 14 颗彩带粒子收敛为暖光晕 + 细环 + 6 颗克制微星点，仅在达成里程碑时轻触发。
- **页面与封面过场**（`MainActivity.kt`）：
  - 视频卡片 → 播放页封面转场改用 `EaseApple` 曲线，增加 12dp → 0dp 圆角平滑变形与底层画布压暗幕布；
  - 复习页改用基于触点 `touchOrigin` 的圆形剪裁揭幕（配短暂暖色光晕，落定后关闭裁剪避免遮挡下拉菜单，退场对称收拢，`MINIMAL` 降级为短淡入淡出）；
  - 设置页改用克制纵向推入淡入；Toast 改用 `EaseSettle` 轻降 + `drawWithContent` 底部 1.5dp 倒计时细线（零布局开销）；开屏退出略收紧时长。
- **首页外壳与推荐流**（`HomeAppShell.kt`、`NativeHomeFeedScreen.kt`）：
  - 竖屏底部导航栏新增 GPU 驱动滑动胶囊 + 顶部 2dp 高亮发丝线；侧边导航条指示器高度与色彩平滑过渡；字标补入一次性入场（进程内仅播一次，返回不重播）；
  - 分类滑块改用 `EaseSettle`；视频卡片补齐触屏按压反馈（`0.974f`）及首屏克制错峰位移入场（只动位移不动透明度，且按分类只播一次，滚动与返回不重播）。
- **查词浮窗、字幕栏、底栏与设置页**（`InspectorDialog.kt`、`SubtitlePanel.kt`、`ControlDock.kt`、`ShadowingBar.kt`、`SettingsScreen.kt`）：
  - 查词浮窗取消 `0.42x` 畸变缩放，改为 `0.945→1.0` 短程触点导向浮出，增加顶部 1px 高亮发丝线、`animateContentSize` 平滑高度变化，并在**竖屏模式支持顶条下拉关闭**；
  - 字幕栏高亮句标、自动滚动与「回到当前句」胶囊改用 `EaseEditorial`/`EaseOut`；遮译偷看采用柔和上浮淡入；
  - 底栏播放键移除每次点击的冲击波圆环，保留 `EaseOut` 播放/暂停几何形变与克制按压；图标微动幅度减半并去回弹抖动；时间轴预览气泡增加平滑浮入；
  - A-B 循环条、跟读条与设置页分类切换统一采用 `EaseEditorial` / `exitTween`。
- **复习卡片编排**（`ReviewScreen.kt`）：
  - 卡片切换从弹性横滑改为 Glide 纵向纸卡递进（出卡上抬淡出 140ms，新卡轻浮落位 220ms，原句与词行错峰 40ms）；
  - 增加卡片顶部 1px 渐变发丝线与核对态语义色边框/顶光（选「认识」柔转绿韵、选「不认识」柔转红韵）；
  - 释义揭示与底部两步决策区改用 `EaseOut` 展开上浮，卡片支持 `animateContentSize` 平滑增高。

## 6. 验证结果

- 新增单元测试 [MotionTokensTest.kt](../../android/app/src/test/java/com/subjump/tablet/ui/theme/MotionTokensTest.kt)（3 项：Glide 曲线端点与减速特征、三套主题防过冲阻尼边界、`MotionProfile` 缩放与时长单调降级）。
- 在 `E:\SubJump\android` 运行 `.\gradlew.bat testDebugUnitTest assembleDebug`：
  - **42/42 单元测试全部通过**（0 failures / 0 errors / 0 skipped）；
  - **Debug APK 编译打包成功**（`BUILD SUCCESSFUL`）。
- 核对 `git status`：本次未修改任何 `extension/` 或 `packages/` 文件。
- 限制说明：本轮已完成 JVM 单测、Debug/Release 构建与真机覆盖安装验证，实际手感细节仍待人工交互体验后微调。

### 真机安装验证

- 构建 `.\gradlew.bat assembleRelease -Pabi=arm64-v8a`（含 R8 优化与 `lintVitalRelease`）通过。
- 通过 `adb -s CUD6V495AU5X8DXO install -r` 覆盖安装至 `OPD2501`（`com.subjump.tablet` 0.3.29 / versionCode 35），冷启动正常（`TotalTime: 627ms`，进程 PID `12523` 稳定存活）。

### 后续回退

- 用户真机体验后要求退回上一个版本。已精准撤回本轮修改的 11 个 UI/动效文件并删除 `MotionTokensTest.kt`（保留原有未提交改动），重新构建 `arm64-v8a` Release 包并覆盖安装回 `OPD2501`。

## 7. 经验与后续风险

- Compose 在 `Column` 内部的 `Box` 中调用 `AnimatedVisibility` 会优先命中 `ColumnScope.AnimatedVisibility` 扩展函数，需显式写全名 `androidx.compose.animation.AnimatedVisibility` 以免编译期隐式接收者冲突。
- `ToastOverlayHost` 的倒计时细线应放在 `drawWithContent` 绘制阶段而非 `Box` 子节点 `fillMaxWidth()`，否则会把包裹内容的胶囊撑成全屏宽。
- 后续若需真机调优，可重点观察：1）高刷手机上复习页圆形剪裁过渡是否与复杂内容帧率匹配；2）`SubJumpSegmentedControl` 的 `6dp` 横滑阈值在横滑滚动容器内（如有）是否与外层滚动手势竞争。
