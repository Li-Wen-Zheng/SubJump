import {
  SubJumpError,
  dedupeRollingCues,
  normalizeYouTubeTimedTextUrl,
  parseYouTubeJson3,
  parseYouTubeXml,
  pickTrack,
} from '@subjump/core';
import type { CaptionProvider, Cue, Track, VideoContext } from '@subjump/core';
import type { PageHookedUrl, PagePlayerInfo } from '@/shared/protocol';
import { PageRpcClient } from '@/shared/protocol';

export class YouTubeProvider implements CaptionProvider {
  readonly site = 'youtube' as const;
  title = '';

  constructor(private readonly rpc: PageRpcClient) {}

  match(url: URL): boolean {
    return /(^|\.)youtube\.com$/.test(url.hostname) && url.pathname === '/watch' && url.searchParams.has('v');
  }

  onNavigate(callback: (ctx: VideoContext) => void): () => void {
    let timer: number | null = null;
    const notify = (): void => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        const ctx = this.contextFromUrl();
        if (ctx) callback(ctx);
      }, 700);
    };
    const events = ['yt-navigate-finish', 'yt-page-data-updated', 'popstate'];
    for (const event of events) window.addEventListener(event, notify);
    return () => {
      if (timer) window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, notify);
    };
  }

  contextFromUrl(): VideoContext | null {
    const url = new URL(location.href);
    const videoId = url.searchParams.get('v');
    if (!videoId || url.pathname !== '/watch') return null;
    return { site: 'youtube', videoId, url: url.toString() };
  }

  async listTracks(ctx: VideoContext): Promise<Track[]> {
    const info = await this.rpc.call<PagePlayerInfo>('player.info');
    if (!info || typeof info !== 'object') {
      throw new SubJumpError('FETCH_FAILED', '读取 YouTube 播放器信息失败', { retryable: true });
    }
    if (info.videoId && ctx.videoId && info.videoId !== ctx.videoId) {
      throw new SubJumpError('FETCH_FAILED', '页面视频已切换，请重试', { retryable: true });
    }
    this.title = info.title;
    if (info.isLive) {
      throw new SubJumpError('UNSUPPORTED', '直播暂无字幕跳句支持');
    }
    if (!Array.isArray(info.tracks) || info.tracks.length === 0) {
      throw new SubJumpError(
        'NO_CAPTIONS',
        '该视频没有可用字幕。若视频有自动字幕，可能尚未生成或被限流。',
      );
    }
    return info.tracks;
  }

  pickPreferred(tracks: Track[], preferred: string[]): Track | undefined {
    return pickTrack(tracks, preferred);
  }

  async fetchCues(_ctx: VideoContext, track: Track): Promise<Cue[]> {
    const candidates: string[] = [];
    if (track.url) candidates.push(normalizeYouTubeTimedTextUrl(track.url));

    try {
      const hooked = await this.rpc.call<PageHookedUrl | null>('player.hookedUrl', {
        language: track.language,
        kind: track.kind,
      });
      if (hooked?.url) {
        const normalized = normalizeYouTubeTimedTextUrl(hooked.url);
        if (!candidates.includes(normalized)) candidates.push(normalized);
      }
    } catch {
      // hook 只是兜底
    }

    if (candidates.length === 0) {
      throw new SubJumpError('NO_CAPTIONS', '该字幕轨没有可用的请求地址');
    }

    const tried = new Set<string>();
    let sawEmpty = false;
    let lastStatus = 0;

    const tryFetch = async (url: string): Promise<Cue[] | null> => {
      if (tried.has(url)) return null;
      tried.add(url);
      let response: Response;
      try {
        response = await fetch(url, { credentials: 'include' });
      } catch {
        return null;
      }
      if (!response.ok) {
        lastStatus = response.status;
        return null;
      }
      const text = await response.text();
      if (!text.trim()) {
        // PoToken 缺失时 YouTube 返回 200 + 空 body
        sawEmpty = true;
        return null;
      }
      const parsed = text.trimStart().startsWith('<') ? parseYouTubeXml(text) : parseYouTubeJson3(text);
      // 滚动字幕在 vocab/翻译轨中也会出现重复，统一在合并前裁剪。
      const cues = dedupeRollingCues(parsed);
      if (cues.length > 0) return cues;
      sawEmpty = true;
      return null;
    };

    for (const url of candidates) {
      const cues = await tryFetch(url);
      if (cues) return cues;
    }

    // 刚进入视频或刚打开字幕时，YouTube 可能异步发出带 PoToken 的 timedtext 请求，稍等再查一次 hook
    if (sawEmpty || candidates.length === 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 650));
      try {
        const hooked = await this.rpc.call<PageHookedUrl | null>('player.hookedUrl', {
          language: track.language,
          kind: track.kind,
        });
        if (hooked?.url) {
          const cues = await tryFetch(normalizeYouTubeTimedTextUrl(hooked.url));
          if (cues) return cues;
        }
      } catch {
        // hook 只是兜底
      }
    }

    if (sawEmpty) {
      throw new SubJumpError(
        'FETCH_FAILED',
        '字幕请求返回空内容（YouTube 可能限制了本次请求）。请刷新页面后重试。',
        { retryable: true },
      );
    }
    if (lastStatus === 403 || lastStatus === 429) {
      throw new SubJumpError('RATE_LIMITED', `YouTube 返回 ${lastStatus}，请稍后重试`, {
        retryable: true,
      });
    }
    throw new SubJumpError(
      'FETCH_FAILED',
      lastStatus ? `字幕请求失败（HTTP ${lastStatus}）` : '字幕请求失败，请检查网络后重试',
      { retryable: true },
    );
  }
}
