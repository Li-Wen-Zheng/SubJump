import type { Store, SubjumpUiState } from './state';

export interface UiHosts {
  global: HTMLElement;
  overlay: HTMLElement;
  sidebar: HTMLElement;
}

const NATIVE_CAPTION_CSS = `
#movie_player .ytp-caption-window-container,
#movie_player .caption-window {
  display: none !important;
}
`;

const FLOATING_TOP = 64;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

interface LayoutSnapshot {
  phase: SubjumpUiState['phase'];
  overlayVisible: boolean;
  hasCues: boolean;
  sidebarVisible: boolean;
  sidebarWidth: number;
  fullscreen: boolean;
}

function layoutSnapshotOf(state: SubjumpUiState): LayoutSnapshot {
  return {
    phase: state.phase,
    overlayVisible: state.overlayVisible,
    hasCues: state.cueCount > 0,
    sidebarVisible: state.sidebarVisible,
    sidebarWidth: state.sidebarWidth,
    fullscreen: state.fullscreen,
  };
}

function sameLayoutSnapshot(a: LayoutSnapshot | null, b: LayoutSnapshot): boolean {
  return (
    a !== null &&
    a.phase === b.phase &&
    a.overlayVisible === b.overlayVisible &&
    a.hasCues === b.hasCues &&
    a.sidebarVisible === b.sidebarVisible &&
    a.sidebarWidth === b.sidebarWidth &&
    a.fullscreen === b.fullscreen
  );
}

interface SavedStyleEntry {
  element: HTMLElement;
  props: Array<{ name: string; value: string; priority: string }>;
}

/**
 * 把字幕层挂进播放器、把侧栏挂进页面右栏（YouTube `#secondary-inner`）。
 * 影院模式下并排挂载到 `#full-bleed-container` 右侧；右栏不可用时回退为右侧浮层；全屏时切换为抽屉。
 */
export class SubjumpUiLayout {
  private timer: number | null = null;
  private raf = 0;
  private unsubscribe: (() => void) | null = null;
  private pageStyle: HTMLStyleElement | null = null;
  private playerResizeObserver: ResizeObserver | null = null;
  private observedPlayer: HTMLElement | null = null;
  private lastSnapshot: LayoutSnapshot | null = null;
  private lastDockedKey = '';
  private started = false;
  private hiddenCaptions = new Map<HTMLElement, { value: string; priority: string }>();
  private theaterSavedStyles: SavedStyleEntry[] = [];
  private theaterLastWidth = 0;

