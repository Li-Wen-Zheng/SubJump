import type { Site } from '@subjump/core';
import type { Store, SubjumpUiState } from './state';

export interface UiHosts {
  global: HTMLElement;
  overlay: HTMLElement;
  sidebar: HTMLElement;
}

const NATIVE_CAPTION_CSS = `
#movie_player .ytp-caption-window-container,
#movie_player .caption-window,
.bpx-player-subtitle-panel,
.bpx-player-subtitle-wrap,
.bilibili-player-video-subtitle {
  display: none !important;
}
`;

const FLOATING_TOP = 64;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * 把字幕层挂进播放器、把侧栏挂进页面右栏。
 * - YouTube：#secondary-inner
 * - B 站：.right-container-inner
 * - 右栏不可用时回退为右侧浮层；全屏时切换为抽屉。
 */
export class SubjumpUiLayout {
  private timer: number | null = null;
  private raf = 0;
  private unsubscribe: (() => void) | null = null;
  private pageStyle: HTMLStyleElement | null = null;
  private started = false;
  private hiddenCaptions = new Map<HTMLElement, { value: string; priority: string }>();
  private bilibiliTarget: HTMLElement | null = null;
  private bilibiliEmbedAt = 0;
  private sidebarWasAttached = false;

  constructor(
    private readonly site: Site,
    private readonly store: Store<SubjumpUiState>,
    private readonly hosts: UiHosts,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    this.ensurePageStyle();
    this.unsubscribe = this.store.subscribe(() => this.scheduleUpdate());
    window.addEventListener('resize', this.scheduleUpdate, { passive: true });
    window.addEventListener('scroll', this.scheduleUpdate, { passive: true });
    document.addEventListener('fullscreenchange', this.scheduleUpdate);
    this.timer = window.setInterval(this.update, 900);
    this.scheduleUpdate();
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
    if (this.raf) window.cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.unsubscribe?.();
    this.unsubscribe = null;
    window.removeEventListener('resize', this.scheduleUpdate);
    window.removeEventListener('scroll', this.scheduleUpdate);
    document.removeEventListener('fullscreenchange', this.scheduleUpdate);
    for (const [element, original] of this.hiddenCaptions) {
      if (original.value) element.style.setProperty('display', original.value, original.priority);
      else element.style.removeProperty('display');
    }
    this.hiddenCaptions.clear();
    this.pageStyle?.remove();
    this.pageStyle = null;
  }

  private scheduleUpdate = (): void => {
    if (this.raf) return;
    this.raf = window.requestAnimationFrame(() => {
      this.raf = 0;
      this.update();
    });
  };

  private update = (): void => {
    if (!this.started) return;
    const state = this.store.getState();
    this.syncNativeCaptions(state);
    this.syncOverlay();
    const nativeFullscreen = document.fullscreenElement;
    const webFullscreen = document.querySelector('[data-screen="full"]') !== null;
    if (nativeFullscreen || webFullscreen) {
      const host = nativeFullscreen ?? document.documentElement;
      this.syncGlobalHost(host);
      this.syncSidebarFullscreen(state, host);
    } else {
      this.syncGlobalHost(document.documentElement);
      this.syncSidebarDocked(state);
    }
  };

  private ensurePageStyle(): void {
    if (this.pageStyle) return;
    const style = document.createElement('style');
    style.id = 'subjump-native-caption-style';
    style.textContent = NATIVE_CAPTION_CSS;
    style.disabled = true;
    (document.head ?? document.documentElement).appendChild(style);
    this.pageStyle = style;
  }

  private syncNativeCaptions(state: SubjumpUiState): void {
    const shouldHide = state.phase === 'ready' && state.overlayVisible && state.cueCount > 0;
    if (this.pageStyle) this.pageStyle.disabled = !shouldHide;

    // 页面 CSP 可能拦截 <style>，同时直接用内联样式兜底。
    const selectors =
      this.site === 'youtube'
        ? [
            '#movie_player .ytp-caption-window-container',
            '#movie_player .caption-window',
          ]
        : [
            '.bpx-player-subtitle-wrap',
            '.bpx-player-subtitle-panel',
            '.bili-subtitle-x-subtitle-panel',
          ];

    const found = new Set<HTMLElement>();
    for (const selector of selectors) {
      for (const element of document.querySelectorAll<HTMLElement>(selector)) {
        found.add(element);
      }
    }

    if (shouldHide) {
      for (const element of found) {
        if (this.hiddenCaptions.has(element)) continue;
        this.hiddenCaptions.set(element, {
          value: element.style.getPropertyValue('display'),
          priority: element.style.getPropertyPriority('display'),
        });
        element.style.setProperty('display', 'none', 'important');
      }
      return;
    }

    for (const [element, original] of this.hiddenCaptions) {
      if (original.value) element.style.setProperty('display', original.value, original.priority);
      else element.style.removeProperty('display');
    }
    this.hiddenCaptions.clear();
  }

