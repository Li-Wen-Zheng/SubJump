<p align="center">
  <img src="extension/public/icon/128.png" alt="SubJump logo" width="96" height="96" />
</p>

<h1 align="center">SubJump</h1>

<p align="center">
  在 YouTube 看视频时，逐句跳转、双语对照、倍速快捷键。
</p>

<p align="center">
  <a href="#这是什么">这是什么</a> ·
  <a href="#android-平板端">Android 平板端</a> ·
  <a href="#效果展示">效果展示</a> ·
  <a href="#安装与使用">安装与使用</a> ·
  <a href="#项目结构与作用">项目结构与作用</a> ·
  <a href="#许可">许可</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3b82f6.svg" alt="License: MIT" /></a>
  <a href="../../releases"><img src="https://img.shields.io/badge/extension-v0.3.1-3b82f6.svg" alt="Extension Release: v0.3.1" /></a>
  <a href="../../releases"><img src="https://img.shields.io/badge/android%20tablet-v0.3.29-10b981.svg" alt="Android Tablet: v0.3.29" /></a>
  <img src="https://img.shields.io/badge/platform-Chrome%20%7C%20Edge%20%7C%20Android%20Tablet-3b82f6.svg" alt="Platform: Chrome / Edge / Android Tablet" />
  <img src="https://img.shields.io/badge/language-TypeScript%20%7C%20Kotlin-3178C6.svg" alt="TypeScript & Kotlin" />
</p>

## 这是什么

SubJump 是一个 Chrome / Edge 浏览器扩展，用来把 YouTube 视频变成可逐句学习的材料：

- **逐句跳转**：上一句 / 重播 / 下一句、句末自动暂停、单句循环
- **双语字幕**：播放器内显示当前句，右侧完整字幕栏；原文/译文顺序、字号可调
- **倍速快捷键**：Z / X / C 快速切换倍速，输入框和输入法内不触发
- **翻译**：Google / Chrome 内置 / DeepL / Azure / OpenAI 兼容 / LibreTranslate / 自定义 HTTP
- **悬停查词**：字幕里悬停或点击单词，用内置 SubDict 词库查音标和中文释义，可自动暂停/发音
- **离线视频**：按指定分辨率把当前视频和字幕下载到本地 IndexedDB，断网时仍可逐句播放；可导出到自选文件夹，也支持导入本地视频与字幕
- **本地优先**：不设账号、不依赖自有服务器；字幕、翻译和离线数据都在用户浏览器里完成

> 当前桌面扩展版本 `0.3.1`，安卓平板原生版 `0.3.29`，安装包均可直接在 [Releases](../../releases) 下载。

## Android 平板端

除桌面浏览器扩展外，SubJump 现已提供专为安卓平板打造的原生 App（Kotlin + Jetpack Compose + GeckoView），支持 **120Hz 高刷、全新 T2-A 琥珀跃迁图标与 120Hz 斜切追逐开屏动效、横竖屏自适应精听**：

- **120Hz 原生发现页 + 零跳变斜切开屏**：首帧像素对齐系统开屏并丝滑衔接主界面；本地缓存秒开首页流、屏蔽 Shorts 与广告横幅、支持最近 16 条精听续播与系统分享/链接直达
- **横竖屏双栏精听**：支持视频与字幕栏实时跟手拖拽调比例、横屏左右互换、视频上下留白比例自定义（默认上 1/3 · 下 2/3）
- **苹果闹钟式倍速滚轮 + 三挡快捷倍速**：支持上下滑动微调倍速，底部内置默认 `0.5x / 1.0x / 1.5x` 三挡一键切换（均可在设置内自定义）
- **多句 A-B 区间循环 + 跟读录音对比（Shadowing）**：支持单句/多句 A-B 循环（长按设终点 B、顶部 `-1句 / +1句` 快速微调）与字幕栏内置录音棚「原声 → 录音」连续对比
- **非当前字幕暗淡聚焦 + 60fps 逐词高亮**：支持盲听遮译文、智能断句、自动跳广告、句末自动停顿与外接键盘快捷键
- **自由浮窗查词 + 流式 AI 逐词拆解**：内置 SubDict 离线词典（含短语下划线识别），查词浮窗可自由拖拽、缩放与调字号；AI 支持 SSE 流式秒出「逐词拆解 / 拆分主干」与本地 SQLite 缓存
- **5 款免费机器翻译 + 安全加密与备份**：内置 Google / 必应微软 / 火山 / 彩云小译 / Yandex 免费翻译（自动故障切换），API Key 使用 Android Keystore AES-256-GCM 静态加密；支持 Glide SRS 复习本与系统文件 JSON / Anki `.tsv` 导入导出
- **YouTube 规则热更新与自动回滚**：内置 `android/rules/yt-rules.json` 规则热更机制，YouTube 改版时无需重装 APK 即可自动同步修复，异常时自动回滚内置规则，并配有每日 GitHub Actions 金丝雀巡检

