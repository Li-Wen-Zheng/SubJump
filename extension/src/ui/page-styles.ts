import { DICT_HOVER_CSS } from './dict-styles';

const DARK_PAGE_TOKENS = `
  --pg-bg: #0e1116;
  --pg-card: #161a22;
  --pg-elevated: #1e232e;
  --pg-text: #f3f4f6;
  --pg-dim: #94a3b8;
  --pg-border: rgba(255, 255, 255, 0.085);
  --pg-border-strong: rgba(255, 255, 255, 0.17);
  --pg-accent: #60a5fa;
  --pg-accent-soft: rgba(96, 165, 250, 0.15);
  --pg-danger: #fb7185;
  --pg-ok: #4ade80;
  --pg-header-bg: rgba(22, 26, 34, 0.84);
  --pg-accent-glow: rgba(96, 165, 250, 0.36);
  --pg-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.09), rgba(255, 255, 255, 0.03));
  --pg-glass-border: rgba(255, 255, 255, 0.13);
  --pg-glass-highlight: rgba(255, 255, 255, 0.16);
  --pg-glass-sheen: rgba(255, 255, 255, 0.22);
  --pg-pill-track: rgba(255, 255, 255, 0.07);
  --pg-seg-pill-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.07));
  --pg-seg-pill-border: rgba(255, 255, 255, 0.2);
  --pg-switch-track: rgba(148, 163, 184, 0.28);
  color-scheme: dark;
`;

