import { DICT_HOVER_CSS } from './dict-styles';

export const UI_STYLES = `
:host {
  all: initial;
}
.sj-root {
  color-scheme: light;
  --sj-bg: #ffffff;
  --sj-surface: #fafafa;
  --sj-hover: #f3f4f6;
  --sj-border: rgba(15, 23, 42, 0.09);
  --sj-border-strong: rgba(15, 23, 42, 0.16);
  --sj-text: #111827;
  --sj-passed: #1f2937;
  --sj-upcoming: #9ca3af;
  --sj-dim: #6b7280;
  --sj-accent: #2563eb;
  --sj-accent-soft: rgba(37, 99, 235, 0.09);
  --sj-past-bg: rgba(37, 99, 235, 0.04);
  --sj-current-bg: rgba(37, 99, 235, 0.085);
  --sj-current-border: rgba(37, 99, 235, 0.28);
  --sj-word-past: #111827;
  --sj-word-active-bg: rgba(37, 99, 235, 0.14);
  --sj-word-active-text: #1d4ed8;
  --sj-danger: #e11d48;
  --sj-fullscreen-bg: rgba(255, 255, 255, 0.94);
  --sj-popover-bg: rgba(255, 255, 255, 0.92);
  --sj-accent-solid: #2563eb;
  --sj-accent-glow: rgba(37, 99, 235, 0.26);
  --sj-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(241, 245, 249, 0.88));
  --sj-glass-border: rgba(15, 23, 42, 0.12);
  --sj-glass-highlight: rgba(255, 255, 255, 0.95);
  --sj-glass-sheen: rgba(37, 99, 235, 0.14);
  --sj-pill-track: rgba(15, 23, 42, 0.06);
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
  --sj-bg: #15171c;
  --sj-surface: #1b1e25;
  --sj-hover: #22262f;
  --sj-border: rgba(255, 255, 255, 0.09);
  --sj-border-strong: rgba(255, 255, 255, 0.18);
  --sj-text: #f3f4f6;
  --sj-passed: #e5e7eb;
  --sj-upcoming: #6b7280;
  --sj-dim: #9ca3af;
  --sj-accent: #60a5fa;
  --sj-accent-soft: rgba(96, 165, 250, 0.16);
  --sj-past-bg: rgba(255, 255, 255, 0.03);
  --sj-current-bg: rgba(96, 165, 250, 0.12);
  --sj-current-border: rgba(96, 165, 250, 0.32);
  --sj-word-past: #f3f4f6;
  --sj-word-active-bg: rgba(96, 165, 250, 0.22);
  --sj-word-active-text: #93c5fd;
  --sj-danger: #fb7185;
  --sj-fullscreen-bg: rgba(21, 23, 28, 0.92);
  --sj-popover-bg: rgba(26, 29, 37, 0.88);
  --sj-accent-solid: #3b82f6;
  --sj-accent-glow: rgba(96, 165, 250, 0.38);
  --sj-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.03));
  --sj-glass-border: rgba(255, 255, 255, 0.14);
  --sj-glass-highlight: rgba(255, 255, 255, 0.18);
  --sj-glass-sheen: rgba(255, 255, 255, 0.24);
  --sj-pill-track: rgba(128, 128, 128, 0.14);
  --sj-seg-pill-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.07));
  --sj-seg-pill-border: rgba(255, 255, 255, 0.22);
  --sj-switch-track: rgba(128, 128, 128, 0.26);
}
.sj-root * { box-sizing: border-box; }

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
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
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
.sj-overlay-translation.is-blurred {
  filter: blur(5px);
  pointer-events: auto;
  cursor: help;
}
.sj-overlay-translation.is-blurred:hover {
  filter: blur(0);
}

/* 词级主次高亮（通用排版防抖动） */
.sj-word {
  display: inline;
  padding: 0 2px;
  border-radius: 4px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  transition: color 120ms ease, background 120ms ease, border-color 120ms ease;
}
.sj-overlay .sj-word.is-upcoming {
  color: rgba(255, 255, 255, 0.56);
}
.sj-overlay .sj-word.is-past {
  color: rgba(255, 255, 255, 0.96);
}
.sj-overlay[data-hl="soft-tint"] .sj-word.is-active {
  color: #ffffff;
  background: rgba(59, 130, 246, 0.42);
}
.sj-overlay[data-hl="underline"] .sj-word.is-active {
  color: #93c5fd;
  border-bottom: 2px solid #60a5fa;
  border-radius: 0;
}

/* 侧栏收起或全屏时，播放器右上角的迷你微浮条 */
.sj-player-mini {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 4px;
  border-radius: 999px;
  background: rgba(18, 20, 24, 0.62);
  backdrop-filter: blur(14px) saturate(150%);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.18);
  pointer-events: auto;
  z-index: 31;
  opacity: 0.7;
  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.sj-player-mini:hover { opacity: 1; }
.sj-mini-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: rgba(255, 255, 255, 0.84);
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
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.18);
  color: #fff;
}
.sj-mini-btn:active { transform: scale(0.9); }
.sj-mini-btn.is-active {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(191, 219, 254, 0.5);
  box-shadow: 0 0 12px rgba(96, 165, 250, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.4);
  color: #fff;
}

@media (max-width: 900px) {
  .sj-overlay { bottom: 54px; }
}

/* ---------- 右侧字幕栏（素雅自适应黑白 + 克制蓝） ---------- */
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
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.36);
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
  backdrop-filter: blur(12px);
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
:host([data-mode="fullscreen"]) .sj-resizer {
  display: none;
}

.sj-header {
  position: relative;
  padding: 10px 12px;
  background: var(--sj-surface);
  border-bottom: 1px solid var(--sj-border);
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sj-head-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.sj-track-box {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  background: var(--sj-bg);
  border: 1px solid var(--sj-border);
  border-radius: 8px;
  padding: 4px 8px;
}
.sj-select {
  width: 100%;
  border: none;
  background: transparent;
  color: var(--sj-text);
  font-size: 12.5px;
  font-family: inherit;
  outline: none;
  cursor: pointer;
}
.sj-select option {
  background: var(--sj-bg);
  color: var(--sj-text);
}
.sj-pos {
  color: var(--sj-dim);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  padding: 0 3px;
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
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.28), rgba(96, 165, 250, 0.14));
  border-color: rgba(96, 165, 250, 0.45);
  box-shadow: 0 0 12px var(--sj-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.25);
  color: var(--sj-accent);
}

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
  gap: 6px;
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
.sj-search-input:focus {
  outline: none;
  border-color: var(--sj-accent);
}
.sj-search-count {
  font-size: 11px;
  color: var(--sj-accent);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* 外观与便携设置浮层（Liquid Glass） */
.sj-popover {
  position: absolute;
  top: 52px;
  left: 10px;
  right: 10px;
  z-index: 20;
  background: var(--sj-popover-bg);
  backdrop-filter: blur(18px) saturate(150%);
  border: 1px solid var(--sj-glass-border);
  border-radius: 14px;
  padding: 13px 14px;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.32), inset 0 1px 0 var(--sj-glass-highlight);
  display: flex;
  flex-direction: column;
  gap: 9px;
  max-height: calc(100% - 104px);
  overflow-y: auto;
  animation: sj-pop-enter 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes sj-pop-enter {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
.sj-pop-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.sj-pop-label { color: var(--sj-dim); white-space: nowrap; }
.sj-pop-val { color: var(--sj-accent); font-weight: 600; font-variant-numeric: tabular-nums; min-width: 34px; text-align: right; }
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
  transition: height 150ms ease;
}
.sj-pop-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 15px;
  height: 15px;
  border-radius: 999px;
  background: radial-gradient(circle at 30% 30%, #ffffff, #e2e8f0);
  border: 2px solid var(--sj-accent);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28), inset 0 1px 1px #ffffff;
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease;
}
.sj-pop-range:hover::-webkit-slider-thumb {
  transform: scale(1.16);
  box-shadow: 0 0 0 5px var(--sj-accent-soft), 0 2px 8px rgba(0, 0, 0, 0.32);
}
.sj-pop-range:active::-webkit-slider-thumb {
  transform: scale(0.95);
  box-shadow: 0 0 0 7px var(--sj-accent-soft);
}
.sj-pop-range:focus-visible::-webkit-slider-thumb {
  box-shadow: 0 0 0 5px var(--sj-accent-soft);
}

.sj-seg {
  position: relative;
  display: inline-flex;
  align-items: center;
  background: var(--sj-pill-track);
  border: 1px solid var(--sj-border);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.14);
  border-radius: 999px;
  padding: 3px;
  gap: 2px;
  user-select: none;
}
.sj-seg-indicator {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 0;
  border-radius: 999px;
  background: var(--sj-seg-pill-bg);
  border: 1px solid var(--sj-seg-pill-border);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16), inset 0 1px 0 var(--sj-glass-highlight);
  backdrop-filter: blur(8px);
  pointer-events: none;
  z-index: 0;
}
.sj-seg-indicator.is-ready {
  transition:
    transform 280ms cubic-bezier(0.22, 1.28, 0.36, 1),
    width 260ms cubic-bezier(0.22, 1, 0.36, 1);
}
.sj-seg-btn {
  position: relative;
  z-index: 1;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--sj-dim);
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: color 160ms ease, transform 120ms ease;
}
.sj-seg-btn:hover { color: var(--sj-text); }
.sj-seg-btn:active { transform: scale(0.96); }
.sj-seg-btn.is-active {
  color: var(--sj-text);
  font-weight: 600;
}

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
.sj-pop-check.is-disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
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
  width: 36px;
  height: 20px;
  border-radius: 999px;
  background: var(--sj-switch-track);
  border: 1px solid var(--sj-glass-border);
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.22);
  transition: background 240ms ease, box-shadow 240ms ease, border-color 240ms ease;
}
.sj-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: radial-gradient(circle at 30% 30%, #ffffff, #e2e8f0);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32), inset 0 1px 1px #ffffff;
  transition: transform 260ms cubic-bezier(0.22, 1.32, 0.36, 1), width 140ms ease;
}
.sj-pop-check:not(.is-disabled):active .sj-switch-thumb {
  width: 17px;
}
.sj-switch-input:checked + .sj-switch {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(147, 197, 253, 0.55);
  box-shadow: 0 0 12px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}
.sj-switch-input:checked + .sj-switch .sj-switch-thumb {
  transform: translateX(16px);
}
.sj-pop-check:not(.is-disabled):active .sj-switch-input:checked + .sj-switch .sj-switch-thumb {
  transform: translateX(13px);
}
.sj-switch-input:focus-visible + .sj-switch {
  outline: 2px solid var(--sj-accent);
  outline-offset: 2px;
}

.sj-pop-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--sj-border);
}
.sj-pop-btn {
  position: relative;
  overflow: hidden;
  appearance: none;
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-text);
  border-radius: 999px;
  padding: 5px 11px;
  font-size: 11.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight), 0 2px 6px rgba(0, 0, 0, 0.12);
  transition:
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 180ms ease,
    box-shadow 180ms ease,
    color 180ms ease;
}
.sj-pop-btn::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at var(--sj-mx, 50%) var(--sj-my, 50%), var(--sj-glass-sheen), transparent 65%);
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.sj-pop-btn:hover:not(:disabled)::after { opacity: 1; }
.sj-pop-btn:hover:not(:disabled) {
  border-color: var(--sj-accent);
  color: var(--sj-accent);
  box-shadow: 0 0 14px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-pop-btn:active:not(:disabled) { transform: scale(0.94); }
.sj-pop-btn:disabled { opacity: 0.45; cursor: default; }

/* ---------- 字幕流 ---------- */
.sj-list {
  flex: 1 1 auto;
  overflow-y: auto;
  position: relative;
  pointer-events: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--sj-border) transparent;
}
.sj-list::-webkit-scrollbar { width: 6px; }
.sj-list::-webkit-scrollbar-thumb { background: var(--sj-border); border-radius: 4px; }

.sj-active-indicator {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  background: var(--sj-current-bg);
  border-left: 3px solid var(--sj-accent);
  box-shadow: inset 0 1px 0 var(--sj-current-border), inset 0 -1px 0 var(--sj-current-border);
  pointer-events: none;
  z-index: 0;
  will-change: transform, height;
  transition:
    transform 320ms cubic-bezier(0.22, 1, 0.36, 1),
    height 260ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 200ms ease;
  animation: sj-indicator-in 200ms ease both;
}
@keyframes sj-indicator-in {
  from { opacity: 0; }
  to { opacity: 1; }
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
  transition: background 260ms ease, border-color 260ms ease;
}
.sj-row:not(.is-current):hover { background: var(--sj-hover); }
.sj-row.is-current:hover { background: rgba(128, 128, 128, 0.06); }

.sj-row.is-upcoming .sj-row-text { color: var(--sj-upcoming); }
.sj-row.is-upcoming .sj-row-translation { color: var(--sj-upcoming); opacity: 0.85; }

.sj-row.is-past {
  background: var(--sj-past-bg);
  border-left-color: rgba(96, 165, 250, 0.45);
}
.sj-row.is-past .sj-row-time { color: var(--sj-accent); opacity: 0.88; }
.sj-row.is-past .sj-row-text { color: var(--sj-passed); }
.sj-row.is-past .sj-row-translation { color: var(--sj-dim); }

.sj-row.is-current {
  background: transparent;
  border-left-color: transparent;
}
.sj-row.is-current .sj-row-time { color: var(--sj-accent); font-weight: 600; }
.sj-row.is-current .sj-row-text { color: var(--sj-text); font-weight: 600; }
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
  transition: color 260ms ease, opacity 260ms ease;
}
.sj-row-actions {
  display: flex;
  gap: 3px;
  opacity: 0;
  transition: opacity 180ms ease;
}
.sj-row:hover .sj-row-actions,
.sj-row.is-current .sj-row-actions {
  opacity: 1;
}
.sj-row-action {
  appearance: none;
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-dim);
  width: 23px;
  height: 23px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight);
  transition:
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 160ms ease,
    box-shadow 160ms ease,
    color 160ms ease;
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
  box-shadow: 0 0 12px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
}
.sj-row-action:disabled { opacity: 0.45; cursor: default; }

.sj-row-text {
  font-size: var(--sj-sb-size, 15px);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  transition: color 260ms ease;
}
.sj-row-translation {
  margin-top: 2px;
  font-size: calc(var(--sj-sb-size, 15px) - 1.5px);
  line-height: 1.45;
  color: var(--sj-dim);
  white-space: pre-wrap;
  word-break: break-word;
  transition: color 260ms ease, opacity 260ms ease;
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
  position: sticky;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  display: block;
  margin: 0 auto;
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
  z-index: 2;
  transition:
    transform 170ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 160ms ease,
    box-shadow 180ms ease;
}
.sj-follow:hover {
  border-color: var(--sj-accent);
  transform: translateX(-50%) translateY(-1px);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.32), 0 0 14px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-follow:active { transform: translateX(-50%) scale(0.95); }

/* ---------- 底部极简控制坞（Liquid Glass） ---------- */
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
  position: relative;
  overflow: hidden;
  appearance: none;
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
  cursor: pointer;
  transition:
    transform 170ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 160ms ease,
    border-color 160ms ease,
    box-shadow 180ms ease,
    color 160ms ease;
}
.sj-dock-btn::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at var(--sj-mx, 50%) var(--sj-my, 50%), var(--sj-glass-sheen), transparent 65%);
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.sj-dock-btn:hover:not(:disabled)::after { opacity: 1; }
.sj-dock-btn:hover:not(:disabled) {
  background: var(--sj-hover);
  border-color: var(--sj-glass-border);
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight);
  color: var(--sj-text);
}
.sj-dock-btn:active:not(:disabled) { transform: scale(0.9); }
.sj-dock-btn.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.28), rgba(96, 165, 250, 0.14));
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
.sj-dock-play.is-playing {
  animation: sj-glass-pulse 2.2s ease-in-out infinite;
}
@keyframes sj-glass-pulse {
  0%, 100% {
    box-shadow: 0 0 12px var(--sj-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
  }
  50% {
    box-shadow: 0 0 22px var(--sj-accent-glow), 0 0 0 4px var(--sj-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.55);
  }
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
  position: relative;
  overflow: hidden;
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
  transition:
    transform 170ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 180ms ease,
    box-shadow 180ms ease,
    color 180ms ease;
}
.sj-button::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at var(--sj-mx, 50%) var(--sj-my, 50%), var(--sj-glass-sheen), transparent 65%);
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.sj-button:hover::after { opacity: 1; }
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
  background: rgba(21, 23, 28, 0.76);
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
  transition: transform 170ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease, box-shadow 180ms ease;
}
.sj-fab:hover {
  border-color: #60a5fa;
  box-shadow: 0 0 16px rgba(96, 165, 250, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.3);
}
.sj-fab:active { transform: scale(0.94); }
.sj-empty {
  padding: 24px 14px;
  color: var(--sj-dim);
  text-align: center;
}
.sj-empty-sub {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--sj-dim);
  opacity: 0.85;
}
.sj-shortcuts {
  flex: 0 0 auto;
  padding: 6px 10px 7px;
  background: var(--sj-surface);
  border-top: 1px solid var(--sj-border);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--sj-dim);
}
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
.sj-media-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.sj-media-btn {
  position: relative;
  overflow: hidden;
  appearance: none;
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-dim);
  border-radius: 999px;
  padding: 3.5px 9px;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.4;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--sj-glass-highlight), 0 1px 4px rgba(0, 0, 0, 0.1);
  transition:
    transform 170ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 180ms ease,
    box-shadow 180ms ease,
    color 180ms ease;
}
.sj-media-btn::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at var(--sj-mx, 50%) var(--sj-my, 50%), var(--sj-glass-sheen), transparent 65%);
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.sj-media-btn:hover:not(:disabled)::after { opacity: 1; }
.sj-media-btn:hover:not(:disabled) {
  border-color: var(--sj-accent);
  color: var(--sj-accent);
  box-shadow: 0 0 12px var(--sj-accent-soft), inset 0 1px 0 var(--sj-glass-highlight);
}
.sj-media-btn:active:not(:disabled) { transform: scale(0.94); }
.sj-media-btn.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.28), rgba(96, 165, 250, 0.14));
  border-color: rgba(96, 165, 250, 0.45);
  color: var(--sj-accent);
  font-weight: 600;
  box-shadow: 0 0 12px var(--sj-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.25);
}
.sj-media-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.sj-quality-select {
  appearance: none;
  border: 1px solid var(--sj-glass-border);
  background: var(--sj-glass-bg);
  color: var(--sj-dim);
  border-radius: 999px;
  padding: 3.5px 20px 3.5px 9px;
  font-family: inherit;
  font-size: 11.5px;
  line-height: 1.2;
  cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, currentColor 50%),
    linear-gradient(135deg, currentColor 50%, transparent 50%);
  background-position: calc(100% - 10px) 50%, calc(100% - 6px) 50%;
  background-size: 4px 4px, 4px 4px;
  background-repeat: no-repeat;
}
.sj-quality-select:hover:not(:disabled) {
  border-color: var(--sj-accent);
  color: var(--sj-accent);
}
.sj-quality-select:disabled {
  opacity: 0.45;
  cursor: default;
}
.sj-quality-select option {
  background: var(--sj-bg);
  color: var(--sj-text);
}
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
  transition: transform 170ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease, box-shadow 180ms ease, color 180ms ease;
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
  45% { transform: scale(1.26); }
  100% { transform: scale(1); }
}
.sj-anim-ccw { animation: sj-spin-once-ccw 380ms cubic-bezier(0.22, 1, 0.36, 1); }
.sj-anim-cw { animation: sj-spin-half-cw 340ms cubic-bezier(0.22, 1, 0.36, 1); }
.sj-anim-pop { animation: sj-pop-bounce 280ms cubic-bezier(0.34, 1.56, 0.64, 1); }

@media (prefers-reduced-motion: reduce) {
  .sj-overlay-inner,
  .sj-active-indicator,
  .sj-popover,
  .sj-dock-play.is-playing,
  .sj-anim-ccw,
  .sj-anim-cw,
  .sj-anim-pop {
    animation: none !important;
  }
  .sj-active-indicator,
  .sj-row,
  .sj-row-time,
  .sj-row-text,
  .sj-row-translation,
  .sj-row-actions,
  .sj-progress-fill,
  .sj-seg-indicator,
  .sj-switch,
  .sj-switch-thumb,
  .sj-pop-btn,
  .sj-media-btn,
  .sj-dock-btn,
  .sj-icon-btn,
  .sj-mini-btn,
  .sj-row-action,
  .sj-button,
  .sj-follow,
  .sj-fab,
  .sj-ad-toggle {
    transition: none !important;
  }
}
${DICT_HOVER_CSS}
`;
