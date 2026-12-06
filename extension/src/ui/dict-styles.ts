export const DICT_HOVER_CSS = `
.sj-dict-word {
  pointer-events: auto;
  cursor: pointer;
  border-radius: 4px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  transition: background 120ms ease, color 120ms ease;
}
.sj-overlay .sj-dict-word:hover,
.lib-overlay-orig .sj-dict-word:hover {
  background: rgba(59, 130, 246, 0.36);
  color: #ffffff;
  text-decoration: underline rgba(147, 197, 253, 0.9) 2px;
  text-underline-offset: 3px;
}
.sj-row-text .sj-dict-word:hover,
.lib-cue-text .sj-dict-word:hover {
  background: var(--sj-accent-soft);
  color: var(--sj-accent);
}

.sj-dict-card {
  position: fixed;
  z-index: 2147483004;
  width: min(328px, calc(100vw - 24px));
  max-height: min(340px, calc(100vh - 24px));
  display: flex;
  flex-direction: column;
  background: var(--sj-bg);
  color: var(--sj-text);
  border: 1px solid var(--sj-border-strong);
  border-radius: 14px;
  box-shadow:
    0 4px 12px rgba(0, 0, 0, 0.12),
    0 18px 42px -12px rgba(0, 0, 0, 0.28);
  overflow: hidden;
  pointer-events: auto;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.5;
  animation: sj-dict-in 150ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.sj-root[data-theme="dark"] .sj-dict-card,
:root[data-theme="dark"] .sj-dict-card {
  box-shadow:
    0 6px 18px rgba(0, 0, 0, 0.45),
    0 22px 48px -12px rgba(0, 0, 0, 0.65);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .sj-dict-card {
    box-shadow:
      0 6px 18px rgba(0, 0, 0, 0.45),
      0 22px 48px -12px rgba(0, 0, 0, 0.65);
  }
}
@keyframes sj-dict-in {
  from { opacity: 0; transform: translateY(4px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.sj-dict-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 11px;
  background: var(--sj-surface);
  border-bottom: 1px solid var(--sj-border);
  flex: 0 0 auto;
}
.sj-dict-badge {
  display: inline-flex;
  align-items: center;
  color: var(--sj-accent);
}
.sj-dict-head-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--sj-dim);
}
.sj-dict-pause-pill {
  font-size: 10.5px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--sj-accent-soft);
  color: var(--sj-accent);
}
.sj-dict-head-actions {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.sj-dict-sound-btn,
.sj-dict-close-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sj-dim);
  width: 24px;
  height: 24px;
  border-radius: 7px;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.sj-dict-sound-btn:hover,
.sj-dict-close-btn:hover {
  background: var(--sj-hover);
  color: var(--sj-text);
}
.sj-dict-sound-btn.is-speaking {
  background: var(--sj-accent-soft);
  border-color: var(--sj-accent);
  color: var(--sj-accent);
}

.sj-dict-body {
  padding: 10px 13px 12px;
  overflow-y: auto;
  min-height: 0;
  flex: 1 1 auto;
}
.sj-dict-body::-webkit-scrollbar { width: 5px; }
.sj-dict-body::-webkit-scrollbar-thumb {
  background: var(--sj-border-strong);
  border-radius: 999px;
}

.sj-dict-word-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 8px;
}
.sj-dict-lemma {
  font-size: 18px;
  font-weight: 700;
  color: var(--sj-text);
  line-height: 1.25;
  word-break: break-word;
}
.sj-dict-from {
  font-size: 11px;
  color: var(--sj-dim);
}
.sj-dict-phonetic {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--sj-dim);
}
.sj-dict-phonetic em {
  font-style: normal;
  font-size: 10px;
  font-weight: 600;
  padding: 0 4px;
  border-radius: 4px;
  background: var(--sj-surface);
  border: 1px solid var(--sj-border);
  color: var(--sj-dim);
}

.sj-dict-senses {
  margin-top: 9px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.sj-dict-group {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  column-gap: 7px;
  align-items: start;
}
.sj-dict-group + .sj-dict-group {
  padding-top: 7px;
  border-top: 1px dashed var(--sj-border);
}
.sj-dict-pos {
  width: 20px;
  height: 18px;
  margin-top: 2px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  font-weight: 600;
  border-radius: 4px;
  background: var(--sj-surface);
  border: 1px solid var(--sj-border);
  color: var(--sj-dim);
}
.sj-dict-group-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sj-dict-sense {
  font-size: 13px;
  line-height: 1.5;
  color: var(--sj-text);
  word-break: break-word;
}
.sj-dict-hint {
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--sj-dim);
}
`;