export const PAGE_STYLES = `
:root {
  --pg-bg: #f4f6fa;
  --pg-card: #ffffff;
  --pg-elevated: #f1f5f9;
  --pg-text: #0f172a;
  --pg-dim: #64748b;
  --pg-border: rgba(15, 23, 42, 0.09);
  --pg-border-strong: rgba(15, 23, 42, 0.17);
  --pg-accent: #2563eb;
  --pg-accent-soft: rgba(37, 99, 235, 0.09);
  --pg-danger: #e11d48;
  --pg-ok: #16a34a;
  --pg-header-bg: rgba(255, 255, 255, 0.86);
  --pg-accent-glow: rgba(37, 99, 235, 0.25);
  --pg-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(241, 245, 249, 0.88));
  --pg-glass-border: rgba(15, 23, 42, 0.11);
  --pg-glass-highlight: rgba(255, 255, 255, 0.95);
  --pg-glass-sheen: rgba(37, 99, 235, 0.14);
  --pg-pill-track: rgba(15, 23, 42, 0.055);
  --pg-seg-pill-bg: linear-gradient(180deg, #ffffff, #f3f6fc);
  --pg-seg-pill-border: rgba(37, 99, 235, 0.18);
  --pg-switch-track: rgba(15, 23, 42, 0.16);
  --sj-bg: var(--pg-card);
  --sj-surface: var(--pg-elevated);
  --sj-hover: var(--pg-elevated);
  --sj-border: var(--pg-border);
  --sj-border-strong: var(--pg-border-strong);
  --sj-text: var(--pg-text);
  --sj-dim: var(--pg-dim);
  --sj-accent: var(--pg-accent);
  --sj-accent-soft: var(--pg-accent-soft);
  color-scheme: light;
}
:root[data-theme="dark"] {
${DARK_PAGE_TOKENS}
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
${DARK_PAGE_TOKENS}
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--pg-bg); }
.pg {
  min-height: 100vh;
  background: var(--pg-bg);
  color: var(--pg-text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 14px;
  line-height: 1.55;
}
.pg-page { max-width: 1020px; margin: 0 auto; padding: 22px 20px 64px; }
.pg-header-bar {
  position: sticky;
  top: 12px;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 11px 16px;
  margin-bottom: 18px;
  background: var(--pg-header-bg);
  backdrop-filter: blur(18px) saturate(150%);
  border: 1px solid var(--pg-glass-border);
  border-radius: 16px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.12), inset 0 1px 0 var(--pg-glass-highlight);
}
.pg-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.pg-logo {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  flex-shrink: 0;
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 12.5px;
  letter-spacing: -0.02em;
  box-shadow: 0 3px 10px var(--pg-accent-glow);
}
.pg-title { font-size: 17px; font-weight: 700; margin: 0; letter-spacing: -0.01em; }
.pg-subtitle { color: var(--pg-dim); font-size: 12px; margin: 1px 0 0; }

/* 设置页双栏导航骨架 */
.pg-options-shell {
  display: grid;
  grid-template-columns: 204px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.pg-nav {
  position: sticky;
  top: 84px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 14px;
  padding: 8px;
}
.pg-nav-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--pg-dim);
  border-radius: 10px;
  padding: 9px 11px;
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  transition: background 150ms ease, color 150ms ease, border-color 150ms ease;
}
.pg-nav-btn:hover { background: var(--pg-elevated); color: var(--pg-text); }
.pg-nav-btn.is-active {
  background: var(--pg-accent-soft);
  border-color: rgba(96, 165, 250, 0.35);
  color: var(--pg-accent);
  font-weight: 600;
}
.pg-nav-meta {
  font-size: 11px;
  color: var(--pg-dim);
  font-weight: 400;
  white-space: nowrap;
}
.pg-nav-btn.is-active .pg-nav-meta { color: var(--pg-accent); opacity: 0.85; }
.pg-options-main { min-width: 0; }

@media (max-width: 820px) {
  .pg-options-shell { grid-template-columns: 1fr; gap: 14px; }
  .pg-nav {
    position: static;
    flex-direction: row;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .pg-nav::-webkit-scrollbar { display: none; }
  .pg-nav-btn { white-space: nowrap; flex-shrink: 0; padding: 7px 12px; }
  .pg-nav-meta { display: none; }
}

.pg-card {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 14px;
  padding: 18px 20px;
  margin-bottom: 16px;
}
.pg-card h2 {
  font-size: 15px;
  font-weight: 700;
  margin: 0 0 4px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.pg-card h2::before {
  content: "";
  width: 3px;
  height: 14px;
  border-radius: 999px;
  background: var(--pg-accent);
}
.pg-card-desc { color: var(--pg-dim); font-size: 12.5px; margin: 0 0 14px; }
.pg-section-label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--pg-dim);
  letter-spacing: 0.02em;
  margin: 16px 0 8px;
}
.pg-section-label:first-of-type { margin-top: 2px; }

/* 开关行列表（左说明右开关，科学对齐） */
.pg-toggle-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--pg-border);
  border-radius: 12px;
  background: var(--pg-bg);
  overflow: hidden;
}
.pg-toggle-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 13px;
  cursor: pointer;
  user-select: none;
  transition: background 140ms ease;
}
.pg-toggle-row + .pg-toggle-row { border-top: 1px solid var(--pg-border); }
.pg-toggle-row:hover:not(.is-disabled) { background: var(--pg-elevated); }
.pg-toggle-row.is-disabled { opacity: 0.48; cursor: not-allowed; }
.pg-toggle-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pg-toggle-label { font-size: 13px; font-weight: 500; color: var(--pg-text); }
.pg-toggle-note { font-size: 11.5px; color: var(--pg-dim); line-height: 1.45; }

/* 实时字幕预览画布 */
.pg-preview-stage {
  position: relative;
  min-height: 122px;
  border-radius: 12px;
  margin-bottom: 14px;
  padding: 20px 16px 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  background:
    radial-gradient(circle at 22% 28%, rgba(59, 130, 246, 0.34), transparent 52%),
    radial-gradient(circle at 78% 22%, rgba(168, 85, 247, 0.25), transparent 48%),
    linear-gradient(160deg, #0f172a 0%, #1e293b 55%, #0b1120 100%);
  border: 1px solid var(--pg-border-strong);
  overflow: hidden;
}
.pg-preview-badge {
  position: absolute;
  top: 9px;
  left: 11px;
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.72);
  background: rgba(15, 23, 42, 0.56);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  padding: 2px 8px;
}
.pg-preview-box {
  max-width: 92%;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: background 150ms ease, padding 150ms ease, border-radius 150ms ease;
}
.pg-preview-box[data-bg="transparent"] { background: transparent; padding: 4px 10px; }
.pg-preview-box[data-bg="frosted"] {
  background: rgba(18, 20, 24, var(--pg-ov-opacity, 0.28));
  backdrop-filter: blur(10px);
  padding: 7px 16px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14);
}
.pg-preview-box[data-bg="soft-pill"] {
  background: rgba(0, 0, 0, var(--pg-ov-opacity, 0.45));
  padding: 7px 16px;
  border-radius: 8px;
}
.pg-preview-box[data-bg="gradient"] {
  background: linear-gradient(
    90deg,
    transparent,
    rgba(0, 0, 0, var(--pg-ov-opacity, 0.45)) 14%,
    rgba(0, 0, 0, var(--pg-ov-opacity, 0.45)) 86%,
    transparent
  );
  padding: 7px 26px;
}
.pg-preview-orig {
  color: #ffffff;
  font-weight: 600;
  line-height: 1.38;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.92), 0 0 2px rgba(0, 0, 0, 0.95);
}
.pg-preview-trans {
  color: rgba(241, 245, 249, 0.92);
  font-weight: 500;
  line-height: 1.38;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.92);
  transition: filter 150ms ease;
}
.pg-preview-trans.is-blurred { filter: blur(4px); cursor: help; }
.pg-preview-trans.is-blurred:hover { filter: blur(0); }
.pg-preview-word-past { color: rgba(255, 255, 255, 0.96); }
.pg-preview-word-upcoming { color: rgba(255, 255, 255, 0.56); }
.pg-preview-box[data-hl="soft-tint"] .pg-preview-word-active {
  color: #ffffff;
  background: rgba(59, 130, 246, 0.45);
  border-radius: 4px;
  padding: 0 3px;
}
.pg-preview-box[data-hl="underline"] .pg-preview-word-active {
  color: #93c5fd;
  border-bottom: 2px solid #60a5fa;
  padding: 0 2px;
}

.pg-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px 16px; }
.pg-field { display: flex; flex-direction: column; gap: 5px; }
.pg-field-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.pg-field > span,
.pg-field-head > span:first-child { font-size: 12px; color: var(--pg-dim); font-weight: 500; }
.pg-val-pill {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--pg-accent);
  font-variant-numeric: tabular-nums;
}
.pg-field input[type="text"],
.pg-field input[type="password"],
.pg-field input[type="number"],
.pg-field select,
.pg-field textarea {
  width: 100%;
  background: var(--pg-bg);
  color: var(--pg-text);
  border: 1px solid var(--pg-border);
  border-radius: 9px;
  padding: 7px 10px;
  font-size: 13px;
  font-family: inherit;
  transition: border-color 140ms ease;
}
.pg-field textarea { min-height: 74px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
.pg-field input[type="range"],
.pg-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 5px;
  margin: 8px 0;
  border-radius: 999px;
  outline: none;
  cursor: pointer;
  background: linear-gradient(
    90deg,
    var(--pg-accent) 0%,
    var(--pg-accent) var(--sj-range-pct, 50%),
    var(--pg-border-strong) var(--sj-range-pct, 50%),
    var(--pg-border-strong) 100%
  );
}
.pg-field input[type="range"]::-webkit-slider-thumb,
.pg-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 15px;
  height: 15px;
  border-radius: 999px;
  background: radial-gradient(circle at 30% 30%, #ffffff, #e2e8f0);
  border: 2px solid var(--pg-accent);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.26), inset 0 1px 1px #ffffff;
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 160ms ease;
}
.pg-field input[type="range"]:hover::-webkit-slider-thumb,
.pg-range:hover::-webkit-slider-thumb {
  transform: scale(1.16);
  box-shadow: 0 0 0 5px var(--pg-accent-soft), 0 2px 8px rgba(0, 0, 0, 0.3);
}
.pg-field input[type="range"]:active::-webkit-slider-thumb,
.pg-range:active::-webkit-slider-thumb {
  transform: scale(0.95);
  box-shadow: 0 0 0 7px var(--pg-accent-soft);
}
.pg-field select:disabled { opacity: 0.5; }
.pg-field input:not([type="range"]):focus, .pg-field select:focus, .pg-field textarea:focus {
  outline: 2px solid var(--pg-accent-soft);
  border-color: var(--pg-accent);
}

/* 共享分段控制器（pg 前缀） */
.pg-seg {
  position: relative;
  display: inline-flex;
  align-items: center;
  background: var(--pg-pill-track);
  border: 1px solid var(--pg-border);
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.1);
  border-radius: 999px;
  padding: 3px;
  gap: 2px;
  user-select: none;
}
.pg-seg.is-full { display: flex; width: 100%; }
.pg-seg.is-full .pg-seg-btn { flex: 1; text-align: center; }
.pg-seg-indicator {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 0;
  border-radius: 999px;
  background: var(--pg-seg-pill-bg);
  border: 1px solid var(--pg-seg-pill-border);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14), inset 0 1px 0 var(--pg-glass-highlight);
  pointer-events: none;
  z-index: 0;
}
.pg-seg-indicator.is-ready {
  transition:
    transform 260ms cubic-bezier(0.22, 1.24, 0.36, 1),
    width 240ms cubic-bezier(0.22, 1, 0.36, 1);
}
.pg-seg-btn {
  position: relative;
  z-index: 1;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--pg-dim);
  padding: 4px 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: color 150ms ease, transform 120ms ease;
}
.pg-seg-btn:hover { color: var(--pg-text); }
.pg-seg-btn:active { transform: scale(0.96); }
.pg-seg-btn.is-active { color: var(--pg-text); font-weight: 600; }

/* 玻璃态开关 */
.pg-switch-input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
  pointer-events: none;
}
.pg-switch {
  position: relative;
  flex: 0 0 auto;
  width: 36px;
  height: 20px;
  border-radius: 999px;
  background: var(--pg-switch-track);
  border: 1px solid var(--pg-glass-border);
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.22);
  transition: background 220ms ease, box-shadow 220ms ease, border-color 220ms ease;
}
.pg-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: radial-gradient(circle at 30% 30%, #ffffff, #e2e8f0);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32), inset 0 1px 1px #ffffff;
  transition: transform 240ms cubic-bezier(0.22, 1.3, 0.36, 1), width 130ms ease;
}
.pg-toggle-row:not(.is-disabled):active .pg-switch-thumb { width: 17px; }
.pg-switch-input:checked + .pg-switch {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(147, 197, 253, 0.55);
  box-shadow: 0 0 12px var(--pg-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}
.pg-switch-input:checked + .pg-switch .pg-switch-thumb { transform: translateX(16px); }
.pg-toggle-row:not(.is-disabled):active .pg-switch-input:checked + .pg-switch .pg-switch-thumb {
  transform: translateX(13px);
}
.pg-switch-input:focus-visible + .pg-switch {
  outline: 2px solid var(--pg-accent);
  outline-offset: 2px;
}

.pg-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pg-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; align-items: center; }
.pg-btn {
  position: relative;
  overflow: hidden;
  appearance: none;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-glass-bg);
  color: var(--pg-text);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 12.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--pg-glass-highlight), 0 2px 6px rgba(0, 0, 0, 0.08);
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 160ms ease,
    box-shadow 160ms ease,
    color 160ms ease;
}
.pg-btn::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at var(--sj-mx, 50%) var(--sj-my, 50%), var(--pg-glass-sheen), transparent 65%);
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.pg-btn:hover:not(:disabled)::after { opacity: 1; }
.pg-btn:hover:not(:disabled) {
  border-color: var(--pg-accent);
  color: var(--pg-accent);
  box-shadow: 0 0 14px var(--pg-accent-soft), inset 0 1px 0 var(--pg-glass-highlight);
}
.pg-btn:active:not(:disabled) { transform: scale(0.95); }
.pg-btn.primary {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(191, 219, 254, 0.45);
  color: #fff;
  box-shadow: 0 4px 14px var(--pg-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
}
.pg-btn.primary:hover:not(:disabled) {
  color: #fff;
  border-color: rgba(219, 234, 254, 0.72);
  box-shadow: 0 4px 18px var(--pg-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.52);
}
.pg-btn.primary.is-dirty { animation: pg-dirty-pulse 2s ease-in-out infinite; }
@keyframes pg-dirty-pulse {
  0%, 100% {
    box-shadow: 0 4px 14px var(--pg-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
  }
  50% {
    box-shadow: 0 4px 20px var(--pg-accent-glow), 0 0 0 4px var(--pg-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.52);
  }
}
.pg-btn.active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.25), rgba(96, 165, 250, 0.13));
  border-color: rgba(96, 165, 250, 0.45);
  color: var(--pg-accent);
  font-weight: 600;
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.25);
}
.pg-btn.danger {
  color: var(--pg-danger);
  border-color: rgba(251, 113, 133, 0.42);
  background: transparent;
}
.pg-btn.danger:hover:not(:disabled) {
  color: var(--pg-danger);
  border-color: var(--pg-danger);
  box-shadow: 0 0 12px rgba(251, 113, 133, 0.2);
}
.pg-btn:disabled { opacity: 0.45; cursor: default; }

.pg-dirty-badge {
  font-size: 11.5px;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--pg-accent-soft);
  color: var(--pg-accent);
  border: 1px solid rgba(96, 165, 250, 0.35);
}
.pg-stat-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}
.pg-stat-box {
  background: var(--pg-bg);
  border: 1px solid var(--pg-border);
  border-radius: 11px;
  padding: 10px 12px;
}
.pg-stat-label { font-size: 11.5px; color: var(--pg-dim); }
.pg-stat-val { font-size: 17px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }

.pg-note { color: var(--pg-dim); font-size: 12px; margin-top: 6px; }
.pg-effect-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}
.pg-effect-card {
  appearance: none;
  text-align: left;
  padding: 10px 11px;
  border-radius: 11px;
  border: 1px solid var(--pg-border);
  background: var(--pg-bg);
  color: var(--pg-text);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: inherit;
  transition:
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 150ms ease,
    background-color 150ms ease,
    box-shadow 160ms ease;
}
.pg-effect-card:hover {
  border-color: var(--pg-accent);
  box-shadow: 0 0 12px var(--pg-accent-soft);
}
.pg-effect-card:active { transform: scale(0.98); }
.pg-effect-card.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.16), rgba(96, 165, 250, 0.06));
  border-color: var(--pg-accent);
  box-shadow: 0 0 0 1px var(--pg-accent-soft), inset 0 1px 0 var(--pg-glass-highlight);
}
.pg-effect-card-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--pg-text);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.pg-effect-card.is-active .pg-effect-card-title { color: var(--pg-accent); }
.pg-effect-card-desc {
  font-size: 11px;
  line-height: 1.45;
  color: var(--pg-dim);
}
.pg-status { font-size: 12.5px; margin-top: 10px; }
.pg-status.ok { color: var(--pg-ok); }
.pg-status.error { color: var(--pg-danger); }
.pg-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.pg-table td { padding: 7px 4px; border-bottom: 1px solid var(--pg-border); }
.pg-table tr:last-child td { border-bottom: none; }
.pg-table td:last-child { text-align: right; }
.pg-key {
  position: relative;
  overflow: hidden;
  appearance: none;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-glass-bg);
  color: var(--pg-text);
  border-radius: 999px;
  padding: 3.5px 12px;
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  cursor: pointer;
  min-width: 82px;
  box-shadow: inset 0 1px 0 var(--pg-glass-highlight), 0 1px 4px rgba(0, 0, 0, 0.08);
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms ease, box-shadow 150ms ease, color 150ms ease;
}
.pg-key:hover {
  border-color: var(--pg-accent);
  color: var(--pg-accent);
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 var(--pg-glass-highlight);
}
.pg-key:active { transform: scale(0.94); }
.pg-key.listening { border-color: var(--pg-accent); color: var(--pg-accent); box-shadow: 0 0 0 3px var(--pg-accent-soft); }
.pg-footer { color: var(--pg-dim); font-size: 11.5px; text-align: center; margin-top: 24px; }
.pg-footer a { color: var(--pg-accent); }
.pg-warn { color: var(--pg-danger); font-size: 12px; margin-top: 6px; }

/* ---------- Popup 科学紧凑布局 ---------- */
.pp { width: 348px; min-height: auto; padding: 11px; background: var(--pg-bg); color: var(--pg-text); font-family: inherit; }
.pp-card {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 14px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pp-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.pp-brand { display: flex; align-items: center; gap: 9px; min-width: 0; }
.pp-icon-btn {
  appearance: none;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-glass-bg);
  color: var(--pg-dim);
  width: 30px;
  height: 30px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color 150ms ease, color 150ms ease, transform 150ms ease;
}
.pp-icon-btn:hover { border-color: var(--pg-accent); color: var(--pg-accent); }
.pp-icon-btn:active { transform: scale(0.92); }
.pp-status-box {
  background: var(--pg-bg);
  border: 1px solid var(--pg-border);
  border-radius: 10px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.pp-status-box.ok {
  border-color: rgba(96, 165, 250, 0.35);
  background: var(--pg-accent-soft);
}
.pp-video-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--pg-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pp-status-meta {
  font-size: 11.5px;
  color: var(--pg-dim);
  display: flex;
  align-items: center;
  gap: 6px;
}
.pp-status-box.ok .pp-status-meta { color: var(--pg-accent); font-weight: 500; }
.pp-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--pg-dim);
  flex-shrink: 0;
}
.pp-status-box.ok .pp-dot { background: var(--pg-ok); box-shadow: 0 0 6px var(--pg-ok); }

.pp-toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.pp-tile {
  position: relative;
  overflow: hidden;
  appearance: none;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-glass-bg);
  color: var(--pg-text);
  border-radius: 11px;
  padding: 8px 10px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  box-shadow: inset 0 1px 0 var(--pg-glass-highlight);
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms ease, background 150ms ease, color 150ms ease;
}
.pp-tile:hover:not(:disabled) { border-color: var(--pg-accent); color: var(--pg-accent); }
.pp-tile:active:not(:disabled) { transform: scale(0.96); }
.pp-tile.active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.2), rgba(96, 165, 250, 0.1));
  border-color: rgba(96, 165, 250, 0.45);
  color: var(--pg-accent);
  font-weight: 600;
}
.pp-tile:disabled { opacity: 0.42; cursor: default; }
.pp-tile-state {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--pg-pill-track);
  color: var(--pg-dim);
}
.pp-tile.active .pp-tile-state {
  background: var(--pg-accent);
  color: #ffffff;
}

.pp-switch-bar {
  border: 1px solid var(--pg-border);
  border-radius: 11px;
  background: var(--pg-bg);
  overflow: hidden;
}
.pp-switch-bar .pg-toggle-row { padding: 8px 10px; }
.pp-switch-bar .pg-toggle-label { font-size: 12.5px; }

.pp-actions-row { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.pp-actions-row .pg-btn { width: 100%; padding: 7px 10px; font-size: 12px; }

.pp-offline {
  padding-top: 9px;
  border-top: 1px solid var(--pg-border);
}
.pp-offline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
}
.pp-offline-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 164px;
  overflow-y: auto;
}
.pp-offline-item {
  appearance: none;
  width: 100%;
  text-align: left;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-glass-bg);
  color: var(--pg-text);
  border-radius: 10px;
  padding: 7px 10px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  box-shadow: inset 0 1px 0 var(--pg-glass-highlight);
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms ease, background 150ms ease;
}
.pp-offline-item:hover {
  border-color: var(--pg-accent);
  background: var(--pg-accent-soft);
}
.pp-offline-item:active { transform: scale(0.98); }
.pp-offline-title {
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pp-offline-meta { font-size: 11px; color: var(--pg-dim); }
.pp-footer { display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: var(--pg-dim); }
.pp-link { appearance: none; border: none; background: none; color: var(--pg-accent); cursor: pointer; font-size: 11.5px; font-weight: 500; padding: 0; }
.pp-link:hover { text-decoration: underline; }

@media (prefers-reduced-motion: reduce) {
  .pg-btn.primary.is-dirty { animation: none !important; }
  .pg-btn, .pg-key, .pg-switch, .pg-switch-thumb, .pg-seg-indicator, .pp-tile, .pp-offline-item { transition: none !important; }
}
${DICT_HOVER_CSS}
`;
