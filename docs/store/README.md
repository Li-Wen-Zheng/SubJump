# 商店发布清单（v1.0）

> 首发 Edge，其次 Chrome。发布前逐项勾选；本文件不包含任何自动化提交。

## 包与版本

- [ ] `npm run compile` 全绿（typecheck / test / build）
- [ ] `npm run zip` 产出 `release/subjump-<version>-chrome.zip` 与 `-edge.zip`
- [ ] 固定扩展 ID：`emlkbpjbfcgkbibdkgcmjhlogeanneif`（manifest `key`）
- [ ] Edge 包复用 Chromium 构建；Firefox 后置

## 文案

- [ ] 名称：`SubJump — 字幕跳句`（不含 YouTube / Bilibili / Language Reactor 商标）
- [ ] 描述强调：逐句跳转、双语、倍速、离线视频库、本地优先
- [ ] 描述加入 "Works with YouTube / Bilibili. Not affiliated with Google LLC or Bilibili."
- [ ] 单一用途声明：为视频页提供逐句字幕导航、双语对照与离线播放

## 隐私与权限

- [ ] 隐私政策 URL：`docs/privacy-policy.md` 发布到 GitHub Pages / Cloudflare Pages
- [ ] 商店隐私表单：网站内容（字幕）— 是；个人身份信息 — 否；健康/财务/认证 — 否
- [ ] 权限理由：`storage`、4 个静态 host、可选 host 按需申请
- [ ] 确认无远程代码、无 `eval`、无分析 SDK
- [ ] 联系邮箱/GitHub Issues 已填入隐私政策

## 素材

- [ ] 图标 16/32/48/96/128（`extension/public/icon`）
- [ ] 截图 1280×800：B 站侧栏双语、YouTube 侧栏、离线视频库、设置页翻译、设置页快捷键
- [ ] 小型宣传图 440×280（可选）
- [ ] 功能演示 GIF/视频 ≤30s（可选）

## 审核备注（Reviewer notes）

- [ ] 测试视频与步骤；说明不登录 B 站时会走匿名旁路或提示登录
- [ ] 说明 YouTube 在部分网络/账号下 timedtext 返回空，扩展会提示而不是静默失败
- [ ] 说明翻译默认 Google，可在设置切换；Key 仅本地
- [ ] 说明离线视频与字幕仅保存在本机，可一键清除
- [ ] 提供「无字幕 / 失败 / 需登录」三种状态说明

## 发布后

- [ ] Edge 审核通过后，用同一包提交 Chrome
- [ ] 记录商店 URL、隐私政策 URL、版本
- [ ] 按方案退出条件评估是否启动 Glide 本地桥（连续 4 周、每周 ≥3 天真实使用）
