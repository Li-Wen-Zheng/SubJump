import { createRoot, type Root } from 'react-dom/client';
import { SubjumpApp } from './App';
import { SubjumpUiLayout } from './layout';
import { UI_STYLES } from './styles';
import type { SubjumpActions } from './actions';
import type { Store, SubjumpUiState } from './state';

export interface UiHandle {
  host: HTMLDivElement;
  unmount(): void;
}

interface ShadowHost {
  host: HTMLDivElement;
  container: HTMLDivElement;
}

let sharedUiSheet: CSSStyleSheet | null | undefined;

function getSharedUiSheet(): CSSStyleSheet | null {
  if (sharedUiSheet !== undefined) return sharedUiSheet;
  try {
    if (typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(UI_STYLES);
      sharedUiSheet = sheet;
      return sheet;
    }
  } catch {
    // 浏览器不支持 Constructable Stylesheets 时回退 <style>
  }
  sharedUiSheet = null;
  return null;
}

function createShadowHost(id: string, cssText: string): ShadowHost {
  const host = document.createElement('div');
  host.id = id;
  host.style.cssText = cssText;
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = getSharedUiSheet();
  if (sheet && 'adoptedStyleSheets' in shadow) {
    shadow.adoptedStyleSheets = [sheet];
  } else {
    const style = document.createElement('style');
    style.textContent = UI_STYLES;
    shadow.appendChild(style);
  }
  const container = document.createElement('div');
  shadow.appendChild(container);
  return { host, container };
}

/**
 * 三个 Shadow host：
 * - global：Toast / 错误面板 / 全屏按钮（跟随全屏元素）
 * - overlay：挂进播放器，只显示当前一句
 * - sidebar：挂进页面右栏（YouTube #secondary-inner）
 */
export function mountSubjumpUi(
  store: Store<SubjumpUiState>,
  actions: SubjumpActions,
): UiHandle {
  const globalHost = createShadowHost(
    'subjump-ui-global',
    'all: initial; position: fixed; inset: 0; width: 0; height: 0; pointer-events: none; z-index: 2147483000;',
  );
  const overlayHost = createShadowHost('subjump-ui-overlay', 'all: initial; display: none;');
  const sidebarHost = createShadowHost('subjump-ui-sidebar', 'all: initial; display: none;');

  (document.body ?? document.documentElement).appendChild(globalHost.host);

  let root: Root | null = createRoot(globalHost.container);
  root.render(
    <SubjumpApp
      store={store}
      actions={actions}
      overlayTarget={overlayHost.container}
      sidebarTarget={sidebarHost.container}
    />,
  );

  const layout = new SubjumpUiLayout(store, {
    global: globalHost.host,
    overlay: overlayHost.host,
    sidebar: sidebarHost.host,
  });
  layout.start();

  return {
    host: globalHost.host,
    unmount() {
      layout.stop();
      const current = root;
      root = null;
      current?.unmount();
      globalHost.host.remove();
      overlayHost.host.remove();
      sidebarHost.host.remove();
    },
  };
}
