import { builtinAvailability, builtinTranslate } from '@/main/builtin-translator';
import { startPageRpc, waitFor } from '@/main/rpc';
import type { PageBilibiliInfo, PageTranslateParams } from '@/shared/protocol';

interface BilibiliPageRaw {
  cid?: number | string;
  page?: number;
  part?: string;
}

interface BilibiliInitialState {
  aid?: number | string;
  bvid?: string;
  cid?: number | string;
  title?: string;
  videoData?: {
    aid?: number | string;
    bvid?: string;
    cid?: number | string;
    title?: string;
    pages?: BilibiliPageRaw[];
    isLive?: boolean;
  };
  epInfo?: {
    aid?: number | string;
    bvid?: string;
    cid?: number | string;
    title?: string;
    longTitle?: string;
  };
  pages?: BilibiliPageRaw[];
  liveStatus?: number;
  roomInfo?: unknown;
}

interface HookedSubtitleState {
  playerJson: unknown | null;
  subtitleUrls: string[];
}

const hookedState: HookedSubtitleState = {
  playerJson: null,
  subtitleUrls: [],
};

function rememberSubtitleUrl(raw: string): void {
  if (!/subtitle/i.test(raw)) return;
  if (!/\.json(\?|$)/i.test(raw)) return;
  let absolute: string;
  try {
    absolute = new URL(raw, location.href).toString();
  } catch {
    return;
  }
  if (hookedState.subtitleUrls.includes(absolute)) return;
  hookedState.subtitleUrls.push(absolute);
  if (hookedState.subtitleUrls.length > 10) hookedState.subtitleUrls.shift();
}

function isPlayerApi(url: string): boolean {
  return (
    url.includes('/x/player/wbi/v2') ||
    url.includes('/x/v2/dm/view') ||
    url.includes('/x/v2/subtitle/web/view')
  );
}

function installSubtitleHooks(): void {
  const originalFetch = window.fetch;
  try {
    window.fetch = function patchedFetch(input: RequestInfo | URL, init?: RequestInit) {
      const raw =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      try {
        if (raw) {
          rememberSubtitleUrl(raw);
          if (isPlayerApi(raw)) {
            const result = originalFetch.call(this, input, init);
            void result
              .then((response) => {
                if (!response.ok) return;
                const clone = response.clone();
                if (raw.includes('/x/v2/subtitle/web/view')) {
                  // 播放器已改用 Protobuf，这里只记录 URL，交给接口降级链
                  return;
                }
                void clone
                  .json()
                  .then((json) => {
                    hookedState.playerJson = json;
                  })
                  .catch(() => {});
              })
              .catch(() => {});
            return result;
          }
        }
      } catch {
        // ignore
      }
      return originalFetch.call(this, input, init);
    };
  } catch {
    // ignore
  }

  try {
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function patchedOpen(
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      try {
        const raw = typeof url === 'string' ? url : url.toString();
        rememberSubtitleUrl(raw);
        if (isPlayerApi(raw)) {
          this.addEventListener('load', () => {
            try {
              if (this.responseType === 'json' && this.response) {
                hookedState.playerJson = this.response;
              } else if (
                (this.responseType === '' || this.responseType === 'text') &&
                typeof this.responseText === 'string'
              ) {
                hookedState.playerJson = JSON.parse(this.responseText) as unknown;
              }
            } catch {
              // ignore
            }
          });
        }
      } catch {
        // ignore
      }
      return (originalOpen as unknown as (...args: unknown[]) => void).apply(this, [
        method,
        url,
        ...rest,
      ]) as void;
    } as typeof XMLHttpRequest.prototype.open;
  } catch {
    // ignore
  }

  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) rememberSubtitleUrl(entry.name);
    });
    observer.observe({ type: 'resource', buffered: true });
  } catch {
    // ignore
  }
}

function readState(): BilibiliInitialState | null {
  const direct = (window as unknown as { __INITIAL_STATE__?: BilibiliInitialState }).__INITIAL_STATE__;
  if (direct) return direct;
  const playInfo = (
    window as unknown as {
      __playinfo__?: { data?: { videoData?: { cid?: number | string } } };
    }
  ).__playinfo__;
  if (playInfo?.data?.videoData?.cid) {
    return { videoData: { ...playInfo.data.videoData } };
  }
  return null;
}

async function bilibiliInfo(): Promise<PageBilibiliInfo> {
  const state = await waitFor(readState, 12_000);
  if (!state) {
    const path = location.pathname;
    if (path.startsWith('/live/')) {
      return {
        aid: '',
        bvid: '',
        cid: '',
        title: document.title,
        isLive: true,
        isBangumi: false,
        pages: [],
      };
    }
    throw new Error('无法读取 B 站视频信息（页面结构可能已更新）');
  }

  const videoData = state.videoData ?? {};
  const epInfo = state.epInfo;
  const isBangumi = Boolean(epInfo) || location.pathname.startsWith('/bangumi/');
  const isLive = Boolean(state.liveStatus ?? state.roomInfo ?? videoData.isLive);

  const aid = epInfo?.aid ?? videoData.aid ?? state.aid ?? '';
  const bvid = epInfo?.bvid ?? videoData.bvid ?? state.bvid ?? '';
  const rawPages = videoData.pages ?? state.pages ?? [];

  const pages = rawPages
    .filter((page): page is BilibiliPageRaw & { cid: number | string } => page?.cid !== undefined)
    .map((page, index) => ({
      cid: String(page.cid),
      page: typeof page.page === 'number' ? page.page : index + 1,
      part: typeof page.part === 'string' ? page.part : '',
    }));

  let currentCid = epInfo?.cid ?? videoData.cid ?? state.cid;
  const pageParam = Number(new URL(location.href).searchParams.get('p') ?? '1');
  if (!epInfo && pages.length > 0) {
    const matched = pages.find((page) => page.page === pageParam);
    if (matched) currentCid = matched.cid;
  }

  const title =
    epInfo?.title ??
    epInfo?.longTitle ??
    videoData.title ??
    state.title ??
    document.title.replace(/_哔哩哔哩_bilibili$/, '');

  return {
    aid: String(aid),
    bvid: String(bvid),
    cid: String(currentCid ?? ''),
    title,
    isLive,
    isBangumi,
    pages,
  };
}

export default defineContentScript({
  matches: ['*://www.bilibili.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installSubtitleHooks();
    startPageRpc({
      'bilibili.info': () => bilibiliInfo(),
      'bilibili.hookedSubtitle': () => ({
        playerJson: hookedState.playerJson,
        subtitleUrls: [...hookedState.subtitleUrls],
      }),
      'bilibili.playInfo': () =>
        (window as unknown as { __playinfo__?: unknown }).__playinfo__ ?? null,
      'builtin.availability': (params) =>
        builtinAvailability((params ?? {}) as { source?: string; target?: string }),
      'builtin.translate': (params) => builtinTranslate((params ?? {}) as PageTranslateParams),
    });
  },
});
