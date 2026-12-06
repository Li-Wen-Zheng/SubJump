import { DICT_HOVER_CSS } from './dict-styles';

export const PAGE_STYLES = `
:root {
  --pg-bg: #f6f7f9;
  --pg-card: #ffffff;
  --pg-elevated: #f3f4f6;
  --pg-text: #111827;
  --pg-dim: #6b7280;
  --pg-border: rgba(15, 23, 42, 0.1);
  --pg-border-strong: rgba(15, 23, 42, 0.18);
  --pg-accent: #2563eb;
  --pg-accent-soft: rgba(37, 99, 235, 0.09);
  --pg-danger: #e11d48;
  --pg-ok: #16a34a;
  --pg-header-bg: rgba(255, 255, 255, 0.86);
  --pg-accent-glow: rgba(37, 99, 235, 0.26);
  --pg-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(241, 245, 249, 0.88));
  --pg-glass-border: rgba(15, 23, 42, 0.12);
  --pg-glass-highlight: rgba(255, 255, 255, 0.95);
  --pg-glass-sheen: rgba(37, 99, 235, 0.14);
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
  --pg-bg: #0f1115;
  --pg-card: #17191e;
  --pg-elevated: #20232b;
  --pg-text: #f3f4f6;
  --pg-dim: #9ca3af;
  --pg-border: rgba(255, 255, 255, 0.09);
  --pg-border-strong: rgba(255, 255, 255, 0.18);
  --pg-accent: #60a5fa;
  --pg-accent-soft: rgba(96, 165, 250, 0.16);
  --pg-danger: #fb7185;
  --pg-ok: #4ade80;
  --pg-header-bg: rgba(23, 25, 30, 0.82);
  --pg-accent-glow: rgba(96, 165, 250, 0.38);
  --pg-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.03));
  --pg-glass-border: rgba(255, 255, 255, 0.14);
  --pg-glass-highlight: rgba(255, 255, 255, 0.18);
  --pg-glass-sheen: rgba(255, 255, 255, 0.24);
  --pg-switch-track: rgba(128, 128, 128, 0.28);
  color-scheme: dark;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --pg-bg: #0f1115;
    --pg-card: #17191e;
    --pg-elevated: #20232b;
    --pg-text: #f3f4f6;
    --pg-dim: #9ca3af;
    --pg-border: rgba(255, 255, 255, 0.09);
    --pg-border-strong: rgba(255, 255, 255, 0.18);
    --pg-accent: #60a5fa;
    --pg-accent-soft: rgba(96, 165, 250, 0.16);
    --pg-danger: #fb7185;
    --pg-ok: #4ade80;
    --pg-header-bg: rgba(23, 25, 30, 0.82);
    --pg-accent-glow: rgba(96, 165, 250, 0.38);
    --pg-glass-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.03));
    --pg-glass-border: rgba(255, 255, 255, 0.14);
    --pg-glass-highlight: rgba(255, 255, 255, 0.18);
    --pg-glass-sheen: rgba(255, 255, 255, 0.24);
    --pg-switch-track: rgba(128, 128, 128, 0.28);
    color-scheme: dark;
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
  line-height: 1.6;
}
.pg-page { max-width: 900px; margin: 0 auto; padding: 26px 20px 70px; }
.pg-header-bar {
  position: sticky;
  top: 12px;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  margin-bottom: 18px;
  background: var(--pg-header-bg);
  backdrop-filter: blur(18px) saturate(150%);
  border: 1px solid var(--pg-glass-border);
  border-radius: 16px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14), inset 0 1px 0 var(--pg-glass-highlight);
}
.pg-brand { display: flex; align-items: center; gap: 10px; }
.pg-logo {
  width: 30px; height: 30px; border-radius: 8px;
  background: var(--pg-accent);
  color: #fff; display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 13px;
}
.pg-title { font-size: 18px; font-weight: 700; margin: 0; }
.pg-subtitle { color: var(--pg-dim); font-size: 12.5px; margin: 1px 0 0; }
.pg-card {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 14px;
  padding: 18px 20px;
  margin-bottom: 16px;
}
.pg-card h2 {
  font-size: 15px;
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
.pg-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px 18px; }
.pg-field { display: flex; flex-direction: column; gap: 5px; }
.pg-field > span { font-size: 12px; color: var(--pg-dim); }
.pg-field input[type="text"],
.pg-field input[type="password"],
.pg-field input[type="number"],
.pg-field select,
.pg-field textarea {
  width: 100%;
  background: var(--pg-bg);
  color: var(--pg-text);
  border: 1px solid var(--pg-border);
  border-radius: 8px;
  padding: 7px 10px;
  font-size: 13px;
  font-family: inherit;
}
.pg-field textarea { min-height: 74px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
.pg-field input[type="range"] {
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
.pg-field input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 15px;
  height: 15px;
  border-radius: 999px;
  background: radial-gradient(circle at 30% 30%, #ffffff, #e2e8f0);
  border: 2px solid var(--pg-accent);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28), inset 0 1px 1px #ffffff;
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease;
}
.pg-field input[type="range"]:hover::-webkit-slider-thumb {
  transform: scale(1.16);
  box-shadow: 0 0 0 5px var(--pg-accent-soft), 0 2px 8px rgba(0, 0, 0, 0.32);
}
.pg-field input[type="range"]:active::-webkit-slider-thumb {
  transform: scale(0.95);
  box-shadow: 0 0 0 7px var(--pg-accent-soft);
}
.pg-field select:disabled { opacity: 0.5; }
.pg-field input:not([type="range"]):focus, .pg-field select:focus, .pg-field textarea:focus {
  outline: 2px solid var(--pg-accent-soft);
  border-color: var(--pg-accent);
}
.pg-check {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  cursor: pointer;
  user-select: none;
}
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
  transition: background 240ms ease, box-shadow 240ms ease, border-color 240ms ease;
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
  transition: transform 260ms cubic-bezier(0.22, 1.32, 0.36, 1), width 140ms ease;
}
.pg-check:active .pg-switch-thumb { width: 17px; }
.pg-switch-input:checked + .pg-switch {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(147, 197, 253, 0.55);
  box-shadow: 0 0 12px var(--pg-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}
.pg-switch-input:checked + .pg-switch .pg-switch-thumb {
  transform: translateX(16px);
}
.pg-check:active .pg-switch-input:checked + .pg-switch .pg-switch-thumb {
  transform: translateX(13px);
}
.pg-switch-input:focus-visible + .pg-switch {
  outline: 2px solid var(--pg-accent);
  outline-offset: 2px;
}
.pg-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.pg-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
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
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--pg-glass-highlight), 0 2px 6px rgba(0, 0, 0, 0.1);
  transition:
    transform 170ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 180ms ease,
    box-shadow 180ms ease,
    color 180ms ease;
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
  font-weight: 500;
  box-shadow: 0 4px 14px var(--pg-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
}
.pg-btn.primary:hover:not(:disabled) {
  color: #fff;
  border-color: rgba(219, 234, 254, 0.72);
  box-shadow: 0 4px 18px var(--pg-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.52);
}
.pg-btn.primary.is-dirty {
  animation: pg-dirty-pulse 2s ease-in-out infinite;
}
@keyframes pg-dirty-pulse {
  0%, 100% {
    box-shadow: 0 4px 14px var(--pg-accent-glow), inset 0 1px 0 rgba(255, 255, 255, 0.4);
  }
  50% {
    box-shadow: 0 4px 20px var(--pg-accent-glow), 0 0 0 4px var(--pg-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.52);
  }
}
.pg-btn.active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.28), rgba(96, 165, 250, 0.14));
  border-color: rgba(96, 165, 250, 0.45);
  color: var(--pg-accent);
  font-weight: 600;
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.25);
}
.pg-btn.danger {
  color: var(--pg-danger);
  border-color: rgba(251, 113, 133, 0.45);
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
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--pg-accent-soft);
  color: var(--pg-accent);
  border: 1px solid var(--pg-border-strong);
}
.pg-note { color: var(--pg-dim); font-size: 12px; margin-top: 6px; }
.pg-status { font-size: 12.5px; margin-top: 10px; }
.pg-status.ok { color: var(--pg-ok); }
.pg-status.error { color: var(--pg-danger); }
.pg-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.pg-table td { padding: 6px 4px; border-bottom: 1px solid var(--pg-border); }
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
  min-width: 76px;
  box-shadow: inset 0 1px 0 var(--pg-glass-highlight), 0 1px 4px rgba(0, 0, 0, 0.1);
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms ease, box-shadow 160ms ease, color 160ms ease;
}
.pg-key:hover {
  border-color: var(--pg-accent);
  color: var(--pg-accent);
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 var(--pg-glass-highlight);
}
.pg-key:active { transform: scale(0.94); }
.pg-key.listening { border-color: var(--pg-accent); color: var(--pg-accent); box-shadow: 0 0 0 3px var(--pg-accent-soft); }
.pg-footer { color: var(--pg-dim); font-size: 11.5px; text-align: center; margin-top: 26px; }
.pg-footer a { color: var(--pg-accent); }
.pg-warn { color: var(--pg-danger); font-size: 12px; margin-top: 6px; }

.pp { width: 336px; min-height: auto; padding: 12px; background: var(--pg-bg); color: var(--pg-text); font-family: inherit; }
.pp-card {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 13px;
  padding: 13px;
}
.pp-brand { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; }
.pp-video-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--pg-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 6px;
}
.pp-status {
  font-size: 12px;
  color: var(--pg-dim);
  background: var(--pg-bg);
  border: 1px solid var(--pg-border);
  border-radius: 8px;
  padding: 6px 9px;
  margin: 6px 0 10px;
}
.pp-status.ok {
  color: var(--pg-accent);
  border-color: var(--pg-border-strong);
  background: var(--pg-accent-soft);
}
.pp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.pp-grid .pg-btn { width: 100%; text-align: center; }
.pp-span-2 { grid-column: span 2; }
.pp-offline {
  margin-top: 10px;
  padding-top: 10px;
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
  max-height: 170px;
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
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms ease, background 160ms ease, box-shadow 160ms ease;
}
.pp-offline-item:hover {
  border-color: var(--pg-accent);
  background: var(--pg-accent-soft);
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 var(--pg-glass-highlight);
}
.pp-offline-item:active { transform: scale(0.98); }
.pp-offline-title {
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pp-offline-meta {
  font-size: 11px;
  color: var(--pg-dim);
}
.pp-footer { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; font-size: 11px; color: var(--pg-dim); }
.pp-link { appearance: none; border: none; background: none; color: var(--pg-accent); cursor: pointer; font-size: 11.5px; padding: 0; }
@media (prefers-reduced-motion: reduce) {
  .pg-btn.primary.is-dirty { animation: none !important; }
  .pg-btn, .pg-key, .pg-switch, .pg-switch-thumb, .pp-offline-item { transition: none !important; }
}
${DICT_HOVER_CSS}
`;