  constructor(
    private readonly store: Store<SubjumpUiState>,
    private readonly hosts: UiHosts,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    this.ensurePageStyle();
    this.lastSnapshot = layoutSnapshotOf(this.store.getState());
    // 仅在布局相关字段变化时调度更新，避免每秒多次逐词高亮触发整页强制回流
    this.unsubscribe = this.store.subscribe((state) => {
      const next = layoutSnapshotOf(state);
      if (sameLayoutSnapshot(this.lastSnapshot, next)) return;
      this.lastSnapshot = next;
      this.scheduleUpdate();
    });
    window.addEventListener('resize', this.scheduleUpdate, { passive: true });
    window.addEventListener('scroll', this.scheduleUpdate, { passive: true });
    document.addEventListener('fullscreenchange', this.scheduleUpdate);
    document.addEventListener('webkitfullscreenchange', this.scheduleUpdate);
    if (typeof ResizeObserver === 'function') {
      this.playerResizeObserver = new ResizeObserver(this.scheduleUpdate);
    }
    this.timer = window.setInterval(this.update, 1200);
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
    this.playerResizeObserver?.disconnect();
    this.playerResizeObserver = null;
    this.observedPlayer = null;
    this.lastSnapshot = null;
    this.lastDockedKey = '';
    window.removeEventListener('resize', this.scheduleUpdate);
    window.removeEventListener('scroll', this.scheduleUpdate);
    document.removeEventListener('fullscreenchange', this.scheduleUpdate);
    document.removeEventListener('webkitfullscreenchange', this.scheduleUpdate);
    this.restoreTheaterLayout(false);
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
    const player = this.playerContainer();
    if (this.playerResizeObserver && player !== this.observedPlayer) {
      this.playerResizeObserver.disconnect();
      this.observedPlayer = player;
      if (player) this.playerResizeObserver.observe(player);
    }

    this.syncNativeCaptions(state);
    this.syncOverlay(state, player);
    const shouldShowSidebar = state.sidebarVisible && state.phase !== 'idle';
    const webkitFs = (document as unknown as { webkitFullscreenElement?: Element | null })
      .webkitFullscreenElement;
    const nativeFullscreen = document.fullscreenElement ?? webkitFs ?? null;
    if (nativeFullscreen) {
      this.restoreTheaterLayout(true);
      this.syncGlobalHost(nativeFullscreen);
      if (shouldShowSidebar) {
        this.syncSidebarFullscreen(state, nativeFullscreen);
      } else {
        this.hideSidebar();
      }
    } else {
      this.syncGlobalHost(document.documentElement);
      if (shouldShowSidebar) {
        this.syncSidebarDocked(state, player);
      } else {
        this.restoreTheaterLayout(true);
        this.hideSidebar();
      }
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

    if (!shouldHide) {
      if (this.hiddenCaptions.size === 0) return;
      for (const [element, original] of this.hiddenCaptions) {
        if (original.value) element.style.setProperty('display', original.value, original.priority);
        else element.style.removeProperty('display');
      }
      this.hiddenCaptions.clear();
      return;
    }

    // 页面 CSP 可能拦截 <style>，同时直接用内联样式兜底。
    const selectors = [
      '#movie_player .ytp-caption-window-container',
      '#movie_player .caption-window',
    ];
    for (const selector of selectors) {
      for (const element of document.querySelectorAll<HTMLElement>(selector)) {
        if (this.hiddenCaptions.has(element)) continue;
        this.hiddenCaptions.set(element, {
          value: element.style.getPropertyValue('display'),
          priority: element.style.getPropertyPriority('display'),
        });
        element.style.setProperty('display', 'none', 'important');
      }
    }
  }

  private playerContainer(): HTMLElement | null {
    return document.getElementById('movie_player');
  }

  private syncOverlay(state: SubjumpUiState, player: HTMLElement | null): void {
    const host = this.hosts.overlay;
    if (!player || state.phase !== 'ready') {
      host.style.display = 'none';
      host.style.pointerEvents = 'none';
      return;
    }
    const needsMount = host.parentElement !== player;
    if (needsMount) player.appendChild(host);
    if (!needsMount && host.dataset.mode === 'embedded' && host.style.display === 'block') return;
    host.dataset.mode = 'embedded';
    host.style.position = 'absolute';
    host.style.inset = '0';
    host.style.width = '100%';
    host.style.height = '100%';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '30';
    host.style.display = 'block';
  }

  private hideSidebar(): void {
    const host = this.hosts.sidebar;
    if (this.lastDockedKey === 'hidden' && host.style.display === 'none') return;
    this.lastDockedKey = 'hidden';
    host.dataset.mode = 'hidden';
    host.style.flex = '';
    host.style.display = 'none';
    host.style.pointerEvents = 'none';
  }

  private isTheaterMode(): boolean {
    return Boolean(
      document.querySelector(
        'ytd-watch-flexy[theater]:not([fullscreen]), ytd-watch-grid[theater]:not([fullscreen])',
      ),
    );
  }

  private theaterContainers(): { outer: HTMLElement; playerWrap: HTMLElement } | null {
    if (!this.isTheaterMode()) return null;
    const outer = document.getElementById('full-bleed-container');
    if (!outer) return null;
    const outerRect = outer.getBoundingClientRect();
    if (outerRect.width < 480 || outerRect.height < 160) return null;
    const playerWrap =
      document.getElementById('player-full-bleed-container') ??
      outer.querySelector<HTMLElement>('#player-container, #movie_player');
    if (!playerWrap || playerWrap.parentElement !== outer) return null;
    return { outer, playerWrap };
  }

  private saveAndApplyStyle(
    element: HTMLElement,
    styles: Record<string, string>,
  ): void {
    let entry = this.theaterSavedStyles.find((item) => item.element === element);
    if (!entry) {
      entry = { element, props: [] };
      this.theaterSavedStyles.push(entry);
    }
    for (const [name, value] of Object.entries(styles)) {
      if (!entry.props.some((p) => p.name === name)) {
        entry.props.push({
          name,
          value: element.style.getPropertyValue(name),
          priority: element.style.getPropertyPriority(name),
        });
      }
      element.style.setProperty(name, value, 'important');
    }
  }

  private restoreTheaterLayout(dispatchResize: boolean): void {
    if (this.theaterSavedStyles.length === 0) return;
    for (const entry of this.theaterSavedStyles) {
      for (const prop of entry.props) {
        if (prop.value) entry.element.style.setProperty(prop.name, prop.value, prop.priority);
        else entry.element.style.removeProperty(prop.name);
      }
    }
    this.theaterSavedStyles = [];
    this.theaterLastWidth = 0;
    if (dispatchResize) this.notifyPlayerResize();
  }

  private notifyPlayerResize(): void {
    window.requestAnimationFrame(() => {
      if (!this.started) return;
      window.dispatchEvent(new Event('resize'));
    });
  }

  private syncSidebarTheater(
    state: SubjumpUiState,
    outer: HTMLElement,
    playerWrap: HTMLElement,
  ): void {
    const host = this.hosts.sidebar;
    const wasActive = this.theaterSavedStyles.length > 0;

    this.saveAndApplyStyle(outer, {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'stretch',
    });
    this.saveAndApplyStyle(playerWrap, {
      flex: '1 1 0%',
      'min-width': '0',
      width: 'auto',
    });

    if (host.parentElement !== outer) {
      outer.appendChild(host);
    }

    const width = state.sidebarWidth;
    const resizing = host.dataset.resizing === '1';
    const key = `theater:${resizing ? 'r' : width}`;
    if (this.lastDockedKey === key && host.dataset.mode === 'theater') return;
    this.lastDockedKey = key;

    host.dataset.mode = 'theater';
    host.style.position = 'relative';
    host.style.top = 'auto';
    host.style.right = 'auto';
    host.style.bottom = 'auto';
    host.style.left = 'auto';
    host.style.marginTop = '0';
    host.style.marginBottom = '0';
    host.style.flex = '0 0 auto';
    host.style.height = '100%';
    if (!resizing) {
      host.style.width = `${width}px`;
    }
    host.style.pointerEvents = 'auto';
    host.style.zIndex = '20';
    host.style.display = 'block';

    if (!wasActive || (!resizing && this.theaterLastWidth !== width)) {
      this.theaterLastWidth = width;
      this.notifyPlayerResize();
    }
  }

  private sidebarTarget(): HTMLElement | null {
    const selectors = ['#secondary-inner', '#secondary'];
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
    const visible = state.sidebarVisible && state.phase !== 'idle';
    const display = visible ? 'block' : 'none';
    const key = `floating:${host.dataset.resizing === '1' ? 'r' : state.sidebarWidth}:${display}`;
    if (this.lastDockedKey === key && host.dataset.mode === 'floating') return;
    this.lastDockedKey = key;

    host.dataset.mode = 'floating';
    host.style.position = 'fixed';
    host.style.top = `${FLOATING_TOP}px`;
    host.style.right = '0';
    host.style.bottom = '0';
    host.style.left = 'auto';
    host.style.marginTop = '0';
    host.style.marginBottom = '0';
    host.style.flex = '';
    host.style.height = 'auto';
    if (host.dataset.resizing !== '1') {
      host.style.width = `${state.sidebarWidth}px`;
    }
    host.style.pointerEvents = visible ? 'auto' : 'none';
    host.style.zIndex = '2147483000';
    host.style.display = display;
  }

  private syncSidebarDocked(state: SubjumpUiState, player: HTMLElement | null): void {
    const theater = this.theaterContainers();
    if (theater) {
      this.syncSidebarTheater(state, theater.outer, theater.playerWrap);
      return;
    }

    this.restoreTheaterLayout(true);

    if (this.isTheaterMode()) {
      this.applySidebarFloating(state);
      return;
    }

    const host = this.hosts.sidebar;
    const target = this.sidebarTarget();

    if (!target) {
      this.applySidebarFloating(state);
      return;
    }

    if (host.parentElement !== target) {
      target.insertBefore(host, target.firstChild);
    }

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

    const visible = state.sidebarVisible && state.phase !== 'idle';
    const display = visible ? 'block' : 'none';
    const key = `embedded:${height}:${offset}:${display}`;
    if (this.lastDockedKey === key && host.dataset.mode === 'embedded') return;
    this.lastDockedKey = key;

    host.dataset.mode = 'embedded';
    host.style.position = 'relative';
    host.style.top = 'auto';
    host.style.right = 'auto';
    host.style.bottom = 'auto';
    host.style.left = 'auto';
    host.style.flex = '';
    host.style.width = '100%';
    host.style.height = `${height}px`;
    host.style.marginTop = `${offset}px`;
    host.style.marginBottom = '16px';
    host.style.pointerEvents = visible ? 'auto' : 'none';
    host.style.zIndex = '1';
    host.style.display = display;
  }

  private syncSidebarFullscreen(state: SubjumpUiState, fullscreen: Element): void {
    const host = this.hosts.sidebar;
    if (host.parentElement !== fullscreen) fullscreen.appendChild(host);
    const display = state.sidebarVisible && state.phase !== 'idle' ? 'block' : 'none';
    const key = `fullscreen:${display}`;
    if (this.lastDockedKey === key && host.dataset.mode === 'fullscreen') return;
    this.lastDockedKey = key;

    host.dataset.mode = 'fullscreen';
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.flex = '';
    host.style.width = 'auto';
    host.style.height = 'auto';
    host.style.marginTop = '0';
    host.style.marginBottom = '0';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '2147483000';
    host.style.display = display;
  }

  private syncGlobalHost(target: Element): void {
    const host = this.hosts.global;
    if (host.parentElement !== target) target.appendChild(host);
  }
}
