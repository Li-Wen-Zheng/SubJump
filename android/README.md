# SubJump Tablet（Android 平板端）

专为安卓大屏平板（如 OPPO Pad Air 5）设计的 **Kotlin + Jetpack Compose + Mozilla GeckoView** YouTube 字幕精听与词汇复习工具（支持原生 Google / YouTube Premium 账号登录、内置离线 `SubDict` 词典，交互与动效对齐桌面 Chrome 插件）。

## 功能概览

1. **YouTube 整页深度优化**：默认石墨主题，提供四套深色与两套浅色主题。宽屏侧栏包含导航和续播，竖屏用底部导航；彻底屏蔽 Shorts 推荐栏/侧栏入口（访问 `/shorts/` 自动转跳 `/watch`）；隐藏广告横幅、Playables、结尾卡片与水印。
2. **平板学习分栏（进入 `/watch` 自动开启，可一键切回原网页）**：
   - **左侧**：干净视频播放器，内置贴合最宽行的平衡双语字幕浮层（支持轻磨砂 / 柔暗底 / 渐隐带 / 纯透明 4 种底板、译文毛玻璃精听偷看、60fps 逐词高亮与直接点击查词），自动跳过可跳过广告与贴片横幅。
   - **右侧**：原生 Jetpack Compose 双语字幕栏（对齐桌面插件的「按需滚动 / 逐句居中 / 连续滚动」三种滚动动效、SubDict 2,275 条短语自动虚线下划线识别、句内搜索、单句复制与循环、快捷动效设置浮层、「选词组」与「AI 拆搭配」）。
   - **底部**：极简线性图标控制栏（上一句 / 重播 / 播放暂停 / 下一句 / 倍速 / 循环 / 句末停 / 双语 / 视频字幕 / 复习 / 设置）。
3. **离线 SubDict 词典 + 复习本（单词 / 词组 / 固定搭配）**：
   - 内置 `SubDict v0.4.1`（91,610 词条 + 2,275 词组），0ms 离线查词、词形还原、不规则动词与短语回退单词。
   - 本地 SQLite 持久化 + **SM-2 遗忘曲线间隔复习** + 3D 翻转闪卡 + Android TTS 朗读 + 一键跳回原视频时间戳 + JSON 导入导出。
4. **多 API 接入**：
   - 整片字幕默认支持 **Google 免费翻译**，也可切换至 **OpenAI 兼容接口（DeepSeek / OpenAI / 硅基流动 / 本地 Ollama 等）** 或 **Google Gemini 原生 API**，并支持一键测试连接。

---

## 平板显示设置

- 在“设置 → 字幕与滚动”选择横屏或竖屏字号，分别调整字幕栏和视频内字幕。播放页的快捷设置只改当前方向。升级后两套字号初始值沿用旧设置。
- “设置 → 外观与布局 → 优先使用 120 Hz”默认开启。应用向窗口和视频画面请求高刷新率，系统仍可能在静止时降频。关闭后交由系统调度。
- 竖屏播放键位于底栏正中，重播紧接下句。横竖屏分隔线均可拖动，双击恢复该方向的默认比例。

## 构建与打包

在仓库根目录 `E:\SubJump` 执行：

```powershell
# 1. 构建共享的 @subjump/core 桥接脚本并同步离线 SubDict 词典资产
npm.cmd run android:bridge

# 2. 编译 Debug APK（含 arm64-v8a + x86_64，兼顾真机与电脑模拟器）并运行单元测试
cd E:\SubJump\android
.\gradlew.bat testDebugUnitTest assembleDebug

# 3. 仅面向 OPPO Pad Air 5 真机打精简单架构包（体积直降约一半）
.\gradlew.bat assembleDebug -Pabi=arm64-v8a
```

编译产物位于：
`E:\SubJump\android\app\build\outputs\apk\debug\app-debug.apk`
