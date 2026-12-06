# ADR-0001：技术栈选择 WXT + React 19 + TypeScript

- 状态：已采纳
- 日期：2026-12-05
- 相关：方案 4.6 / 5.2

## 背景

需要 MV3 扩展，同时支持 YouTube 与 B 站、MAIN world 取数、Shadow DOM UI、虚拟列表与单元测试。Plasmo 自 2025 年实质停更；CRXJS 仅备选；asbplayer 已验证 WXT + React 的可行性。

## 决策

- WXT 0.21.x + React 19 + TypeScript + Vite 7 + Vitest。
- npm workspaces 管理 `packages/core`、`packages/contract`、`extension`。
- 不引入 `webextension-polyfill`，统一使用 WXT 的 `browser`。
- 参考 asbplayer 的分层思路，不复制其 AGPL 代码。

## 结果

- `wxt prepare` 生成类型与 `@` 别名；源码集中在 `extension/src`。
- 锁定 Vite 7 + `@wxt-dev/module-react` 1.1.3，避免 plugin-react 6 与 Vite 7 的 `vite/internal` 不兼容。
- 构建产物可通过 `npm run build` / `npm run zip` 验证。
