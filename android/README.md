# SubJump Tablet（Android 平板端）

专为安卓大屏平板（如 OPPO Pad Air 5）设计的 **Kotlin + Jetpack Compose + Mozilla GeckoView** YouTube 字幕精听与词汇复习工具（支持原生 Google / YouTube Premium 账号登录、内置离线 `SubDict` 词典，交互与动效对齐桌面 Chrome 插件）。

## 功能概览

1. **120Hz 原生发现页 & YouTube 深度优化**：
   - 默认石墨主题，提供 **石墨 / 深海 / 暖纸** 三套精选配色（2 深 1 浅）。
   - 宽屏左侧导航栏集成发现/订阅/历史/稍后与最近 16 条精听续播历史，竖屏使用底部导航；彻底屏蔽 Shorts 入口（访问 `/shorts/` 自动转跳 `/watch`）；隐藏广告横幅、Playables、结尾卡片与水印。
   - 支持系统 **分享（`ACTION_SEND`）** 与 **直接打开链接（`ACTION_VIEW`）** 两种方式一键进入精听。
2. **平板精听分栏（进入 `/watch` 自动开启，支持横竖屏拖拽比例）**：
   - **视频层**：平衡双语字幕浮层（轻磨砂 / 柔暗底 / 渐隐带 / 纯透明 4 种底板、译文毛玻璃偷看、60fps 逐词高亮与点击查词），自动跳过可跳过广告与贴片横幅。
   - **字幕栏**：原生 Compose 双语字幕栏（按需滚动 / 逐句居中 / 连续滚动、SubDict 短语虚线下划线、句内搜索、译文遮罩、快捷设置、连选词组、AI 逐词拆解/拆分主干且本地 SQLite 持久化缓存）。
   - **多句 A-B 区间循环**：支持单句循环与多句 A-B 区间循环（长按设终点 B，顶部 A-B 工具条可 `-1句 / +1句` 快速微调区间）。
   - **跟读录音对比（Shadowing）**：字幕栏内置轻量录音棚（动态申请麦克风权限），支持实时音量条、录音回放与「原声 → 录音」连续对比。
   - **控制底栏**：上一句 / 重播（长按慢速单句重播） / 播放暂停 / 下一句 / 倍速 / 循环 / 句末停 / 复习 / 设置，并支持外接键盘快捷键（`Space`/`A`/`D`/`R`/`L`/`P`/`B`/`H`/`V`/`M`）。
3. **离线 SubDict 词典 + Glide SRS 复习本**：
   - 内置 `SubDict v0.4.1` 索引化 SQLite 词典，离线毫秒级查词、词形还原、不规则动词与短语回退。
   - 本地 SQLite（WAL 模式）持久化 + **Glide SRS 间隔记忆调度** + 3D 闪卡 + 在线/离线多级 TTS 发音（带 AudioFocus 管理）+ 一键跳回原视频时间戳。
   - 基于 Android SAF 的系统文件导入导出（支持完整 JSON 备份与 Anki `.tsv` 导出，同时保留剪贴板快捷通道）。
4. **多引擎翻译与安全收口**：
   - 支持 **Google / 必应微软 / 火山 / 彩云 / Yandex** 5 种免费翻译引擎（内置自动故障切换）与 **OpenAI 兼容 / Gemini 原生** AI API。
   - API Key 使用 Android Keystore AES-256-GCM 静态加密并排除在系统自动备份之外；网络配置默认强制 HTTPS，仅对本地 `localhost`/`127.0.0.1`（如 Ollama）放行明文 HTTP。

---

## 构建与打包

在仓库根目录 `E:\SubJump` 执行：

```powershell
# 1. 构建共享的 @subjump/core 桥接脚本并同步离线 SubDict 词典资产
npm.cmd run android:bridge

# 2. 运行 Android 单元测试并编译 APK
cd E:\SubJump\android
.\gradlew.bat testDebugUnitTest assembleDebug

# 3. 面向 arm64 平板打精简 Release 包（若存在 android/keystore.properties 则自动使用正式签名）
.\gradlew.bat assembleRelease -Pabi=arm64-v8a
```

可选发布签名配置 `android/keystore.properties`（不要提交到 Git）：

```properties
storeFile=release.jks
storePassword=...
keyAlias=...
keyPassword=...
```
