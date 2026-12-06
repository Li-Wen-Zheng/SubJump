import {
  SubJumpError,
  assertBilibiliOwnership,
  extractWbiKeys,
  normalizeBilibiliSubtitleUrl,
  parseBilibiliPlayerSubtitles,
  parseBilibiliSubtitleBody,
  pickBilibiliTrack,
  wbiSignedUrl,
} from '@subjump/core';
import type { CaptionProvider, Cue, Track, VideoContext, WbiKeys } from '@subjump/core';
import type { PageBilibiliInfo } from '@/shared/protocol';
import { PageRpcClient } from '@/shared/protocol';

interface BilibiliApiResponse<T = unknown> {
  code: number;
  message?: string;
  data?: T;
}

interface BilibiliInfoCache {
  aid: string;
  bvid: string;
  cid: string;
  title: string;
  isBangumi: boolean;
}

const PLAYER_API = 'https://api.bilibili.com/x/player/wbi/v2';
const DM_VIEW_API = 'https://api.bilibili.com/x/v2/dm/view';
const NAV_API = 'https://api.bilibili.com/x/web-interface/nav';
const WBI_TTL_MS = 15 * 60 * 1000;

export class BilibiliProvider implements CaptionProvider {
  readonly site = 'bilibili' as const;
  title = '';
  notice = '';

  private keys: WbiKeys | null = null;
  private keysAt = 0;
  private info: BilibiliInfoCache | null = null;

  constructor(private readonly rpc: PageRpcClient) {}

  match(url: URL): boolean {
    return /(^|\.)bilibili\.com$/.test(url.hostname) && url.pathname.startsWith('/video/');
  }

