const DARK_DICT_TOKENS = `
  --sj-dict-bg:
    linear-gradient(
      156deg,
      rgba(255, 255, 255, 0.15) 0%,
      rgba(255, 255, 255, 0.045) 34%,
      rgba(255, 255, 255, 0.012) 66%,
      rgba(186, 220, 255, 0.075) 100%
    ),
    rgba(20, 24, 34, 0.58);
  --sj-dict-backdrop: blur(32px) saturate(195%) brightness(0.84);
  --sj-dict-rim: linear-gradient(
    146deg,
    rgba(255, 255, 255, 0.56) 0%,
    rgba(255, 255, 255, 0.18) 28%,
    rgba(255, 255, 255, 0.055) 58%,
    rgba(191, 224, 255, 0.30) 100%
  );
  --sj-dict-shadow:
    0 0 0 0.5px rgba(0, 0, 0, 0.42),
    0 12px 30px -6px rgba(0, 0, 0, 0.44),
    0 28px 68px -16px rgba(0, 0, 0, 0.62),
    inset 0 1px 0.5px rgba(255, 255, 255, 0.32),
    inset 0 -1px 1px rgba(0, 0, 0, 0.24);
  --sj-dict-sheen: rgba(255, 255, 255, 0.11);
  --sj-dict-btn-sheen: rgba(255, 255, 255, 0.26);
  --sj-dict-text: rgba(255, 255, 255, 0.96);
  --sj-dict-sense-text: rgba(248, 250, 252, 0.92);
  --sj-dict-dim: rgba(226, 232, 240, 0.70);
  --sj-dict-text-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
  --sj-dict-accent: #7cc0ff;
  --sj-dict-ctrl-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.15), rgba(255, 255, 255, 0.05));
  --sj-dict-ctrl-hover-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.25), rgba(255, 255, 255, 0.10));
  --sj-dict-ctrl-border: rgba(255, 255, 255, 0.17);
  --sj-dict-ctrl-hover-border: rgba(255, 255, 255, 0.32);
  --sj-dict-ctrl-highlight: rgba(255, 255, 255, 0.28);
  --sj-dict-speak-bg: linear-gradient(145deg, rgba(96, 165, 250, 0.44), rgba(37, 99, 235, 0.28));
  --sj-dict-speak-border: rgba(191, 219, 254, 0.52);
  --sj-dict-speak-glow: 0 0 16px rgba(96, 165, 250, 0.40);
  --sj-dict-tag-bg: rgba(255, 255, 255, 0.14);
  --sj-dict-tag-text: rgba(255, 255, 255, 0.88);
  --sj-dict-pause-bg: rgba(96, 165, 250, 0.18);
  --sj-dict-pause-border: rgba(147, 197, 253, 0.30);
  --sj-dict-pause-text: #dbeafe;
  --sj-dict-pause-dot: #60a5fa;
  --sj-dict-from-bg: rgba(255, 255, 255, 0.08);
  --sj-dict-from-border: rgba(255, 255, 255, 0.13);
  --sj-dict-divider: linear-gradient(
    90deg,
    rgba(255, 255, 255, 0.02),
    rgba(255, 255, 255, 0.17) 18%,
    rgba(255, 255, 255, 0.17) 82%,
    rgba(255, 255, 255, 0.02)
  );
  --sj-dict-group-sep: rgba(255, 255, 255, 0.095);
  --sj-dict-well-bg: rgba(255, 255, 255, 0.06);
  --sj-dict-well-border: rgba(255, 255, 255, 0.11);
  --sj-dict-skel-base: rgba(255, 255, 255, 0.10);
  --sj-dict-skel-shine: rgba(255, 255, 255, 0.24);
  --sj-dict-scroll-thumb: rgba(255, 255, 255, 0.24);
  --sj-dict-pos-bg: rgba(255, 255, 255, 0.11);
  --sj-dict-pos-border: rgba(255, 255, 255, 0.18);
  --sj-dict-pos-text: rgba(241, 245, 249, 0.90);
  --sj-dict-pos-n-bg: rgba(96, 165, 250, 0.21);
  --sj-dict-pos-n-border: rgba(147, 197, 253, 0.36);
  --sj-dict-pos-n-text: #bfdbfe;
  --sj-dict-pos-v-bg: rgba(52, 211, 153, 0.19);
  --sj-dict-pos-v-border: rgba(110, 231, 183, 0.34);
  --sj-dict-pos-v-text: #a7f3d0;
  --sj-dict-pos-a-bg: rgba(167, 139, 250, 0.21);
  --sj-dict-pos-a-border: rgba(196, 181, 253, 0.36);
  --sj-dict-pos-a-text: #ddd6fe;
  --sj-dict-pos-r-bg: rgba(251, 191, 36, 0.19);
  --sj-dict-pos-r-border: rgba(253, 224, 71, 0.32);
  --sj-dict-pos-r-text: #fde68a;
`;

