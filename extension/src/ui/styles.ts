import { DICT_HOVER_CSS } from './dict-styles';

export const UI_STYLES = `
:host {
  all: initial;
}
.sj-root {
  color-scheme: light;
  --sj-bg: #ffffff;
  --sj-surface: #f8fafc;
  --sj-card: #ffffff;
  --sj-hover: #f1f5f9;
  --sj-border: rgba(15, 23, 42, 0.085);
  --sj-border-strong: rgba(15, 23, 42, 0.16);
  --sj-text: #0f172a;
  --sj-passed: #1e293b;
  --sj-upcoming: #94a3b8;
  --sj-dim: #64748b;
  --sj-accent: #2563eb;
  --sj-accent-soft: rgba(37, 99, 235, 0.09);
  --sj-past-bg: rgba(37, 99, 235, 0.035);
  --sj-current-bg: rgba(37, 99, 235, 0.085);
  --sj-current-border: rgba(37, 99, 235, 0.26);
  --sj-word-past: #0f172a;
  --sj-word-active-bg: rgba(37, 99, 235, 0.14);
  --sj-word-active-text: #1d4ed8;
  --sj-ok: #16a34a;
  --sj-danger: #e11d48;
  --sj-fullscreen-bg: rgba(255, 255, 255, 0.94);
  --sj-popover-bg: rgba(255, 255, 255, 0.95);
  --sj-accent-solid: #2563eb;
  --sj-accent-glow: rgba(37, 99, 235, 0.25);
  --sj-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(241, 245, 249, 0.88));
  --sj-glass-border: rgba(15, 23, 42, 0.11);
  --sj-glass-highlight: rgba(255, 255, 255, 0.95);
  --sj-glass-sheen: rgba(37, 99, 235, 0.14);
  --sj-pill-track: rgba(15, 23, 42, 0.055);
  --sj-seg-pill-bg: linear-gradient(180deg, #ffffff, #f3f6fc);
  --sj-seg-pill-border: rgba(37, 99, 235, 0.18);
  --sj-switch-track: rgba(15, 23, 42, 0.16);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.5;
  color: var(--sj-text);
  pointer-events: none;
  display: contents;
}
.sj-root[data-theme="dark"] {
  color-scheme: dark;
  --sj-bg: #13161c;
  --sj-surface: #191d25;
  --sj-card: #1f242e;
  --sj-hover: #232834;
  --sj-border: rgba(255, 255, 255, 0.085);
  --sj-border-strong: rgba(255, 255, 255, 0.17);
  --sj-text: #f3f4f6;
  --sj-passed: #e2e8f0;
  --sj-upcoming: #64748b;
  --sj-dim: #94a3b8;
  --sj-accent: #60a5fa;
  --sj-accent-soft: rgba(96, 165, 250, 0.15);
  --sj-past-bg: rgba(255, 255, 255, 0.025);
  --sj-current-bg: rgba(96, 165, 250, 0.12);
  --sj-current-border: rgba(96, 165, 250, 0.32);
  --sj-word-past: #f8fafc;
  --sj-word-active-bg: rgba(96, 165, 250, 0.22);
  --sj-word-active-text: #93c5fd;
  --sj-ok: #4ade80;
  --sj-danger: #fb7185;
  --sj-fullscreen-bg: rgba(19, 22, 28, 0.93);
  --sj-popover-bg: rgba(23, 27, 35, 0.94);
  --sj-accent-solid: #3b82f6;
  --sj-accent-glow: rgba(96, 165, 250, 0.36);
  --sj-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.09), rgba(255, 255, 255, 0.03));
  --sj-glass-border: rgba(255, 255, 255, 0.13);
  --sj-glass-highlight: rgba(255, 255, 255, 0.16);
  --sj-glass-sheen: rgba(255, 255, 255, 0.22);
  --sj-pill-track: rgba(255, 255, 255, 0.07);
  --sj-seg-pill-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.07));
  --sj-seg-pill-border: rgba(255, 255, 255, 0.2);
  --sj-switch-track: rgba(148, 163, 184, 0.26);
}
.sj-root * { box-sizing: border-box; }

/* 共享玻璃态扫光伪元素，避免重复规则 */
.sj-pop-btn,
.sj-dock-btn,
.sj-button,
.sj-media-btn {
  position: relative;
  overflow: hidden;
  appearance: none;
  cursor: pointer;
}
.sj-pop-btn::after,
.sj-dock-btn::after,
.sj-button::after,
.sj-media-btn::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at var(--sj-mx, 50%) var(--sj-my, 50%), var(--sj-glass-sheen), transparent 65%);
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.sj-pop-btn:hover:not(:disabled)::after,
.sj-dock-btn:hover:not(:disabled)::after,
.sj-button:hover:not(:disabled)::after,
.sj-media-btn:hover:not(:disabled)::after {
  opacity: 1;
}

/* ---------- 播放器内单句字幕 ---------- */
.sj-overlay {
  position: absolute;
  left: 50%;
  bottom: 66px;
  transform: translateX(-50%);
  width: max-content;
  max-width: 88%;
  text-align: center;
  pointer-events: none;
  z-index: 30;
  transition: background 150ms ease, padding 150ms ease, border-radius 150ms ease;
}
.sj-overlay-inner {
  display: flex;
  flex-direction: column;
  gap: 3px;
  animation: sj-cue-enter 160ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes sj-cue-enter {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
.sj-overlay[data-bg="transparent"] {
  background: transparent;
  padding: 4px 10px;
}
.sj-overlay[data-bg="frosted"] {
  background: rgba(18, 20, 24, var(--sj-ov-opacity, 0.28));
  backdrop-filter: blur(10px);
  padding: 7px 16px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.sj-overlay[data-bg="soft-pill"] {
  background: rgba(0, 0, 0, var(--sj-ov-opacity, 0.45));
  padding: 7px 16px;
  border-radius: 8px;
}
.sj-overlay[data-bg="gradient"] {
  background: linear-gradient(
    90deg,
    transparent,
    rgba(0, 0, 0, var(--sj-ov-opacity, 0.45)) 14%,
    rgba(0, 0, 0, var(--sj-ov-opacity, 0.45)) 86%,
    transparent
  );
  padding: 7px 28px;
}
.sj-overlay-original {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
  text-wrap: balance;
  font-size: var(--sj-subtitle-size, 22px);
  font-weight: 600;
  line-height: 1.38;
  color: #ffffff;
  text-shadow:
    0 0 2px rgba(0, 0, 0, 0.95),
    0 1px 4px rgba(0, 0, 0, 0.9),
    1px 0 3px rgba(0, 0, 0, 0.85),
    -1px 0 3px rgba(0, 0, 0, 0.85),
    0 -1px 3px rgba(0, 0, 0, 0.85);
}
.sj-overlay-translation {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
  text-wrap: balance;
  font-size: calc(var(--sj-subtitle-size, 22px) * 0.78);
  font-weight: 500;
  line-height: 1.38;
  color: rgba(241, 245, 249, 0.92);
  text-shadow:
    0 0 2px rgba(0, 0, 0, 0.95),
    0 1px 4px rgba(0, 0, 0, 0.9),
    1px 0 3px rgba(0, 0, 0, 0.85),
    -1px 0 3px rgba(0, 0, 0, 0.85);
  transition: filter 150ms ease;
}
.sj-overlay-translation.is-loading { color: rgba(255, 255, 255, 0.52); letter-spacing: 2px; }
.sj-overlay-translation.is-blurred { filter: blur(5px); pointer-events: auto; cursor: help; }
.sj-overlay-translation.is-blurred:hover { filter: blur(0); }

/* 词级主次高亮 */
.sj-word {
  display: inline;
  padding: 0 2px;
  border-radius: 4px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  transition: color 120ms ease, background 120ms ease, border-color 120ms ease;
}
.sj-overlay .sj-word.is-upcoming { color: rgba(255, 255, 255, 0.56); }
.sj-overlay .sj-word.is-past { color: rgba(255, 255, 255, 0.96); }
.sj-overlay[data-hl="soft-tint"] .sj-word.is-active {
  color: #ffffff;
  background: rgba(59, 130, 246, 0.42);
}
.sj-overlay[data-hl="underline"] .sj-word.is-active {
  color: #93c5fd;
  border-bottom: 2px solid #60a5fa;
  border-radius: 0;
}

/* 侧栏收起时，播放器右上角的迷你微浮条 */
.sj-player-mini {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 4px;
  border-radius: 999px;
  background: rgba(15, 18, 24, 0.66);
  backdrop-filter: blur(14px) saturate(150%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.18);
  pointer-events: auto;
  z-index: 31;
  opacity: 0.72;
  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.sj-player-mini:hover { opacity: 1; }
.sj-mini-sep {
  width: 1px;
  height: 14px;
  margin: 0 2px;
  background: rgba(255, 255, 255, 0.2);
}
.sj-mini-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: rgba(255, 255, 255, 0.86);
  width: 28px;
  height: 28px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition:
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 160ms ease,
    border-color 160ms ease,
    box-shadow 160ms ease,
    color 160ms ease;
}
.sj-mini-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  border-color: rgba(255, 255, 255, 0.2);
  color: #fff;
}
.sj-mini-btn:active { transform: scale(0.9); }
.sj-mini-btn.is-active {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(191, 219, 254, 0.5);
  box-shadow: 0 0 12px rgba(96, 165, 250, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.4);
  color: #fff;
}
.sj-mini-expand {
  color: #93c5fd;
}

@media (max-width: 900px) {
  .sj-overlay { bottom: 54px; }
}

/* ---------- 右侧字幕栏 ---------- */
.sj-sidebar {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--sj-bg);
  color: var(--sj-text);
  border: 1px solid var(--sj-border);
  overflow: hidden;
  pointer-events: auto;
}
:host([data-mode="embedded"]) .sj-sidebar {
  border-radius: 14px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}
.sj-root[data-theme="dark"] .sj-sidebar {
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.38);
}
:host([data-mode="floating"]) .sj-sidebar {
  border-radius: 0;
  border-top: none;
  border-right: none;
  border-bottom: none;
  box-shadow: -8px 0 28px rgba(0, 0, 0, 0.25);
}
:host([data-mode="fullscreen"]) .sj-sidebar {
  left: auto;
  width: min(34vw, 600px);
  min-width: 320px;
  background: var(--sj-fullscreen-bg);
  backdrop-filter: blur(14px);
  border-radius: 0;
  border-top: none;
  border-right: none;
  border-bottom: none;
  box-shadow: -12px 0 40px rgba(0, 0, 0, 0.35);
}

.sj-resizer {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  pointer-events: auto;
  z-index: 3;
}
.sj-resizer:hover { background: var(--sj-accent-soft); }
:host([data-mode="embedded"]) .sj-resizer,
:host([data-mode="fullscreen"]) .sj-resizer { display: none; }

.sj-header {
  position: relative;
  padding: 9px 11px;
  background: var(--sj-surface);
  border-bottom: 1px solid var(--sj-border);
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.sj-head-row {
  display: flex;
  align-items: center;
  gap: 5px;
}
.sj-track-box {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  background: var(--sj-bg);
  border: 1px solid var(--sj-border);
  border-radius: 9px;
  padding: 4px 8px;
  transition: border-color 150ms ease;
}
.sj-track-box:focus-within { border-color: var(--sj-accent); }
.sj-track-placeholder {
  font-size: 12.5px;
  color: var(--sj-dim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sj-select {
  width: 100%;
  border: none;
  background: transparent;
  color: var(--sj-text);
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  outline: none;
  cursor: pointer;
}
.sj-select option { background: var(--sj-bg); color: var(--sj-text); }
.sj-pos {
  color: var(--sj-dim);
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  padding: 2px 6px;
  border-radius: 999px;
  background: var(--sj-pill-track);
  white-space: nowrap;
}
.sj-icon-btn {
  position: relative;
  overflow: hidden;
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sj-dim);
  width: 28px;
  height: 28px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: 0 0 auto;
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 160ms ease,
    border-color 160ms ease,
    box-shadow 180ms ease,
    color 160ms ease;
}
.sj-icon-btn:hover {
  background: var(--sj-glass-bg);
  border-color: var(--sj-glass-border);
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight);
  color: var(--sj-text);
}
.sj-icon-btn:active { transform: scale(0.9); }
.sj-icon-btn.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.26), rgba(96, 165, 250, 0.13));
  border-color: rgba(96, 165, 250, 0.45);
  box-shadow: 0 0 12px var(--sj-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.25);
  color: var(--sj-accent);
}

/* 紧凑单行媒体工具栏 */
.sj-media-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: nowrap;
  min-width: 0;
}
.sj-media-split {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  border-radius: 999px;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight), 0 1px 4px rgba(0, 0, 0, 0.08);
  overflow: hidden;
  min-width: 0;
  flex: 0 1 auto;
}
.sj-quality-select {
  appearance: none;
  border: none;
  border-right: 1px solid var(--sj-border);
  background-color: transparent;
  color: var(--sj-dim);
  padding: 4px 18px 4px 8px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.25;
  cursor: pointer;
  outline: none;
  background-image: linear-gradient(45deg, transparent 50%, currentColor 50%),
    linear-gradient(135deg, currentColor 50%, transparent 50%);
  background-position: calc(100% - 9px) 50%, calc(100% - 5px) 50%;
  background-size: 4px 4px, 4px 4px;
  background-repeat: no-repeat;
}
.sj-quality-select:hover:not(:disabled) { color: var(--sj-accent); }
.sj-quality-select:disabled { opacity: 0.45; cursor: default; }
.sj-quality-select option { background: var(--sj-bg); color: var(--sj-text); }

.sj-media-btn {
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-dim);
  border-radius: 999px;
  padding: 3.5px 9px;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.35;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  flex-shrink: 0;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight), 0 1px 4px rgba(0, 0, 0, 0.08);
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 160ms ease,
    box-shadow 160ms ease,
    color 160ms ease;
}
.sj-media-split-btn {
  border: none;
  background: transparent;
  box-shadow: none;
  border-radius: 0 999px 999px 0;
  padding: 3.5px 9px 3.5px 7px;
  min-width: 0;
  flex-shrink: 1;
}
.sj-media-split-btn > span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.sj-media-btn:hover:not(:disabled) {
  border-color: var(--sj-accent);
  color: var(--sj-accent);
  box-shadow: 0 0 12px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-media-split-btn:hover:not(:disabled) {
  box-shadow: none;
  color: var(--sj-accent);
}
.sj-media-btn:active:not(:disabled) { transform: scale(0.95); }
.sj-media-btn.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.25), rgba(96, 165, 250, 0.13));
  border-color: rgba(96, 165, 250, 0.45);
  color: var(--sj-accent);
  font-weight: 600;
}
.sj-media-btn:disabled { opacity: 0.45; cursor: default; }
.sj-media-lib { margin-left: auto; }

.sj-progress-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: transparent;
}
.sj-progress-fill {
  height: 100%;
  background: var(--sj-accent);
  opacity: 0.85;
  transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.sj-notice {
  padding: 5px 8px;
  border-radius: 7px;
  background: var(--sj-accent-soft);
  color: var(--sj-accent);
  font-size: 11.5px;
}

.sj-search-row {
  display: flex;
  align-items: center;
  gap: 5px;
}
.sj-search-input {
  flex: 1;
  min-width: 0;
  background: var(--sj-bg);
  color: var(--sj-text);
  border: 1px solid var(--sj-border);
  border-radius: 8px;
  padding: 5px 9px;
  font-size: 12.5px;
  font-family: inherit;
}
.sj-search-input:focus { outline: none; border-color: var(--sj-accent); }
.sj-search-count {
  font-size: 11px;
  color: var(--sj-accent);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.sj-search-clear { width: 22px; height: 22px; }

/* ---------- 分栏快捷设置浮层（Liquid Glass） ---------- */
.sj-popover {
  position: absolute;
  top: 48px;
  left: 10px;
  right: 10px;
  z-index: 20;
  background: var(--sj-popover-bg);
  backdrop-filter: blur(20px) saturate(155%);
  border: 1px solid var(--sj-glass-border);
  border-radius: 14px;
  padding: 10px 11px 12px;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.3), inset 0 1px 0 var(--sj-glass-highlight);
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: calc(100% - 96px);
  overflow-y: auto;
  animation: sj-pop-enter 160ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes sj-pop-enter {
  from { opacity: 0; transform: translateY(-4px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
.sj-pop-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sj-pop-close { width: 26px; height: 26px; }
.sj-pop-pane {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sj-pop-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 11px;
  background: var(--sj-card);
  border: 1px solid var(--sj-border);
}
.sj-pop-group-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--sj-dim);
  padding-bottom: 4px;
  border-bottom: 1px solid var(--sj-border);
}
.sj-pop-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  transition: opacity 150ms ease;
}
.sj-pop-row.is-muted { opacity: 0.52; }
.sj-pop-label { color: var(--sj-dim); white-space: nowrap; }
.sj-pop-val {
  color: var(--sj-accent);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  min-width: 34px;
  text-align: right;
}
.sj-pop-range {
  -webkit-appearance: none;
  appearance: none;
  flex: 1;
  min-width: 0;
  height: 5px;
  border-radius: 999px;
  outline: none;
  cursor: pointer;
  background: linear-gradient(
    90deg,
    var(--sj-accent) 0%,
    var(--sj-accent) var(--sj-range-pct, 50%),
    var(--sj-border-strong) var(--sj-range-pct, 50%),
    var(--sj-border-strong) 100%
  );
}
.sj-pop-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: radial-gradient(circle at 30% 30%, #ffffff, #e2e8f0);
  border: 2px solid var(--sj-accent);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.26), inset 0 1px 1px #ffffff;
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 160ms ease;
}
.sj-pop-range:hover::-webkit-slider-thumb {
  transform: scale(1.16);
  box-shadow: 0 0 0 5px var(--sj-accent-soft), 0 2px 8px rgba(0, 0, 0, 0.3);
}
.sj-pop-range:active::-webkit-slider-thumb {
  transform: scale(0.95);
  box-shadow: 0 0 0 7px var(--sj-accent-soft);
}

.sj-seg {
  position: relative;
  display: inline-flex;
  align-items: center;
  background: var(--sj-pill-track);
  border: 1px solid var(--sj-border);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.1);
  border-radius: 999px;
  padding: 2.5px;
  gap: 2px;
  user-select: none;
}
.sj-seg.is-full {
  flex: 1;
  display: flex;
}
.sj-seg.is-full .sj-seg-btn { flex: 1; text-align: center; }
.sj-seg-indicator {
  position: absolute;
  top: 2.5px;
  bottom: 2.5px;
  left: 0;
  border-radius: 999px;
  background: var(--sj-seg-pill-bg);
  border: 1px solid var(--sj-seg-pill-border);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14), inset 0 1px 0 var(--sj-glass-highlight);
  pointer-events: none;
  z-index: 0;
}
.sj-seg-indicator.is-ready {
  transition:
    transform 260ms cubic-bezier(0.22, 1.24, 0.36, 1),
    width 240ms cubic-bezier(0.22, 1, 0.36, 1);
}
.sj-seg-btn {
  position: relative;
  z-index: 1;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--sj-dim);
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: color 150ms ease, transform 120ms ease;
}
.sj-seg-btn:hover { color: var(--sj-text); }
.sj-seg-btn:active { transform: scale(0.96); }
.sj-seg-btn.is-active { color: var(--sj-text); font-weight: 600; }

.sj-pop-check {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  color: var(--sj-text);
  cursor: pointer;
  user-select: none;
}
.sj-pop-check-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.sj-pop-check-note { font-size: 10.5px; color: var(--sj-dim); }
.sj-pop-check.is-disabled { opacity: 0.45; cursor: not-allowed; }
.sj-switch-input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
}
.sj-switch {
  position: relative;
  flex: 0 0 auto;
  width: 34px;
  height: 19px;
  border-radius: 999px;
  background: var(--sj-switch-track);
  border: 1px solid var(--sj-glass-border);
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: background 220ms ease, box-shadow 220ms ease, border-color 220ms ease;
}
.sj-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 13px;
  height: 13px;
  border-radius: 999px;
  background: radial-gradient(circle at 30% 30%, #ffffff, #e2e8f0);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3), inset 0 1px 1px #ffffff;
  transition: transform 240ms cubic-bezier(0.22, 1.3, 0.36, 1), width 130ms ease;
}
.sj-pop-check:not(.is-disabled):active .sj-switch-thumb { width: 16px; }
.sj-switch-input:checked + .sj-switch {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(147, 197, 253, 0.55);
  box-shadow: 0 0 10px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}
.sj-switch-input:checked + .sj-switch .sj-switch-thumb { transform: translateX(15px); }
.sj-pop-check:not(.is-disabled):active .sj-switch-input:checked + .sj-switch .sj-switch-thumb {
  transform: translateX(12px);
}
.sj-switch-input:focus-visible + .sj-switch {
  outline: 2px solid var(--sj-accent);
  outline-offset: 2px;
}

.sj-pop-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.sj-effect-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}
.sj-effect-pill {
  appearance: none;
  border: 1px solid var(--sj-border);
  background: var(--sj-bg);
  color: var(--sj-dim);
  border-radius: 8px;
  padding: 5px 6px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  text-align: center;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition:
    transform 140ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}
.sj-effect-pill:hover {
  border-color: var(--sj-accent);
  color: var(--sj-text);
}
.sj-effect-pill:active { transform: scale(0.95); }
.sj-effect-pill.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.24), rgba(96, 165, 250, 0.12));
  border-color: rgba(96, 165, 250, 0.5);
  color: var(--sj-accent);
  font-weight: 600;
}
.sj-effect-desc {
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--sj-dim);
}
.sj-pop-btn {
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-text);
  border-radius: 999px;
  padding: 6px 11px;
  font-size: 11.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight), 0 1px 4px rgba(0, 0, 0, 0.1);
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 160ms ease,
    box-shadow 160ms ease,
    color 160ms ease;
}
.sj-pop-btn-wide {
  width: 100%;
  justify-content: space-between;
  padding: 7px 12px;
}
.sj-pop-btn:hover:not(:disabled) {
  border-color: var(--sj-accent);
  color: var(--sj-accent);
  box-shadow: 0 0 12px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-pop-btn:active:not(:disabled) { transform: scale(0.95); }
.sj-pop-btn:disabled { opacity: 0.45; cursor: default; }

/* ---------- 字幕流（60/120fps GPU 合成滚动容器） ---------- */
.sj-list-stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  contain: layout style paint;
  background: var(--sj-bg);
}
.sj-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  position: relative;
  z-index: 2;
  background: transparent;
  pointer-events: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--sj-border) transparent;
}
.sj-list::-webkit-scrollbar { width: 6px; }
.sj-list::-webkit-scrollbar-thumb { background: var(--sj-border); border-radius: 4px; }
.sj-list[data-following="1"][data-motion="cascade"],
.sj-list[data-following="1"][data-motion="spring"],
.sj-list[data-following="1"][data-motion="stage"],
.sj-list[data-following="1"][data-motion="teleprompter"] {
  -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 7%, #000 93%, transparent 100%);
  mask-image: linear-gradient(180deg, transparent 0%, #000 7%, #000 93%, transparent 100%);
}
.sj-list-inner {
  will-change: transform;
}

/* Mode B (expo): 全程 GPU 合成滑轨，零 height 布局动画 */
.sj-gpu-fill {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100px;
  transform-origin: top left;
  background: var(--sj-current-bg);
  pointer-events: none;
  z-index: 0;
  opacity: 0;
  will-change: transform;
}
.sj-gpu-bar {
  position: absolute;
  left: 0;
  top: 0;
  width: 3px;
  height: 100px;
  transform-origin: top left;
  background: var(--sj-accent);
  box-shadow: 0 0 10px var(--sj-accent-glow);
  pointer-events: none;
  z-index: 2;
  opacity: 0;
  will-change: transform;
}
.sj-gpu-hairline {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 1px;
  background: var(--sj-current-border);
  pointer-events: none;
  z-index: 2;
  opacity: 0;
  will-change: transform;
}

/* Mode C (stage): 固定黄金读区聚光灯窗（位于 .sj-list-stage 底层，不随内容滚动） */
.sj-stage-lens-wrap {
  position: absolute;
  inset: 0 8px 0 8px;
  pointer-events: none;
  z-index: 1;
  opacity: 0;
  transition: opacity 180ms ease;
}
.sj-stage-lens-bg {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 100px;
  transform-origin: top center;
  background: linear-gradient(180deg, var(--sj-current-bg), rgba(59, 130, 246, 0.05));
  will-change: transform;
}
.sj-stage-rail {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--sj-accent) 18%, var(--sj-accent) 82%, transparent);
  opacity: 0.55;
  will-change: transform;
}
.sj-stage-pin {
  position: absolute;
  left: 0;
  top: 0;
  width: 3px;
  height: 100px;
  border-radius: 99px;
  transform-origin: top center;
  background: var(--sj-accent);
  box-shadow: 0 0 12px var(--sj-accent-glow);
  will-change: transform;
}

/* Mode F (deadzone): 视口级 clip-path 玻璃胶囊，兼容万句长视频且零重排 */
.sj-dz-wrap {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 1;
  opacity: 0;
  transition: opacity 160ms ease;
}
.sj-dz-capsule {
  position: absolute;
  inset: 0;
  background: var(--sj-current-bg);
  will-change: clip-path;
}
.sj-dz-bar {
  position: absolute;
  left: 7px;
  top: 0;
  width: 3px;
  height: 100px;
  border-radius: 99px;
  transform-origin: top left;
  background: var(--sj-accent);
  box-shadow: 0 0 10px var(--sj-accent-glow);
  will-change: transform;
}

.sj-row {
  position: relative;
  width: 100%;
  padding: 9px 12px;
  border-left: 3px solid transparent;
  border-bottom: 1px solid var(--sj-border);
  cursor: pointer;
  user-select: none;
  z-index: 1;
  transition: background-color 180ms ease, border-color 180ms ease;
}
.sj-list[data-motion] .sj-row:hover {
  opacity: 1 !important;
}
.sj-row:not(.is-current):hover { background: var(--sj-hover); }
.sj-row.is-current:hover { background: rgba(128, 128, 128, 0.05); }

/* 卡片系模式（cascade / spring / stage / deadzone）：去掉横线，强化独立卡片层次 */
.sj-list[data-motion="cascade"] .sj-row,
.sj-list[data-motion="spring"] .sj-row,
.sj-list[data-motion="stage"] .sj-row,
.sj-list[data-motion="deadzone"] .sj-row {
  border-left: none;
  border-bottom-color: transparent;
  padding: 9px 14px;
}
.sj-list[data-motion="cascade"] .sj-row {
  transform-origin: 18% center;
  will-change: transform, opacity;
}
.sj-list[data-motion="spring"] .sj-row,
.sj-list[data-motion="stage"] .sj-row {
  transform-origin: left center;
}

/* Mode E (cascade) & Mode A (spring) 的零重排圆角高亮卡（纯 opacity/transform 合成） */
.sj-list[data-motion="cascade"] .sj-row::before,
.sj-list[data-motion="spring"] .sj-row::before {
  content: "";
  position: absolute;
  inset: 3px 7px;
  border-radius: 10px;
  background: var(--sj-current-bg);
  border: 1px solid var(--sj-current-border);
  box-shadow: 0 4px 16px rgba(37, 99, 235, 0.12), inset 0 1px 0 var(--sj-glass-hi, var(--sj-glass-highlight));
  opacity: 0;
  transform: scale(0.985);
  transition:
    opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
  z-index: -1;
}
.sj-list[data-motion="cascade"] .sj-row.is-current::before,
.sj-list[data-motion="spring"] .sj-row.is-current::before {
  opacity: 1;
  transform: scale(1);
}
.sj-list[data-motion="cascade"] .sj-row::after {
  content: "";
  position: absolute;
  left: 8px;
  top: 11px;
  bottom: 11px;
  width: 3px;
  border-radius: 99px;
  background: var(--sj-accent);
  box-shadow: 0 0 10px var(--sj-accent-glow);
  opacity: 0;
  transform: scaleY(0.35);
  transition: opacity 200ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
}
.sj-list[data-motion="cascade"] .sj-row.is-current::after {
  opacity: 1;
  transform: scaleY(1);
}
.sj-list[data-motion="cascade"] .sj-row:not(.is-current):hover,
.sj-list[data-motion="spring"] .sj-row:not(.is-current):hover,
.sj-list[data-motion="stage"] .sj-row:not(.is-current):hover,
.sj-list[data-motion="deadzone"] .sj-row:not(.is-current):hover {
  background: transparent;
}
.sj-list[data-motion="cascade"] .sj-row:not(.is-current):hover::before,
.sj-list[data-motion="spring"] .sj-row:not(.is-current):hover::before {
  opacity: 0.45;
  background: var(--sj-hover);
  border-color: var(--sj-border);
  box-shadow: none;
  transform: scale(1);
}

/* Mode C / F 在用户手动暂停跟随时，为当前句保留柔和回退底色 */
.sj-list[data-following="0"][data-motion="stage"] .sj-row.is-current,
.sj-list[data-following="0"][data-motion="deadzone"] .sj-row.is-current {
  background: var(--sj-current-bg);
  border-radius: 10px;
}

/* Mode D (teleprompter): 当前句高亮底与实时语音进度光丝 */
.sj-list[data-motion="teleprompter"] .sj-row.is-current {
  background: var(--sj-current-bg);
  border-left-color: var(--sj-accent);
}
.sj-tp-bar {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 2px;
  height: 2px;
  border-radius: 99px;
  background: var(--sj-accent);
  box-shadow: 0 0 8px var(--sj-accent-glow);
  transform-origin: left center;
  transform: scaleX(0);
  will-change: transform;
  pointer-events: none;
}

.sj-row.is-upcoming .sj-row-text { color: var(--sj-upcoming); }
.sj-row.is-upcoming .sj-row-translation { color: var(--sj-upcoming); opacity: 0.85; }

.sj-row.is-past .sj-row-time { color: var(--sj-accent); opacity: 0.85; }
.sj-row.is-past .sj-row-text { color: var(--sj-passed); }
.sj-row.is-past .sj-row-translation { color: var(--sj-dim); }
.sj-list[data-motion="expo"] .sj-row.is-past,
.sj-list[data-motion="teleprompter"] .sj-row.is-past {
  background: var(--sj-past-bg);
  border-left-color: rgba(96, 165, 250, 0.42);
}

.sj-row.is-current { background: transparent; border-left-color: transparent; }
.sj-row.is-current .sj-row-time { color: var(--sj-accent); font-weight: 600; }
/* 固定字重 500 + 微描边提亮，彻底消除切句时 400→600 换行引起的高度抖动 */
.sj-row.is-current .sj-row-text {
  color: var(--sj-text);
  text-shadow: 0 0 0.01px currentColor;
}
.sj-row.is-current .sj-row-translation { color: var(--sj-passed); opacity: 1; }
.sj-row.is-loop { box-shadow: inset 0 0 0 1px var(--sj-current-border); }

.sj-row .sj-word.is-upcoming { color: var(--sj-upcoming); }
.sj-row .sj-word.is-past { color: var(--sj-word-past); }
.sj-row[data-hl="soft-tint"] .sj-word.is-active {
  color: var(--sj-word-active-text);
  background: var(--sj-word-active-bg);
}
.sj-row[data-hl="underline"] .sj-word.is-active {
  color: var(--sj-accent);
  border-bottom: 2px solid var(--sj-accent);
  border-radius: 0;
}

.sj-row-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
}
.sj-row-time {
  color: var(--sj-dim);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  transition: color 220ms ease, opacity 220ms ease;
}
.sj-row-actions {
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity 150ms ease;
}
.sj-row:hover .sj-row-actions,
.sj-row.is-current .sj-row-actions { opacity: 1; }
.sj-row-action {
  appearance: none;
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-dim);
  width: 22px;
  height: 22px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight);
  transition:
    transform 140ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 150ms ease,
    box-shadow 150ms ease,
    color 150ms ease;
}
.sj-row-action:hover:not(:disabled) {
  color: var(--sj-accent);
  border-color: var(--sj-accent);
  box-shadow: 0 0 10px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-row-action:active:not(:disabled) { transform: scale(0.88); }
.sj-row-action.is-active {
  color: #ffffff;
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(191, 219, 254, 0.5);
  box-shadow: 0 0 10px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
}
.sj-row-action.is-copied {
  color: var(--sj-ok);
  border-color: var(--sj-ok);
}
.sj-row-action:disabled { opacity: 0.45; cursor: default; }

.sj-row-text {
  font-size: var(--sj-sb-size, 15px);
  font-weight: 500;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  transition: color 200ms ease;
}
.sj-row-translation {
  margin-top: 2px;
  font-size: calc(var(--sj-sb-size, 15px) - 1.5px);
  line-height: 1.46;
  color: var(--sj-dim);
  white-space: pre-wrap;
  word-break: break-word;
  transition: color 220ms ease, opacity 220ms ease;
}
.sj-row-translation.is-loading { opacity: 0.55; }
.sj-row-translation.is-error { color: var(--sj-danger); cursor: pointer; text-decoration: underline dotted; }
.sj-search-mark {
  background: var(--sj-accent-soft);
  color: var(--sj-accent);
  border-radius: 3px;
  padding: 0 2px;
}

.sj-follow {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  display: block;
  appearance: none;
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-popover-bg);
  backdrop-filter: blur(12px) saturate(150%);
  color: var(--sj-accent);
  border-radius: 999px;
  padding: 6px 15px;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28), inset 0 1px 0 var(--sj-glass-highlight);
  z-index: 6;
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 150ms ease,
    box-shadow 160ms ease;
}
.sj-follow:hover {
  border-color: var(--sj-accent);
  transform: translateX(-50%) translateY(-1px);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.3), 0 0 14px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-follow:active { transform: translateX(-50%) scale(0.95); }

/* ---------- 底部极简控制坞 ---------- */
.sj-dock {
  flex: 0 0 auto;
  padding: 7px 10px;
  background: var(--sj-surface);
  border-top: 1px solid var(--sj-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.sj-dock-g {
  display: flex;
  align-items: center;
  gap: 3px;
}
.sj-dock-btn {
  border: 1px solid transparent;
  background: transparent;
  color: var(--sj-dim);
  height: 32px;
  min-width: 32px;
  padding: 0 8px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 150ms ease,
    border-color 150ms ease,
    box-shadow 170ms ease,
    color 150ms ease;
}
.sj-dock-btn:hover:not(:disabled) {
  background: var(--sj-hover);
  border-color: var(--sj-glass-border);
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight);
  color: var(--sj-text);
}
.sj-dock-btn:active:not(:disabled) { transform: scale(0.9); }
.sj-dock-btn.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.26), rgba(96, 165, 250, 0.13));
  border-color: rgba(96, 165, 250, 0.45);
  color: var(--sj-accent);
  font-weight: 600;
  box-shadow: 0 0 12px var(--sj-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.25);
}
.sj-dock-btn:disabled { opacity: 0.45; cursor: default; }
.sj-dock-play {
  width: 36px;
  height: 34px;
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(191, 219, 254, 0.5);
  color: #ffffff;
  box-shadow: 0 0 16px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.45);
}
.sj-dock-play:hover:not(:disabled) {
  background: linear-gradient(135deg, #3b82f6, #93c5fd);
  border-color: rgba(219, 234, 254, 0.72);
  color: #ffffff;
  box-shadow: 0 0 20px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.55);
}
/* 改为 GPU 合成的伪元素微呼吸，避免无限 box-shadow 触发主线程每帧重绘 */
.sj-dock-play.is-playing::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(circle at 50% 35%, rgba(255, 255, 255, 0.36), transparent 72%);
  opacity: 0;
  pointer-events: none;
  animation: sj-glass-pulse 2.2s ease-in-out infinite;
}
@keyframes sj-glass-pulse {
  0%, 100% {
    opacity: 0.12;
  }
  50% {
    opacity: 0.65;
  }
}

/* 可折叠紧凑快捷键条 */
.sj-shortcuts {
  flex: 0 0 auto;
  padding: 5px 10px;
  background: var(--sj-surface);
  border-top: 1px solid var(--sj-border);
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--sj-dim);
}
.sj-shortcuts-summary {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: nowrap;
  overflow: hidden;
}
.sj-shortcuts-extra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  padding-top: 4px;
  border-top: 1px dashed var(--sj-border);
}
.sj-sc-toggle {
  margin-left: auto;
  appearance: none;
  border: 1px solid var(--sj-border);
  background: var(--sj-bg);
  color: var(--sj-dim);
  border-radius: 999px;
  padding: 1px 6px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color 150ms ease, color 150ms ease;
}
.sj-sc-toggle:hover { border-color: var(--sj-accent); color: var(--sj-accent); }
.sj-sc-toggle svg:last-child { transition: transform 180ms ease; }
.sj-shortcuts.is-expanded .sj-sc-toggle svg:last-child { transform: rotate(180deg); }
.sj-sc-item {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
}
.sj-kbd {
  display: inline-block;
  padding: 0 4px;
  border-radius: 4px;
  border: 1px solid var(--sj-border-strong);
  background: var(--sj-bg);
  color: var(--sj-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 1.5;
}

/* ---------- 全局浮层 ---------- */
.sj-error {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: min(440px, calc(100vw - 40px));
  background: var(--sj-surface);
  border: 1px solid var(--sj-border-strong);
  border-radius: 14px;
  padding: 18px;
  pointer-events: auto;
  z-index: 2147483002;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.35);
}
.sj-error-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.sj-error h2 { margin: 0; font-size: 15px; }
.sj-error p { margin: 0 0 12px; color: var(--sj-dim); white-space: pre-wrap; }
.sj-error .sj-error-detail {
  font-size: 11px;
  color: var(--sj-dim);
  background: var(--sj-bg);
  border: 1px solid var(--sj-border);
  border-radius: 8px;
  padding: 8px;
  margin-bottom: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}
.sj-error-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.sj-button {
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-text);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 12px;
  font-weight: 500;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight), 0 2px 6px rgba(0, 0, 0, 0.14);
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 160ms ease,
    box-shadow 160ms ease,
    color 160ms ease;
}
.sj-button:hover {
  border-color: var(--sj-accent);
  box-shadow: 0 0 14px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-button:active { transform: scale(0.94); }
.sj-button.primary {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(191, 219, 254, 0.45);
  color: #ffffff;
  box-shadow: 0 4px 14px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
}
.sj-button.primary:hover {
  border-color: rgba(219, 234, 254, 0.7);
  box-shadow: 0 4px 18px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.52);
}
.sj-file-input { display: none; }

.sj-loading {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(21, 23, 28, 0.88);
  color: #f3f4f6;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 12px;
  pointer-events: none;
  z-index: 2147483002;
}
.sj-toast {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(21, 23, 28, 0.92);
  color: #f3f4f6;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 10px;
  padding: 7px 14px;
  font-size: 12px;
  pointer-events: none;
  z-index: 2147483003;
  max-width: 70vw;
  text-align: center;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
}
.sj-fab {
  position: fixed;
  top: 14px;
  right: 14px;
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(21, 23, 28, 0.78);
  backdrop-filter: blur(14px) saturate(150%);
  color: #f3f4f6;
  border-radius: 999px;
  padding: 6px 15px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  pointer-events: auto;
  z-index: 2147483001;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms ease, box-shadow 160ms ease;
}
.sj-fab:hover {
  border-color: #60a5fa;
  box-shadow: 0 0 16px rgba(96, 165, 250, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.3);
}
.sj-fab:active { transform: scale(0.94); }
.sj-empty { padding: 28px 14px; color: var(--sj-dim); text-align: center; }
.sj-empty-sub { margin-top: 6px; font-size: 11.5px; color: var(--sj-dim); opacity: 0.85; }
.sj-ad-toggle {
  margin-top: 12px;
  appearance: none;
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-text);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight), 0 2px 6px rgba(0, 0, 0, 0.14);
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms ease, box-shadow 160ms ease, color 160ms ease;
}
.sj-ad-toggle:hover {
  border-color: var(--sj-accent);
  color: var(--sj-accent);
  box-shadow: 0 0 14px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-ad-toggle:active { transform: scale(0.95); }

@keyframes sj-spin-once-ccw {
  from { transform: rotate(0deg); }
  to { transform: rotate(-360deg); }
}
@keyframes sj-spin-half-cw {
  from { transform: rotate(0deg); }
  to { transform: rotate(180deg); }
}
@keyframes sj-pop-bounce {
  0% { transform: scale(1); }
  45% { transform: scale(1.24); }
  100% { transform: scale(1); }
}
.sj-anim-ccw { animation: sj-spin-once-ccw 360ms cubic-bezier(0.22, 1, 0.36, 1); }
.sj-anim-cw { animation: sj-spin-half-cw 320ms cubic-bezier(0.22, 1, 0.36, 1); }
.sj-anim-pop { animation: sj-pop-bounce 260ms cubic-bezier(0.34, 1.56, 0.64, 1); }

@media (prefers-reduced-motion: reduce) {
  .sj-overlay-inner,
  .sj-popover,
  .sj-dock-play.is-playing::before,
  .sj-anim-ccw,
  .sj-anim-cw,
  .sj-anim-pop { animation: none !important; }
  .sj-stage-lens-wrap,
  .sj-dz-wrap,
  .sj-row,
  .sj-row::before,
  .sj-row::after,
  .sj-row-time,
  .sj-row-text,
  .sj-row-translation,
  .sj-row-actions,
  .sj-progress-fill,
  .sj-seg-indicator,
  .sj-switch,
  .sj-switch-thumb,
  .sj-effect-pill,
  .sj-pop-btn,
  .sj-media-btn,
  .sj-dock-btn,
  .sj-icon-btn,
  .sj-mini-btn,
  .sj-row-action,
  .sj-button,
  .sj-follow,
  .sj-fab,
  .sj-ad-toggle { transition: none !important; }
}
${DICT_HOVER_CSS}
`;
