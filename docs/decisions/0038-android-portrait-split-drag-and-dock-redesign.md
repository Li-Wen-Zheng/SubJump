# 0038 - Android 竖屏分栏拖动条根治与竖屏底栏对称双行重构

- 日期：2027-01-02
- 版本：`com.subjump.tablet` `0.3.16` (`versionCode = 22`)
- 影响范围：仅 `E:\SubJump\android`（不动浏览器插件）

## 1. 标题与元信息

本记录归档安卓平板端 `0.3.16` 对竖屏模式下的两项集中精修：根治竖屏上下分栏拖动线偶发偏移/松手弹跳问题，以及重构竖屏底部控制栏为左右对称、功能聚类的双行布局。

## 2. 问题提出

用户在平板竖屏下验收时指出：
1. **竖屏上下调节分栏线仍有问题**：松手瞬间预览线会跳回中间或位置不准，且上下拖动范围与触控响应不够顺手。
2. **竖屏底栏排版杂乱**：原先第二行多个胶囊挤在左侧、右侧大片空白，且三挡倍速键与倍速滚轮被拆散在两行，视觉失衡。

## 3. 初始假设与备选方案

### 3.1 竖屏分栏拖动线异常
- **排查定位三处直接原因**：
  1. `SplitDragGuideOverlay` 中 `val ratio = previewRatio ?: 0.5f` 在松手后 `previewRatio` 置 `null`、`AnimatedVisibility` 退场淡出的 ~150ms 内，将预览线瞬间回退到 `0.5f`（屏幕正中），肉眼看到“松手线弹回中间”；
  2. `SplitDragHandle` 依赖 `onGloballyPositioned { positionInWindow() }` 计算绝对窗口坐标，在竖屏/状态栏/挖孔屏旋转切换时存在坐标基准误差；且 `awaitFirstDown` 未立即 `consume()`，手指微动易与上下相邻的 `GeckoView` / `LazyColumn` 竞争；
  3. 竖屏比例上限 `0.28..0.64` 偏窄。
- **最终方案**：因为拖动期间手柄本身保持静止（仅预览层移动），直接使用 `startRatio + (change.position - downPos) / usableSpan`（单指针 `down.id` 锁定 + 立即 `down.consume()`），彻底摆脱窗口坐标依赖与边界漂移；`SplitDragGuideOverlay` 记忆 `lastValidRatio` 杜绝退场跳回 `50%`；手柄加宽至 `22dp`，竖屏比例扩展至 `0.24..0.70`。

### 3.2 竖屏底栏排版重构
- **方案**：在平板竖屏（`880dp` 宽）下取消左侧堆叠的杂乱滚动条，重组为左右严格对称的 2 行功能岛：
  - **第 1 行**：左 `[首页 | 时钟]` — 中央高亮主控 `(上一句 | 播放/暂停 | 下一句 | 重播)` — 右 `[复习 | 设置]`；
  - **第 2 行**：左 `[0.5x | 1.0x | 1.5x | 倍速滚轮]`（倍速控制完整聚合）— 右 `[循环 | 句末停 | 遮译文 | 原网页]`（精听与视图控制完整聚合），仅在窄分屏 `< 560dp` 时自动启用横向滚动。

## 4. 排查与研究过程

检查 [SplitDragHandle.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt)、[MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt) 竖屏分栏代码与 [ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt) 竖屏双行实现，逐项确认上述根因并完成测算（OPPO Pad 竖屏逻辑宽 `880dp`，重构后第 1 行 ~641dp、第 2 行 ~530dp，左右对称且留白充裕）。

## 5. 最终方案

- [SplitDragHandle.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/SplitDragHandle.kt)：改用 `startRatio + (change.position - downPos) / usableSpan` 零偏移映射、`down.consume()` 独占触控、`lastValidRatio` 修复退场弹回 `50%`、`22dp` 触控条。
- [SettingsStore.kt](../../android/app/src/main/java/com/subjump/tablet/data/SettingsStore.kt)：竖屏分栏范围调整为 `0.24f..0.70f`。
- [MainActivity.kt](../../android/app/src/main/java/com/subjump/tablet/MainActivity.kt)：移除多余的 `stageOriginXPx/YPx` 窗口坐标追踪代码。
- [ControlDock.kt](../../android/app/src/main/java/com/subjump/tablet/ui/components/ControlDock.kt)：重构竖屏双行对称功能岛布局，所有按键保持固定宽度零挤压。
- [build.gradle.kts](../../android/app/build.gradle.kts)：升级至 `versionCode = 22`、`versionName = "0.3.16"`。

## 6. 验证结果

- `.\gradlew.bat testDebugUnitTest assembleRelease -Pabi=arm64-v8a`：全部单元测试、编译与 R8 Release 打包通过。
- `adb install -r`：成功安装 `0.3.16` (`versionCode = 22`) 至已连接平板。

## 7. 经验与后续风险

- `AnimatedVisibility` 退出动画期间，内部引用的可空状态（如 `previewRatio ?: 0.5f`）必须缓存上一次有效值 `lastValidRatio`，否则退场瞬间必然闪跳至默认值。
- 竖屏平板宽度（~880dp）介于手机与横屏平板之间，采用「左右对称双功能岛 + `Spacer(weight(1f))`」比「单侧堆叠横向滚动」观感整洁得多。