export const DICT_HOVER_CSS = `
.sj-dict-word {
  pointer-events: auto;
  cursor: pointer;
  border-radius: 5px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  transition: background 140ms ease, color 140ms ease, box-shadow 140ms ease;
}
.sj-overlay .sj-dict-word:hover,
.lib-overlay-orig .sj-dict-word:hover {
  background: rgba(96, 165, 250, 0.30);
  box-shadow:
    0 0 0 1px rgba(191, 219, 254, 0.40),
    inset 0 1px 0 rgba(255, 255, 255, 0.28);
  color: #ffffff;
  text-decoration: none;
}
.sj-row-text .sj-dict-word:hover,
.lib-cue-text .sj-dict-word:hover {
  background: var(--sj-accent-soft);
  box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.22);
  color: var(--sj-accent);
}
.sj-dict-phrase,
.sj-dict-phrase-gap {
  text-decoration-line: underline;
  text-decoration-style: dotted;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 4px;
}
.sj-overlay .sj-dict-phrase,
.sj-overlay .sj-dict-phrase-gap,
.lib-overlay-orig .sj-dict-phrase,
.lib-overlay-orig .sj-dict-phrase-gap {
  text-decoration-color: rgba(125, 211, 252, 0.85);
}
.sj-row-text .sj-dict-phrase,
.sj-row-text .sj-dict-phrase-gap,
.lib-cue-text .sj-dict-phrase,
.lib-cue-text .sj-dict-phrase-gap {
  text-decoration-color: color-mix(in srgb, var(--sj-accent) 72%, transparent);
}
.sj-dict-switch-btn {
  cursor: pointer;
  font-family: inherit;
  color: var(--sj-dict-accent);
  transition: background 140ms ease, border-color 140ms ease;
}
.sj-dict-switch-btn:hover {
  background: var(--sj-dict-ctrl-hover-bg);
  border-color: var(--sj-dict-ctrl-hover-border);
}

.sj-dict-card {
  --sj-dict-bg:
    linear-gradient(
      156deg,
      rgba(255, 255, 255, 0.78) 0%,
      rgba(248, 251, 255, 0.58) 44%,
      rgba(238, 245, 255, 0.66) 100%
    );
  --sj-dict-backdrop: blur(34px) saturate(210%) brightness(1.05);
  --sj-dict-rim: linear-gradient(
    146deg,
    rgba(255, 255, 255, 0.98) 0%,
    rgba(255, 255, 255, 0.64) 32%,
    rgba(15, 23, 42, 0.08) 64%,
    rgba(255, 255, 255, 0.84) 100%
  );
  --sj-dict-shadow:
    0 0 0 0.5px rgba(15, 23, 42, 0.11),
    0 10px 26px -6px rgba(15, 23, 42, 0.14),
    0 26px 58px -14px rgba(15, 23, 42, 0.22),
    inset 0 1px 0.5px rgba(255, 255, 255, 0.98),
    inset 0 -1px 1px rgba(15, 23, 42, 0.05);
  --sj-dict-sheen: rgba(255, 255, 255, 0.62);
  --sj-dict-btn-sheen: rgba(37, 99, 235, 0.16);
  --sj-dict-text: rgba(15, 23, 42, 0.96);
  --sj-dict-sense-text: rgba(15, 23, 42, 0.88);
  --sj-dict-dim: rgba(51, 65, 85, 0.74);
  --sj-dict-text-shadow: none;
  --sj-dict-accent: #2563eb;
  --sj-dict-ctrl-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.88), rgba(241, 245, 249, 0.58));
  --sj-dict-ctrl-hover-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(235, 243, 255, 0.86));
  --sj-dict-ctrl-border: rgba(15, 23, 42, 0.095);
  --sj-dict-ctrl-hover-border: rgba(37, 99, 235, 0.28);
  --sj-dict-ctrl-highlight: rgba(255, 255, 255, 0.96);
  --sj-dict-speak-bg: linear-gradient(145deg, rgba(59, 130, 246, 0.22), rgba(37, 99, 235, 0.12));
  --sj-dict-speak-border: rgba(37, 99, 235, 0.38);
  --sj-dict-speak-glow: 0 0 14px rgba(37, 99, 235, 0.24);
  --sj-dict-tag-bg: rgba(15, 23, 42, 0.07);
  --sj-dict-tag-text: rgba(30, 41, 59, 0.80);
  --sj-dict-pause-bg: rgba(37, 99, 235, 0.10);
  --sj-dict-pause-border: rgba(37, 99, 235, 0.22);
  --sj-dict-pause-text: #1d4ed8;
  --sj-dict-pause-dot: #2563eb;
  --sj-dict-from-bg: rgba(15, 23, 42, 0.055);
  --sj-dict-from-border: rgba(15, 23, 42, 0.09);
  --sj-dict-divider: linear-gradient(
    90deg,
    rgba(15, 23, 42, 0.015),
    rgba(15, 23, 42, 0.11) 18%,
    rgba(15, 23, 42, 0.11) 82%,
    rgba(15, 23, 42, 0.015)
  );
  --sj-dict-group-sep: rgba(15, 23, 42, 0.075);
  --sj-dict-well-bg: rgba(15, 23, 42, 0.045);
  --sj-dict-well-border: rgba(15, 23, 42, 0.08);
  --sj-dict-skel-base: rgba(15, 23, 42, 0.075);
  --sj-dict-skel-shine: rgba(255, 255, 255, 0.65);
  --sj-dict-scroll-thumb: rgba(15, 23, 42, 0.20);
  --sj-dict-pos-bg: rgba(15, 23, 42, 0.06);
  --sj-dict-pos-border: rgba(15, 23, 42, 0.10);
  --sj-dict-pos-text: #475569;
  --sj-dict-pos-n-bg: rgba(37, 99, 235, 0.11);
  --sj-dict-pos-n-border: rgba(37, 99, 235, 0.22);
  --sj-dict-pos-n-text: #1d4ed8;
  --sj-dict-pos-v-bg: rgba(5, 150, 105, 0.11);
  --sj-dict-pos-v-border: rgba(5, 150, 105, 0.22);
  --sj-dict-pos-v-text: #047857;
  --sj-dict-pos-a-bg: rgba(124, 58, 237, 0.11);
  --sj-dict-pos-a-border: rgba(124, 58, 237, 0.22);
  --sj-dict-pos-a-text: #6d28d9;
  --sj-dict-pos-r-bg: rgba(217, 119, 6, 0.12);
  --sj-dict-pos-r-border: rgba(217, 119, 6, 0.24);
  --sj-dict-pos-r-text: #b45309;

  position: fixed;
  z-index: 2147483004;
  width: min(334px, calc(100vw - 24px));
  max-height: min(352px, calc(100vh - 24px));
  display: flex;
  flex-direction: column;
  background: var(--sj-dict-bg);
  -webkit-backdrop-filter: var(--sj-dict-backdrop);
  backdrop-filter: var(--sj-dict-backdrop);
  color: var(--sj-dict-text);
  border: none;
  border-radius: 20px;
  box-shadow: var(--sj-dict-shadow);
  overflow: hidden;
  pointer-events: auto;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
.sj-root[data-theme="dark"] .sj-dict-card,
:root[data-theme="dark"] .sj-dict-card {
${DARK_DICT_TOKENS}
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .sj-dict-card {
${DARK_DICT_TOKENS}
  }
}

/* 苹果液态玻璃折射高光折边（定向高光渐变描边） */
.sj-dict-card::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: var(--sj-dict-rim);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
  pointer-events: none;
  z-index: 3;
}
/* 玻璃表面柔光漫反射（随指针微移） */
.sj-dict-card::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(
    240px circle at var(--sj-mx, 22%) var(--sj-my, 6%),
    var(--sj-dict-sheen),
    transparent 68%
  );
  opacity: 0.72;
  transition: opacity 220ms ease;
  pointer-events: none;
  z-index: 0;
}
.sj-dict-card:hover::after {
  opacity: 1;
}

.sj-dict-card.is-ready[data-placement="top"] {
  animation: sj-dict-in-top 210ms cubic-bezier(0.22, 1.12, 0.36, 1) both;
}
.sj-dict-card.is-ready[data-placement="bottom"] {
  animation: sj-dict-in-bottom 210ms cubic-bezier(0.22, 1.12, 0.36, 1) both;
}
@keyframes sj-dict-in-top {
  from { opacity: 0; transform: translate3d(0, 7px, 0) scale(0.95); }
  to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}
@keyframes sj-dict-in-bottom {
  from { opacity: 0; transform: translate3d(0, -7px, 0) scale(0.95); }
  to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}

.sj-dict-hero {
  position: relative;
  z-index: 1;
  padding: 13px 14px 11px 16px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex: 0 0 auto;
}
.sj-dict-hero-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.sj-dict-lemma {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.024em;
  color: var(--sj-dict-text);
  text-shadow: var(--sj-dict-text-shadow);
  line-height: 1.2;
  word-break: break-word;
  padding-top: 1px;
}
.sj-dict-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.sj-dict-sound-btn,
.sj-dict-close-btn {
  position: relative;
  appearance: none;
  border: 1px solid var(--sj-dict-ctrl-border);
  background: var(--sj-dict-ctrl-bg);
  color: var(--sj-dict-dim);
  width: 28px;
  height: 28px;
  border-radius: 999px;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  box-shadow:
    inset 0 1px 0 var(--sj-dict-ctrl-highlight),
    0 2px 6px rgba(0, 0, 0, 0.12);
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    background 160ms ease,
    border-color 160ms ease,
    color 160ms ease,
    box-shadow 160ms ease;
}
.sj-dict-sound-btn::before,
.sj-dict-close-btn::before,
.sj-dict-phonetic-pill::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(
    circle at var(--sj-mx, 50%) var(--sj-my, 50%),
    var(--sj-dict-btn-sheen),
    transparent 68%
  );
  opacity: 0;
  transition: opacity 180ms ease;
  pointer-events: none;
}
.sj-dict-sound-btn:hover,
.sj-dict-close-btn:hover {
  background: var(--sj-dict-ctrl-hover-bg);
  border-color: var(--sj-dict-ctrl-hover-border);
  color: var(--sj-dict-text);
  transform: translateY(-0.5px);
}
.sj-dict-sound-btn:hover::before,
.sj-dict-close-btn:hover::before,
.sj-dict-phonetic-pill:hover::before {
  opacity: 1;
}
.sj-dict-sound-btn:active,
.sj-dict-close-btn:active {
  transform: scale(0.9);
}
.sj-dict-sound-btn.is-speaking {
  background: var(--sj-dict-speak-bg);
  border-color: var(--sj-dict-speak-border);
  color: var(--sj-dict-accent);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.42),
    var(--sj-dict-speak-glow);
}
.sj-dict-sound-btn.is-speaking::after {
  content: "";
  position: absolute;
  inset: -2px;
  border-radius: inherit;
  border: 1.5px solid var(--sj-dict-accent);
  opacity: 0;
  pointer-events: none;
  animation: sj-dict-speak-ring 1.1s cubic-bezier(0.16, 1, 0.3, 1) infinite;
}
@keyframes sj-dict-speak-ring {
  0% { opacity: 0.72; transform: scale(0.96); }
  100% { opacity: 0; transform: scale(1.42); }
}

.sj-dict-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.sj-dict-phonetic-pill {
  position: relative;
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px 2px 4px;
  border-radius: 999px;
  border: 1px solid var(--sj-dict-ctrl-border);
  background: var(--sj-dict-ctrl-bg);
  color: var(--sj-dict-text);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--sj-dict-ctrl-highlight);
  transition:
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
    background 160ms ease,
    border-color 160ms ease,
    box-shadow 160ms ease;
}
.sj-dict-phonetic-pill:hover {
  background: var(--sj-dict-ctrl-hover-bg);
  border-color: var(--sj-dict-ctrl-hover-border);
}
.sj-dict-phonetic-pill:active {
  transform: scale(0.95);
}
.sj-dict-phonetic-pill.is-speaking {
  background: var(--sj-dict-speak-bg);
  border-color: var(--sj-dict-speak-border);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.36),
    var(--sj-dict-speak-glow);
}
.sj-dict-phonetic-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
  height: 16px;
  border-radius: 999px;
  background: var(--sj-dict-tag-bg);
  color: var(--sj-dict-tag-text);
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
}
.sj-dict-phonetic-ipa {
  color: var(--sj-dict-dim);
  text-shadow: var(--sj-dict-text-shadow);
  letter-spacing: 0.01em;
}
.sj-dict-phonetic-pill:hover .sj-dict-phonetic-ipa,
.sj-dict-phonetic-pill.is-speaking .sj-dict-phonetic-ipa {
  color: var(--sj-dict-text);
}

.sj-dict-from {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--sj-dict-from-bg);
  border: 1px solid var(--sj-dict-from-border);
  font-size: 11px;
  color: var(--sj-dict-dim);
  line-height: 1.4;
}
.sj-dict-pause-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--sj-dict-pause-bg);
  border: 1px solid var(--sj-dict-pause-border);
  color: var(--sj-dict-pause-text);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.4;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16);
}
.sj-dict-pause-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: var(--sj-dict-pause-dot);
  box-shadow: 0 0 6px var(--sj-dict-pause-dot);
}

.sj-dict-divider {
  position: relative;
  z-index: 1;
  height: 1px;
  margin: 0 14px;
  background: var(--sj-dict-divider);
  flex: 0 0 auto;
}

.sj-dict-body {
  position: relative;
  z-index: 1;
  padding: 11px 16px 14px;
  overflow-y: auto;
  min-height: 0;
  flex: 1 1 auto;
}
.sj-dict-body::-webkit-scrollbar { width: 4px; }
.sj-dict-body::-webkit-scrollbar-track { background: transparent; }
.sj-dict-body::-webkit-scrollbar-thumb {
  background: var(--sj-dict-scroll-thumb);
  border-radius: 999px;
}

.sj-dict-senses {
  display: flex;
  flex-direction: column;
  gap: 9px;
  animation: sj-dict-content-in 170ms ease both;
}
@keyframes sj-dict-content-in {
  from { opacity: 0; transform: translateY(3px); }
  to { opacity: 1; transform: translateY(0); }
}

.sj-dict-group {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  column-gap: 9px;
  align-items: start;
}
.sj-dict-group + .sj-dict-group {
  padding-top: 9px;
  border-top: 1px solid var(--sj-dict-group-sep);
}
.sj-dict-pos {
  width: 24px;
  height: 20px;
  margin-top: 1px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  border-radius: 7px;
  background: var(--sj-dict-pos-bg);
  border: 1px solid var(--sj-dict-pos-border);
  color: var(--sj-dict-pos-text);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22);
}
.sj-dict-pos[data-pos="名"] {
  background: var(--sj-dict-pos-n-bg);
  border-color: var(--sj-dict-pos-n-border);
  color: var(--sj-dict-pos-n-text);
}
.sj-dict-pos[data-pos="动"] {
  background: var(--sj-dict-pos-v-bg);
  border-color: var(--sj-dict-pos-v-border);
  color: var(--sj-dict-pos-v-text);
}
.sj-dict-pos[data-pos="形"] {
  background: var(--sj-dict-pos-a-bg);
  border-color: var(--sj-dict-pos-a-border);
  color: var(--sj-dict-pos-a-text);
}
.sj-dict-pos[data-pos="副"] {
  background: var(--sj-dict-pos-r-bg);
  border-color: var(--sj-dict-pos-r-border);
  color: var(--sj-dict-pos-r-text);
}
.sj-dict-group-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.sj-dict-sense {
  font-size: 13.5px;
  line-height: 1.56;
  color: var(--sj-dict-sense-text);
  text-shadow: var(--sj-dict-text-shadow);
  word-break: break-word;
}

.sj-dict-skeleton {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 2px 0;
}
.sj-dict-skel-row {
  display: flex;
  align-items: center;
  gap: 9px;
}
.sj-dict-skel-pill,
.sj-dict-skel-line {
  display: inline-block;
  background: linear-gradient(
    90deg,
    var(--sj-dict-skel-base) 25%,
    var(--sj-dict-skel-shine) 50%,
    var(--sj-dict-skel-base) 75%
  );
  background-size: 200% 100%;
  animation: sj-dict-shimmer 1.3s ease-in-out infinite;
}
.sj-dict-skel-pill {
  width: 24px;
  height: 18px;
  border-radius: 6px;
  flex-shrink: 0;
}
.sj-dict-skel-line {
  height: 13px;
  border-radius: 999px;
}
@keyframes sj-dict-shimmer {
  0% { background-position: 180% 0; }
  100% { background-position: -20% 0; }
}

.sj-dict-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 11px;
  border-radius: 12px;
  background: var(--sj-dict-well-bg);
  border: 1px solid var(--sj-dict-well-border);
  color: var(--sj-dict-dim);
  font-size: 12.5px;
  line-height: 1.45;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.10);
  animation: sj-dict-content-in 170ms ease both;
}
.sj-dict-empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.8;
  flex-shrink: 0;
}
.sj-dict-empty-text {
  text-shadow: var(--sj-dict-text-shadow);
}

@media (prefers-reduced-motion: reduce) {
  .sj-dict-card.is-ready[data-placement="top"],
  .sj-dict-card.is-ready[data-placement="bottom"],
  .sj-dict-senses,
  .sj-dict-empty,
  .sj-dict-sound-btn.is-speaking::after,
  .sj-dict-skel-pill,
  .sj-dict-skel-line {
    animation: none !important;
  }
  .sj-dict-word,
  .sj-dict-card::after,
  .sj-dict-sound-btn,
  .sj-dict-close-btn,
  .sj-dict-phonetic-pill,
  .sj-dict-sound-btn::before,
  .sj-dict-close-btn::before,
  .sj-dict-phonetic-pill::before {
    transition: none !important;
  }
}
`;
