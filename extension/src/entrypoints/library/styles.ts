import { PAGE_STYLES } from '@/ui/page-styles';

export const LIBRARY_STYLES = `
${PAGE_STYLES}
.lib-page { max-width: 1240px; margin: 0 auto; padding: 20px 20px 44px; }
.lib-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 16px; }
.lib-search {
  flex: 1 1 240px;
  min-width: 180px;
  background: var(--pg-card);
  color: var(--pg-text);
  border: 1px solid var(--pg-border);
  border-radius: 10px;
  padding: 8px 12px;
  font-size: 13px;
  font-family: inherit;
  transition: border-color 140ms ease;
}
.lib-search:focus { outline: 2px solid var(--pg-accent-soft); border-color: var(--pg-accent); }
.lib-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 14px;
  margin-bottom: 14px;
  font-size: 13px;
}
.lib-banner-close {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--pg-dim);
  width: 24px;
  height: 24px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.lib-banner-close:hover { background: var(--pg-elevated); color: var(--pg-text); }

.lib-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(292px, 1fr));
  gap: 14px;
}
.lib-card {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 14px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: border-color 160ms ease, transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 160ms ease;
}
.lib-card:hover {
  border-color: var(--pg-border-strong);
  transform: translateY(-2px);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.12);
}
.lib-thumb {
  position: relative;
  aspect-ratio: 16 / 9;
  background: #0f172a;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  overflow: hidden;
}
.lib-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 240ms ease; }
.lib-card:hover .lib-thumb img { transform: scale(1.02); }
.lib-thumb-empty { color: rgba(255, 255, 255, 0.68); font-size: 13px; }
.lib-site-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(6px);
  color: #fff;
}
.lib-dur-badge {
  position: absolute;
  bottom: 8px;
  right: 8px;
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  background: rgba(0, 0, 0, 0.76);
  color: #fff;
}
.lib-card-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 7px; flex: 1; }
.lib-card-title {
  font-weight: 600;
  font-size: 14px;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  cursor: pointer;
}
.lib-card-meta { font-size: 12px; color: var(--pg-dim); font-variant-numeric: tabular-nums; }
.lib-card-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 6px; }

/* 播放器左右分栏 */
.lib-player-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(350px, 30vw, 540px);
  gap: 14px;
  align-items: stretch;
}
.lib-player-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  min-height: 0;
}
@media (min-width: 961px) {
  .lib-page.is-player {
    max-width: none;
    margin: 0;
    height: 100vh;
    padding: 12px 16px 14px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .lib-page.is-player > .pg-card { flex: none; }
  .lib-page.is-player .pg-header-bar { flex: none; margin-bottom: 12px; padding: 8px 14px; }
  .lib-page.is-player .lib-player-layout { flex: 1; min-height: 0; }
  .lib-page.is-player .lib-stage { flex: 1; min-height: 0; }
  .lib-page.is-player .lib-video {
    width: 100%;
    height: 100%;
    max-height: none;
    object-fit: contain;
  }
  .lib-page.is-player .lib-video-info {
    margin-top: 0;
    flex: none;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 14px;
    padding: 10px 14px;
  }
  .lib-page.is-player .lib-video-head { flex: 1 1 220px; min-width: 0; }
  .lib-page.is-player .lib-video-title {
    margin: 0 0 2px;
    font-size: 14px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lib-page.is-player .lib-video-info .pg-note { margin: 0; }
  .lib-page.is-player .lib-video-info .pg-actions { margin: 0 0 0 auto; }
  .lib-page.is-player .lib-video-info .pg-btn { padding: 4px 11px; font-size: 12px; }
  .lib-page.is-player .lib-sidebar { height: auto; min-height: 0; }
}
@media (max-width: 960px) {
  .lib-player-layout { grid-template-columns: 1fr; }
}
.lib-stage {
  background: #000;
  border-radius: 14px;
  overflow: hidden;
  position: relative;
  border: 1px solid var(--pg-border);
}
.lib-video {
  width: 100%;
  max-height: 70vh;
  display: block;
  background: #000;
}

/* 离线播放器字幕层（与在线字幕层保持视觉一致） */
.lib-overlay {
  position: absolute;
  left: 50%;
  bottom: 58px;
  transform: translateX(-50%);
  width: max-content;
  max-width: 88%;
  text-align: center;
  pointer-events: none;
  border-radius: 9px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: background 150ms ease, padding 150ms ease;
}
.lib-overlay[data-bg="transparent"] { background: transparent; padding: 4px 10px; }
.lib-overlay[data-bg="frosted"] {
  background: rgba(18, 20, 24, var(--lib-ov-opacity, 0.35));
  backdrop-filter: blur(10px);
  padding: 7px 16px;
  border: 1px solid rgba(255, 255, 255, 0.12);
}
.lib-overlay[data-bg="soft-pill"] {
  background: rgba(0, 0, 0, var(--lib-ov-opacity, 0.45));
  padding: 7px 16px;
}
.lib-overlay[data-bg="gradient"] {
  background: linear-gradient(
    90deg,
    transparent,
    rgba(0, 0, 0, var(--lib-ov-opacity, 0.45)) 14%,
    rgba(0, 0, 0, var(--lib-ov-opacity, 0.45)) 86%,
    transparent
  );
  padding: 7px 26px;
}
.lib-overlay-orig {
  color: #fff;
  font-weight: 600;
  line-height: 1.38;
  text-wrap: balance;
  text-shadow:
    0 0 2px rgba(0, 0, 0, 0.95),
    0 1px 4px rgba(0, 0, 0, 0.92),
    1px 0 3px rgba(0, 0, 0, 0.85),
    -1px 0 3px rgba(0, 0, 0, 0.85);
}
.lib-overlay-trans {
  color: rgba(241, 245, 249, 0.92);
  font-weight: 500;
  line-height: 1.38;
  text-wrap: balance;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.92);
  transition: filter 150ms ease;
}
.lib-overlay-trans.is-blurred { filter: blur(5px); pointer-events: auto; cursor: help; }
.lib-overlay-trans.is-blurred:hover { filter: blur(0); }
.lib-word-past { color: rgba(255, 255, 255, 0.96); }
.lib-word-upcoming { color: rgba(255, 255, 255, 0.56); }
.lib-overlay[data-hl="soft-tint"] .lib-word-active {
  color: #ffffff;
  background: rgba(59, 130, 246, 0.45);
  border-radius: 4px;
  padding: 0 2px;
}
.lib-overlay[data-hl="underline"] .lib-word-active {
  color: #93c5fd;
  border-bottom: 2px solid #60a5fa;
}

.lib-video-info {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 13px;
  padding: 14px 16px;
  margin-top: 12px;
}
.lib-video-title { margin: 0 0 6px; font-size: 16px; font-weight: 700; }

/* 离线右侧虚拟化字幕栏 */
.lib-sidebar {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  height: min(78vh, 720px);
  overflow: hidden;
  position: relative;
}
.lib-sb-head {
  position: relative;
  padding: 10px 12px;
  border-bottom: 1px solid var(--pg-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 0 0 auto;
}
.lib-sb-head-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.lib-sb-title { font-size: 13.5px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; }
.lib-pos-pill {
  font-size: 11px;
  font-weight: 600;
  color: var(--pg-dim);
  background: var(--pg-pill-track);
  padding: 1px 7px;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}
.lib-sb-tools { display: flex; align-items: center; gap: 5px; }
.lib-progress-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: transparent;
}
.lib-progress-fill {
  height: 100%;
  background: var(--pg-accent);
  transition: width 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.lib-font-wrap { position: relative; display: inline-flex; }
.lib-font-pop {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 30;
  width: 268px;
  padding: 12px;
  background: var(--pg-card);
  border: 1px solid var(--pg-border-strong);
  border-radius: 13px;
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.28), inset 0 1px 0 var(--pg-glass-highlight);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.lib-font-row { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.lib-font-name { flex: 0 0 64px; color: var(--pg-dim); }
.lib-font-value { min-width: 36px; text-align: right; font-weight: 600; color: var(--pg-accent); font-variant-numeric: tabular-nums; }
.lib-font-hint { font-size: 11px; color: var(--pg-dim); padding-top: 6px; border-top: 1px solid var(--pg-border); }
.lib-effect-select {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--pg-border-strong);
  background: var(--pg-bg);
  color: var(--pg-text);
  border-radius: 8px;
  padding: 4px 8px;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  outline: none;
}
.lib-effect-select:focus { border-color: var(--pg-accent); }

.lib-sb-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  contain: layout style paint;
  background: var(--pg-card);
}
.lib-sb-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  position: relative;
  z-index: 2;
  background: transparent;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.lib-sb-list[data-following="1"][data-motion="cascade"],
.lib-sb-list[data-following="1"][data-motion="spring"],
.lib-sb-list[data-following="1"][data-motion="stage"],
.lib-sb-list[data-following="1"][data-motion="teleprompter"] {
  -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 7%, #000 93%, transparent 100%);
  mask-image: linear-gradient(180deg, transparent 0%, #000 7%, #000 93%, transparent 100%);
}
.lib-sb-inner { will-change: transform; }

.lib-gpu-fill {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100px;
  transform-origin: top left;
  background: var(--pg-accent-soft);
  pointer-events: none;
  z-index: 0;
  opacity: 0;
  will-change: transform;
}
.lib-gpu-bar {
  position: absolute;
  left: 0;
  top: 0;
  width: 3px;
  height: 100px;
  transform-origin: top left;
  background: var(--pg-accent);
  box-shadow: 0 0 10px var(--pg-accent-glow);
  pointer-events: none;
  z-index: 2;
  opacity: 0;
  will-change: transform;
}
.lib-gpu-hairline {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 1px;
  background: rgba(96, 165, 250, 0.3);
  pointer-events: none;
  z-index: 2;
  opacity: 0;
  will-change: transform;
}
.lib-stage-lens-wrap {
  position: absolute;
  inset: 0 8px 0 8px;
  pointer-events: none;
  z-index: 1;
  opacity: 0;
  transition: opacity 180ms ease;
}
.lib-stage-lens-bg {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 100px;
  transform-origin: top center;
  background: linear-gradient(180deg, var(--pg-accent-soft), rgba(59, 130, 246, 0.04));
  will-change: transform;
}
.lib-stage-rail {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--pg-accent) 18%, var(--pg-accent) 82%, transparent);
  opacity: 0.55;
  will-change: transform;
}
.lib-stage-pin {
  position: absolute;
  left: 0;
  top: 0;
  width: 3px;
  height: 100px;
  border-radius: 99px;
  transform-origin: top center;
  background: var(--pg-accent);
  box-shadow: 0 0 12px var(--pg-accent-glow);
  will-change: transform;
}
.lib-dz-wrap {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 1;
  opacity: 0;
  transition: opacity 160ms ease;
}
.lib-dz-capsule {
  position: absolute;
  inset: 0;
  background: var(--pg-accent-soft);
  will-change: clip-path;
}
.lib-dz-bar {
  position: absolute;
  left: 7px;
  top: 0;
  width: 3px;
  height: 100px;
  border-radius: 99px;
  transform-origin: top left;
  background: var(--pg-accent);
  box-shadow: 0 0 10px var(--pg-accent-glow);
  will-change: transform;
}

.lib-cue-row {
  position: relative;
  padding: 9px 12px;
  border-bottom: 1px solid var(--pg-border);
  border-left: 3px solid transparent;
  cursor: pointer;
  z-index: 1;
  transition: background-color 150ms ease, border-color 150ms ease;
}
.lib-sb-list[data-motion] .lib-cue-row:hover { opacity: 1 !important; }
.lib-cue-row:hover { background: var(--pg-elevated); }
.lib-sb-list[data-motion="cascade"] .lib-cue-row,
.lib-sb-list[data-motion="spring"] .lib-cue-row,
.lib-sb-list[data-motion="stage"] .lib-cue-row,
.lib-sb-list[data-motion="deadzone"] .lib-cue-row {
  border-left: none;
  border-bottom-color: transparent;
  padding: 9px 14px;
}
.lib-sb-list[data-motion="cascade"] .lib-cue-row {
  transform-origin: 18% center;
  will-change: transform, opacity;
}
.lib-sb-list[data-motion="spring"] .lib-cue-row,
.lib-sb-list[data-motion="stage"] .lib-cue-row {
  transform-origin: left center;
}
.lib-sb-list[data-motion="cascade"] .lib-cue-row::before,
.lib-sb-list[data-motion="spring"] .lib-cue-row::before {
  content: "";
  position: absolute;
  inset: 3px 7px;
  border-radius: 10px;
  background: var(--pg-accent-soft);
  border: 1px solid rgba(96, 165, 250, 0.34);
  opacity: 0;
  transform: scale(0.985);
  transition:
    opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
  z-index: -1;
}
.lib-sb-list[data-motion="cascade"] .lib-cue-row.is-current::before,
.lib-sb-list[data-motion="spring"] .lib-cue-row.is-current::before {
  opacity: 1;
  transform: scale(1);
}
.lib-sb-list[data-motion="cascade"] .lib-cue-row::after {
  content: "";
  position: absolute;
  left: 8px;
  top: 11px;
  bottom: 11px;
  width: 3px;
  border-radius: 99px;
  background: var(--pg-accent);
  box-shadow: 0 0 10px var(--pg-accent-glow);
  opacity: 0;
  transform: scaleY(0.35);
  transition: opacity 200ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
}
.lib-sb-list[data-motion="cascade"] .lib-cue-row.is-current::after {
  opacity: 1;
  transform: scaleY(1);
}
.lib-sb-list[data-motion="cascade"] .lib-cue-row:hover,
.lib-sb-list[data-motion="spring"] .lib-cue-row:hover,
.lib-sb-list[data-motion="stage"] .lib-cue-row:hover,
.lib-sb-list[data-motion="deadzone"] .lib-cue-row:hover {
  background: transparent;
}
.lib-sb-list[data-following="0"][data-motion="stage"] .lib-cue-row.is-current,
.lib-sb-list[data-following="0"][data-motion="deadzone"] .lib-cue-row.is-current {
  background: var(--pg-accent-soft);
  border-radius: 10px;
}
.lib-sb-list[data-motion="expo"] .lib-cue-row.is-past,
.lib-sb-list[data-motion="teleprompter"] .lib-cue-row.is-past {
  background: rgba(37, 99, 235, 0.03);
  border-left-color: rgba(96, 165, 250, 0.4);
}
.lib-sb-list[data-motion="teleprompter"] .lib-cue-row.is-current {
  background: var(--pg-accent-soft);
  border-left-color: var(--pg-accent);
}
.lib-cue-row.is-current { background: transparent; border-left-color: transparent; }
.lib-cue-row.is-loop { box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.45); }
.lib-tp-bar {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 2px;
  height: 2px;
  border-radius: 99px;
  background: var(--pg-accent);
  box-shadow: 0 0 8px var(--pg-accent-glow);
  transform-origin: left center;
  transform: scaleX(0);
  will-change: transform;
  pointer-events: none;
}
.lib-cue-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--pg-dim);
  margin-bottom: 2px;
  font-variant-numeric: tabular-nums;
}
.lib-cue-row.is-current .lib-cue-meta { color: var(--pg-accent); font-weight: 600; }
.lib-cue-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  opacity: 0;
  transition: opacity 150ms ease;
}
.lib-cue-row:hover .lib-cue-actions,
.lib-cue-row.is-current .lib-cue-actions { opacity: 1; }
.lib-cue-act {
  appearance: none;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-glass-bg);
  color: var(--pg-dim);
  width: 22px;
  height: 22px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.lib-cue-act:hover { border-color: var(--pg-accent); color: var(--pg-accent); }
.lib-cue-act.is-active { background: var(--pg-accent); border-color: var(--pg-accent); color: #fff; }
.lib-cue-act.is-copied { border-color: var(--pg-ok); color: var(--pg-ok); }
.lib-cue-text { font-size: var(--lib-sb-font-size, 15px); font-weight: 500; line-height: 1.5; word-break: break-word; }
.lib-cue-row.is-current .lib-cue-text { text-shadow: 0 0 0.01px currentColor; }
.lib-cue-trans {
  font-size: calc(var(--lib-sb-font-size, 15px) - 1.5px);
  color: var(--pg-dim);
  margin-top: 2px;
  line-height: 1.45;
  word-break: break-word;
}
.sj-search-mark {
  background: var(--pg-accent-soft);
  color: var(--pg-accent);
  border-radius: 3px;
  padding: 0 2px;
}
.lib-follow {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  display: block;
  appearance: none;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-header-bg);
  backdrop-filter: blur(12px);
  color: var(--pg-accent);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.24);
  z-index: 6;
}
.lib-follow:hover { border-color: var(--pg-accent); }

.lib-sb-dock {
  padding: 8px 10px;
  border-top: 1px solid var(--pg-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  flex-wrap: wrap;
  flex: 0 0 auto;
}
.lib-dock-btn {
  position: relative;
  overflow: hidden;
  appearance: none;
  border: 1px solid var(--pg-glass-border);
  background: var(--pg-glass-bg);
  color: var(--pg-text);
  border-radius: 999px;
  height: 31px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  box-shadow: inset 0 1px 0 var(--pg-glass-highlight), 0 1px 4px rgba(0, 0, 0, 0.08);
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms ease, box-shadow 150ms ease, color 150ms ease;
}
.lib-dock-btn::after {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at var(--sj-mx, 50%) var(--sj-my, 50%), var(--pg-glass-sheen), transparent 65%);
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.lib-dock-btn:hover::after { opacity: 1; }
.lib-dock-btn:hover {
  border-color: var(--pg-accent);
  color: var(--pg-accent);
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 var(--pg-glass-highlight);
}
.lib-dock-btn:active { transform: scale(0.93); }
.lib-dock-btn.is-active {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.25), rgba(96, 165, 250, 0.13));
  border-color: rgba(96, 165, 250, 0.45);
  color: var(--pg-accent);
  font-weight: 600;
  box-shadow: 0 0 12px var(--pg-accent-soft), inset 0 1px 0 rgba(255, 255, 255, 0.25);
}
.lib-dock-play {
  background: linear-gradient(135deg, #2563eb, #60a5fa);
  border-color: rgba(191, 219, 254, 0.5);
  color: #fff;
  box-shadow: 0 2px 12px var(--pg-accent-glow);
}
.lib-dock-play:hover { color: #fff; }

.lib-import-panel {
  background: var(--pg-card);
  border: 1px solid var(--pg-border);
  border-radius: 14px;
  padding: 16px 18px;
  margin-bottom: 16px;
}
.lib-drop-hint {
  position: fixed;
  inset: 18px;
  z-index: 50;
  border: 2px dashed var(--pg-accent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--pg-bg) 82%, transparent);
  backdrop-filter: blur(8px);
  color: var(--pg-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 600;
  pointer-events: none;
}
`;
