<p align="center">
  <img src="extension/public/icon/128.png" alt="SubJump logo" width="96" height="96" />
</p>

<h1 align="center">SubJump</h1>

<p align="center">
  在 YouTube 与 B 站看视频时，逐句跳转、双语对照、倍速快捷键。
</p>

<p align="center">
  <a href="#这是什么">这是什么</a> ·
  <a href="#效果展示">效果展示</a> ·
  <a href="#安装与使用">安装与使用</a> ·
  <a href="#项目结构与作用">项目结构与作用</a> ·
  <a href="#许可">许可</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3b82f6.svg" alt="License: MIT" /></a>
  <a href="../../releases"><img src="https://img.shields.io/badge/release-v0.2.0-3b82f6.svg" alt="Release: v0.2.0" /></a>
  <img src="https://img.shields.io/badge/platform-Chrome%20%7C%20Edge-3b82f6.svg" alt="Platform: Chrome / Edge" />
  <img src="https://img.shields.io/badge/language-TypeScript-3178C6.svg" alt="TypeScript" />
</p>

## 这是什么

SubJump 是一个 Chrome / Edge 浏览器扩展，用来把 YouTube 和 B 站的视频变成可逐句学习的材料：

- **逐句跳转**：上一句 / 重播 / 下一句、句末自动暂停、单句循环
- **双语字幕**：播放器内显示当前句，右侧完整字幕栏；原文/译文顺序、字号可调
- **倍速快捷键**：Z / X / C 快速切换倍速，输入框和输入法内不触发
- **翻译**：Google / Chrome 内置 / DeepL / Azure / OpenAI 兼容 / LibreTranslate / 自定义 HTTP
- **悬停查词**：字幕里悬停或点击单词，用内置 SubDict 词库查音标和中文释义，可自动暂停/发音
- **离线视频**：按指定分辨率把当前视频和字幕下载到本地 IndexedDB，断网时仍可逐句播放；可导出到自选文件夹，也支持导入本地视频与字幕
- **本地优先**：不设账号、不依赖自有服务器；字幕、翻译和离线数据都在用户浏览器里完成

> 当前版本 `0.2.0`，还未提交 Chrome / Edge 商店；可以先按下面的开发者步骤构建并加载未打包扩展。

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

商店版本还在准备中。可以到 [Releases](../../releases) 下载 `subjump-0.2.0-chrome.zip` / `-edge.zip`，解压后按下面的步骤加载；也可以按「开发者」步骤自行构建。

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

构建完成后，把 `release/subjump-0.2.0-chrome` 加载到浏览器：

1. 打开 `chrome://extensions` 或 `edge://extensions`
2. 开启右上角「开发者模式」
3. 点「加载已解压的扩展程序」，选择 `release/subjump-0.2.0-chrome`（压缩包解压完后的文件夹）

### 基本操作

1. 打开一个带字幕的 YouTube 或 B 站视频
2. 右侧会出现字幕栏；用「上一句 / 重播 / 下一句」控制播放
3. Z / X / C 切换倍速；句末自动暂停、单句循环可在侧栏开关
4. 鼠标悬停字幕里的英文单词可以查词；设置页可改翻译引擎、字幕样式、快捷键和查词行为
5. 在设置页或离线库里可以管理已下载的视频

## 项目结构与作用

```
packages/core/         纯 TS：cue 索引、自动暂停、WBI、解析器、翻译队列/缓存
packages/contract/     glide.import/v1、glide.asset/v1、glide.bridge/v1（zod）
extension/
  wxt.config.ts        扩展清单、固定 ID、权限
  public/icon/         16/32/48/96/128 图标
  public/dict/         构建时从 SubDict 同步的词库（不进 Git）
  src/
    entrypoints/       background、youtube/bilibili（MAIN + isolated）、popup、options、library
    content/           控制器、快捷键
    providers/         YouTube / Bilibili 字幕 provider
    player/            DOM 播放器适配器
    translate/         翻译引擎与 background 代发协议
    media/             视频离线下载
    storage/           设置、离线视频
    dict/              查词客户端与 background 服务
    ui/                React 侧栏、字幕层、错误面板、查词卡
scripts/               icons、zip、bump、smoke、sync-subdict
docs/                  方案、ADR、research、隐私政策、商店清单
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