  private playerContainer(): HTMLElement | null {
    if (this.site === 'youtube') {
      return document.querySelector<HTMLElement>('#movie_player');
    }
    return (
      document.querySelector<HTMLElement>('.bpx-player-container') ??
      document.querySelector<HTMLElement>('#bilibili-player')
    );
  }

  private syncOverlay(): void {
    const player = this.playerContainer();
    if (!player) return;
    const host = this.hosts.overlay;
    if (host.parentElement !== player) player.appendChild(host);
    host.dataset.mode = 'embedded';
    host.style.position = 'absolute';
    host.style.inset = '0';
    host.style.width = '100%';
    host.style.height = '100%';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '30';
    host.style.display = 'block';
  }

  private sidebarTarget(): HTMLElement | null {
    const selectors =
      this.site === 'youtube'
        ? ['#secondary-inner', '#secondary']
        : ['.right-container-inner', '.right-container'];
    for (const selector of selectors) {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width >= 280 && rect.height > 0) return element;
    }
    return null;
  }

  private applySidebarFloating(state: SubjumpUiState): void {
    const host = this.hosts.sidebar;
    if (host.parentElement !== document.documentElement) {
      document.documentElement.appendChild(host);
    }
    host.dataset.mode = 'floating';
    host.style.position = 'fixed';
    host.style.top = `${FLOATING_TOP}px`;
    host.style.right = '0';
    host.style.bottom = '0';
    host.style.left = 'auto';
    host.style.marginTop = '0';
    host.style.marginBottom = '0';
    host.style.height = 'auto';
    if (host.dataset.resizing !== '1') {
      host.style.width = `${state.sidebarWidth}px`;
    }
    host.style.pointerEvents = 'auto';
    host.style.zIndex = '2147483000';
    host.style.display = state.sidebarVisible ? 'block' : 'none';
  }

  private syncSidebarDocked(state: SubjumpUiState): void {
    const host = this.hosts.sidebar;
    const target = this.sidebarTarget();
    const player = this.playerContainer();

    if (!target) {
      this.bilibiliTarget = null;
      this.sidebarWasAttached = false;
      this.applySidebarFloating(state);
      return;
    }

    if (this.site === 'bilibili') {
      // B 站右栏由 Vue 管理，过早插入外部节点会破坏其首屏渲染。
      if (this.bilibiliTarget !== target) {
        this.bilibiliTarget = target;
        this.bilibiliEmbedAt = Date.now() + 1800;
        this.sidebarWasAttached = false;
      }
      const attached = host.parentElement === target;
      if (this.sidebarWasAttached && !attached) {
        // 页面重渲染把节点移除了：等待一帧周期再插回去
        this.bilibiliEmbedAt = Date.now() + 1500;
      }
      this.sidebarWasAttached = attached;
      if (!attached && Date.now() < this.bilibiliEmbedAt) {
        // 首屏/重渲染期间先隐藏，等右栏稳定后再嵌入，避免闪烁与破坏 Vue 渲染
        host.style.display = 'none';
        return;
      }
    }

    if (host.parentElement !== target) {
      target.insertBefore(host, target.firstChild);
    }
    this.sidebarWasAttached = true;

    const playerRect = player?.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const fallbackHeight = Math.max(360, window.innerHeight - 160);
    const height = clamp(
      playerRect && playerRect.height > 120 ? Math.round(playerRect.height) : fallbackHeight,
      320,
      760,
    );
    const offset = playerRect
      ? clamp(Math.round(playerRect.top - targetRect.top), 0, 220)
      : 0;

    host.dataset.mode = 'embedded';
    host.style.position = 'relative';
    host.style.top = 'auto';
    host.style.right = 'auto';
    host.style.bottom = 'auto';
    host.style.left = 'auto';
    host.style.width = '100%';
    host.style.height = `${height}px`;
    host.style.marginTop = `${offset}px`;
    host.style.marginBottom = '16px';
    host.style.pointerEvents = 'auto';
    host.style.zIndex = '1';
    host.style.display = state.sidebarVisible ? 'block' : 'none';
  }

  private syncSidebarFullscreen(state: SubjumpUiState, fullscreen: Element): void {
    const host = this.hosts.sidebar;
    this.sidebarWasAttached = false;
    if (host.parentElement !== fullscreen) fullscreen.appendChild(host);
    host.dataset.mode = 'fullscreen';
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.width = 'auto';
    host.style.height = 'auto';
    host.style.marginTop = '0';
    host.style.marginBottom = '0';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '2147483000';
    host.style.display = state.sidebarVisible ? 'block' : 'none';
  }

  private syncGlobalHost(target: Element): void {
    const host = this.hosts.global;
    if (host.parentElement !== target) target.appendChild(host);
  }
}