  onNavigate(callback: (ctx: VideoContext) => void): () => void {
    let lastHref = location.href;
    let timer: number | null = null;
    const notify = (): void => {
      if (location.href === lastHref) return;
      lastHref = location.href;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        const ctx = this.contextFromUrl();
        if (ctx) callback(ctx);
      }, 700);
    };
    const listener = (): void => notify();
    window.addEventListener('popstate', listener);
    const interval = window.setInterval(notify, 1000);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('popstate', listener);
      window.clearInterval(interval);
    };
  }

  contextFromUrl(): VideoContext | null {
    const url = new URL(location.href);
    if (url.hostname !== 'www.bilibili.com') return null;
    const match = /^\/video\/(BV[0-9A-Za-z]+)/.exec(url.pathname);
    if (!match) return null;
    const videoId = match[1]!;
    return { site: 'bilibili', videoId, url: url.toString() };
  }

  getCid(): string | undefined {
    return this.info?.cid;
  }

  async loadInfo(): Promise<BilibiliInfoCache> {
    const info = await this.rpc.call<PageBilibiliInfo>('bilibili.info');
    if (!info) throw new SubJumpError('FETCH_FAILED', '读取 B 站页面信息失败', { retryable: true });
    if (info.isLive) throw new SubJumpError('UNSUPPORTED', '直播暂无字幕跳句支持');
    if (info.isBangumi) {
      throw new SubJumpError('UNSUPPORTED', '暂不支持番剧字幕（可能受会员或地区限制）');
    }
    if (!info.cid) {
      throw new SubJumpError('FETCH_FAILED', '无法读取当前分 P 的 cid，请刷新页面重试', {
        retryable: true,
      });
    }
    this.info = {
      aid: info.aid,
      bvid: info.bvid,
      cid: info.cid,
      title: info.title,
      isBangumi: info.isBangumi,
    };
    this.title = info.title;
    return this.info;
  }

  pickPreferred(tracks: Track[], preferred: string[]): Track | undefined {
    return pickBilibiliTrack(tracks, preferred);
  }

  private async getWbiKeys(force = false): Promise<WbiKeys | null> {
    if (!force && this.keys && Date.now() - this.keysAt < WBI_TTL_MS) return this.keys;
    try {
      const response = await fetch(NAV_API, { credentials: 'include' });
      if (!response.ok) return this.keys;
      const json = (await response.json()) as BilibiliApiResponse;
      const keys = extractWbiKeys(json.data);
      if (keys) {
        this.keys = keys;
        this.keysAt = Date.now();
      }
      return keys ?? this.keys;
    } catch {
      return this.keys;
    }
  }

  private async fetchPlayerJson(
    cid: string,
    identity: { bvid?: string; aid?: string },
    keys: WbiKeys | null,
  ): Promise<BilibiliApiResponse> {
    const base = new URL(PLAYER_API);
    const params: Record<string, string> = { cid };
    if (identity.bvid) params.bvid = identity.bvid;
    else if (identity.aid) params.aid = identity.aid;

    const url = keys ? wbiSignedUrl(PLAYER_API, params, keys) : `${base.toString()}?${new URLSearchParams(params).toString()}`;
    const response = await fetch(url, { credentials: 'include' });
    if (response.status === 412) {
      throw new SubJumpError('RISK_CONTROL', 'B 站拒绝了本次请求（HTTP 412），请稍后或更换网络', {
        retryable: false,
      });
    }
    if (!response.ok) {
      throw new SubJumpError('FETCH_FAILED', `B 站字幕接口返回 HTTP ${response.status}`, {
        retryable: true,
      });
    }
    return (await response.json()) as BilibiliApiResponse;
  }

  private async fetchAnonymousSubtitles(info: BilibiliInfoCache): Promise<Track[]> {
    const url = new URL(DM_VIEW_API);
    url.searchParams.set('aid', info.aid);
    url.searchParams.set('oid', info.cid);
    url.searchParams.set('type', '1');
    const response = await fetch(url.toString(), { credentials: 'omit' });
    if (response.status === 412) {
      throw new SubJumpError('RISK_CONTROL', 'B 站拒绝了匿名字幕请求（HTTP 412）', {
        retryable: false,
      });
    }
    if (!response.ok) {
      throw new SubJumpError('FETCH_FAILED', `匿名字幕接口返回 HTTP ${response.status}`, {
        retryable: true,
      });
    }
    const json = (await response.json()) as BilibiliApiResponse;
    if (json.code !== 0) {
      throw new SubJumpError('FETCH_FAILED', json.message || `匿名字幕接口错误 ${json.code}`, {
        retryable: true,
      });
    }
    try {
      assertBilibiliOwnership(json, { aid: info.aid, cid: info.cid });
    } catch (error) {
      throw new SubJumpError('OWNERSHIP_MISMATCH', (error as Error).message);
    }
    return parseBilibiliPlayerSubtitles(json).tracks;
  }

  async listTracks(ctx: VideoContext): Promise<Track[]> {
    const info = await this.loadInfo();
    if (ctx.videoId && info.bvid && ctx.videoId !== info.bvid) {
      throw new SubJumpError('FETCH_FAILED', '页面视频已切换，请重试', { retryable: true });
    }
    this.notice = '';

    let keys = await this.getWbiKeys();
    let json: BilibiliApiResponse;
    try {
      json = await this.fetchPlayerJson(info.cid, { bvid: info.bvid, aid: info.aid }, keys);
      if (json.code === -403 || json.code === -352) {
        keys = await this.getWbiKeys(true);
        json = await this.fetchPlayerJson(info.cid, { bvid: info.bvid, aid: info.aid }, keys);
      }
    } catch (error) {
      if (error instanceof SubJumpError && error.code === 'RISK_CONTROL') throw error;
      json = { code: -1, message: (error as Error).message };
    }

    if (json.code === 0) {
      const parsed = parseBilibiliPlayerSubtitles(json);
      if (parsed.tracks.length > 0) return parsed.tracks;
      if (!parsed.needLogin) {
        // 登录态下确实没有字幕：匿名旁路也不会有
        throw new SubJumpError('NO_CAPTIONS', '该视频没有可用的 B 站字幕（UP 主未上传或未生成）');
      }
    }

    if (json.code === -412) {
      throw new SubJumpError('RISK_CONTROL', 'B 站风控限制（HTTP 412），请稍后重试', {
        retryable: false,
      });
    }
    if (json.code === -352) {
      throw new SubJumpError('RATE_LIMITED', '操作过于频繁（-352），请稍后重试', { retryable: true });
    }
    if (json.code !== 0 && json.code !== -101 && json.code !== -403) {
      if (json.code === -404) {
        throw new SubJumpError('NO_CAPTIONS', '未找到字幕信息（视频可能已失效）');
      }
    }

    // 未登录 / 空列表 → 匿名旁路
    try {
      const tracks = await this.fetchAnonymousSubtitles(info);
      if (tracks.length > 0) {
        if (json.code === -101) this.notice = '未登录 B 站，已使用匿名字幕通道';
        return tracks;
      }
    } catch (error) {
      if (error instanceof SubJumpError && error.code === 'RISK_CONTROL') throw error;
      // 匿名失败时按下面的分类提示
    }

    if (json.code === -101) {
      throw new SubJumpError(
        'LOGIN_REQUIRED',
        'B 站需要登录后才能读取字幕列表。请登录后刷新，或手动加载 .srt/.vtt 字幕文件。',
      );
    }
    if (json.code === -403) {
      throw new SubJumpError('SIGN_FAILED', 'B 站字幕接口签名校验失败，请刷新页面重试', {
        retryable: true,
      });
    }
    throw new SubJumpError(
      'NO_CAPTIONS',
      '该视频没有可用字幕（UP 主未上传，登录后可能可见）。',
    );
  }

  async fetchCues(_ctx: VideoContext, track: Track): Promise<Cue[]> {
    if (!track.url) throw new SubJumpError('NO_CAPTIONS', '字幕地址缺失，请刷新页面重试');
    const url = normalizeBilibiliSubtitleUrl(track.url);
    let response: Response;
    try {
      response = await fetch(url, { credentials: 'omit' });
    } catch {
      throw new SubJumpError('FETCH_FAILED', '字幕文件下载失败，请检查网络', { retryable: true });
    }
    if (response.status === 412) {
      throw new SubJumpError('RISK_CONTROL', 'B 站风控限制（HTTP 412），请稍后再试', {
        retryable: false,
      });
    }
    if (!response.ok) {
      throw new SubJumpError('FETCH_FAILED', `字幕文件下载失败（HTTP ${response.status}）`, {
        retryable: true,
      });
    }
    const text = await response.text();
    if (!text.trim()) {
      throw new SubJumpError('RATE_LIMITED', '字幕文件返回空内容，链接可能已过期，请重试', {
        retryable: true,
      });
    }
    const cues = parseBilibiliSubtitleBody(text);
    if (cues.length === 0) {
      throw new SubJumpError('NO_CAPTIONS', '该字幕轨为空或格式无法识别');
    }
    return cues;
  }
}