### 下载与安装（Android 平板）

1. 前往 [Releases](../../releases) 下载最新的 `subjump-tablet-0.3.29-arm64.apk`
2. 在安卓平板上直接安装即可使用（推荐 Android 10+、arm64-v8a 平板）

### 自行构建 Android 平板版

```bash
npm run android:bridge   # 构建 GeckoView 桥接脚本、同步默认规则与离线词典
cd android
./gradlew assembleRelease -Pabi=arm64-v8a
# 产物：android/app/build/outputs/apk/release/app-release.apk
```

## 效果展示

下面是实际使用截图，覆盖悬停查词、智能断句、翻译引擎、快捷键和离线视频。

<p align="center">
  <img src=".screenshots/效果展示.gif" alt="SubJump 逐句字幕与双语对照" width="100%" />
</p>

| 悬停查词 | 智能断句 / 自动跳广告 |
|---|---|
| <img src=".screenshots/鼠标放置，视频暂停出释意.png" alt="悬停查词" width="420" /> | <img src=".screenshots/智能断句合并句子，自动跳广告.png" alt="智能断句与自动跳广告" width="420" /> |
| 鼠标放到单词上，视频自动暂停并弹出释义。 | 自动合并被拆开的句子，自动跳过视频广告。 |

| 多翻译引擎 | 快捷键自定义 |
|---|---|
| <img src=".screenshots/翻译多种多样.png" alt="多翻译引擎" width="420" /> | <img src=".screenshots/多样快捷键，支持自定义.png" alt="快捷键自定义" width="420" /> |
| Google / Chrome 内置 / DeepL / Azure / OpenAI 兼容 / LibreTranslate / 自定义 HTTP。 | 上一句、重播、下一句、自动暂停、循环和倍速都能改。 |

| 离线视频 | 逐词高亮 |
|---|---|
| <img src=".screenshots/可下载，离线反复观看.png" alt="离线视频" width="420" /> | <a href=".screenshots/逐词高亮.gif"><img src=".screenshots/word-highlight-cover.png" alt="逐词高亮演示" width="420" /></a> |
| 视频和字幕存到 IndexedDB，断网也能逐句看。 | 点击封面查看逐词高亮演示（18.7 MB GIF）。 |

## 安装与使用

### 普通用户

商店版本还在准备中。可以到 [Releases](../../releases) 下载 `subjump-0.3.1-chrome.zip` / `-edge.zip`，解压后按下面的步骤加载；也可以按「开发者」步骤自行构建。

### 开发者

环境要求：Node ≥ 22。词库是独立项目 **SubDict**，默认从 `../SubDict` 同步，请把两个仓库放在同一级目录：

```
workspace/
├─ SubJump/
└─ SubDict/
```

```bash
git clone <SubJump 仓库地址>
git clone <SubDict 仓库地址>
cd SubJump
npm install
npm run dict:sync   # 从 ../SubDict 同步词库
npm run dev         # WXT 开发模式
```

常用命令：

