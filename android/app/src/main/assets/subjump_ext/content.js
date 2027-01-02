(() => {
  if (window.__SUBJUMP_EXT_CONTENT_INSTALLED__) return;
  window.__SUBJUMP_EXT_CONTENT_INSTALLED__ = true;

  // Synchronously paint dark surface, hide desktop web masthead/mini-guide (replaced by native App Shell),
  // and suppress Shorts/ads/hover-previews at document_start BEFORE any HTML paints.
  try {
    const bootStyle = document.createElement('style');
    bootStyle.id = 'subjump-boot-critical-style';
    bootStyle.textContent =
      'html,body,ytd-app{background:var(--sj-web-canvas,#121211)!important;}' +
      'html:not(.subjump-show-web-header):not(.subjump-raw-watch) #masthead-container,' +
      'html:not(.subjump-show-web-header):not(.subjump-raw-watch) ytd-masthead,' +
      'html:not(.subjump-show-web-header):not(.subjump-raw-watch) ytd-mini-guide-renderer,' +
      'html:not(.subjump-show-web-header):not(.subjump-raw-watch) tp-yt-app-drawer,' +
      'ytd-video-preview,#video-preview,' +
      'ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytm-shorts-lockup-view-model,ytm-shorts-lockup-view-model-v2,' +
      'ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,ytd-banner-promo-renderer,ytd-mealbar-promo-renderer,ytd-miniplayer{display:none!important;}' +
      'html:not(.subjump-show-web-header):not(.subjump-raw-watch) ytd-page-manager{margin-top:0!important;margin-left:0!important;}';
    (document.documentElement || document.head || document).appendChild(bootStyle);
  } catch {
    // ignore
  }

  // Inject MAIN-world bridge immediately at document_start so fetch/XHR hooks catch timedtext URLs
  try {
    const script = document.createElement('script');
    script.src = browser.runtime.getURL('subjump-bridge.js');
    script.async = false;
    (document.documentElement || document.head || document).appendChild(script);
    script.addEventListener('load', () => script.remove(), { once: true });
  } catch {
    // ignore
  }

  let port = null;
  const pendingOutbound = [];

  function connectPort() {
    try {
      port = browser.runtime.connectNative('subjump');
      port.onMessage.addListener((cmd) => {
        try {
          window.postMessage({ __subjumpFromNative: true, cmd }, '*');
        } catch {
          // ignore
        }
      });
      port.onDisconnect.addListener(() => {
        port = null;
        window.setTimeout(connectPort, 600);
      });
      while (pendingOutbound.length > 0 && port) {
        const msg = pendingOutbound.shift();
        try {
          port.postMessage(msg);
        } catch {
          break;
        }
      }
    } catch {
      port = null;
      window.setTimeout(connectPort, 800);
    }
  }

  connectPort();

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.__subjumpToNative !== true || !data.payload) return;
    if (port) {
      try {
        port.postMessage(data.payload);
      } catch {
        pendingOutbound.push(data.payload);
        if (pendingOutbound.length > 30) pendingOutbound.shift();
        connectPort();
      }
    } else {
      pendingOutbound.push(data.payload);
      if (pendingOutbound.length > 30) pendingOutbound.shift();
    }
  });
})();