```bash
npm run build       # 构建扩展
npm run typecheck
npm test
npm run lint
npm run zip         # 打包 chrome + edge，并解压到 release/
npm run smoke       # Playwright 加载扩展（默认 Edge）
```

> Windows PowerShell 如果 `npm.ps1` 被执行策略拦截，把 `npm` 换成 `npm.cmd`。

构建完成后，把 `release/subjump-0.3.1-chrome` 加载到浏览器：

1. 打开 `chrome://extensions` 或 `edge://extensions`
2. 开启右上角「开发者模式」
3. 点「加载已解压的扩展程序」，选择 `release/subjump-0.3.1-chrome`（压缩包解压完后的文件夹）

### 基本操作

1. 打开一个带字幕的 YouTube 视频
2. 右侧会出现字幕栏；用「上一句 / 重播 / 下一句」控制播放
3. Z / X / C 切换倍速；句末自动暂停、单句循环可在侧栏开关
4. 鼠标悬停字幕里的英文单词可以查词；设置页可改翻译引擎、字幕样式、快捷键和查词行为
5. 在设置页或离线库里可以管理已下载的视频

## 项目结构与作用

```
packages/core/         纯 TS：cue 索引、自动暂停、解析器、翻译队列/缓存
packages/contract/     glide.import/v1、glide.asset/v1、glide.bridge/v1（zod）
extension/
  wxt.config.ts        扩展清单、固定 ID、权限
  public/icon/         16/32/48/96/128 图标
  public/dict/         构建时从 SubDict 同步的词库（不进 Git）
  src/
    entrypoints/       background、youtube（MAIN + isolated）、popup、options、library
    content/           控制器、快捷键
    providers/         YouTube 字幕 provider
    player/            DOM 播放器适配器
    translate/         翻译引擎与 background 代发协议
    media/             视频离线下载
    storage/           设置、离线视频
    dict/              查词客户端与 background 服务
    ui/                React 侧栏、字幕层、错误面板、查词卡
android/               Android 平板原生应用（Kotlin + Jetpack Compose + GeckoView）
  app/                 平板主应用、SQLite 词库与 SRS 复习、离线词典、TTS 与流式 AI
  bridge/              注入 GeckoView 的 YouTube 桥接与字幕叠加层脚本（TypeScript）
  rules/               yt-rules.json（YouTube 页面与字幕适配热更新规则）
scripts/               icons、zip、bump、smoke、sync-subdict、build-android-bridge、canary-youtube
docs/                  方案、ADR、决策记录（0001–0054）、隐私政策、商店清单
```

各部分的作用：

- **`packages/core`**：平台无关的纯逻辑，方便单测和复用
- **`packages/contract`**：跨项目数据契约，保证导出格式稳定
- **`extension`**：WXT + React 扩展本体，按站点、播放器、翻译、UI 分层
- **`scripts`**：构建、打包、冒烟测试和词库同步
- **`docs`**：项目方案、ADR、调研、隐私政策和商店发布清单

相关项目：

- **SubDict** — 独立词库项目，提供 `dict_v0.4.1.db` / `dict_v0.4.1.json.gz` 与查词逻辑

## 许可

本项目代码采用 **MIT License**：任何人（包括商业公司）都可以免费使用、修改、分发、再许可和销售本软件的副本，只需保留版权声明与许可证声明。

- 许可证全文：[LICENSE](LICENSE)
- 词库数据来自独立项目 **SubDict**，同样采用 MIT；第三方来源与署名见其 `data/ATTRIBUTIONS.md`
- 版权人：SubJump
- 说明：MIT 是 OSI 认可的开源许可证，GitHub 会自动识别并显示 MIT 徽章。

### 后续更新



- 补齐商店素材、隐私政策 URL 和联系信息，完成 Edge/Chrome 上架
- 改进离线视频的存储管理、兼容性和清理策略
- 继续打磨字幕侧栏、全屏抽屉和小屏布局
- 评估与本地复习工具联动
- 保持 MIT 许可和第三方署名

欢迎通过 Issue 反馈问题，也欢迎 PR。

</details>
