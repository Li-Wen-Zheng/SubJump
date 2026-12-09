import { parseYouTubeTracks } from '@subjump/core';
import type { Track } from '@subjump/core';
import { tryClickYouTubeAdSkip } from '@/content/youtube-state';
import { builtinAvailability, builtinTranslate } from '@/main/builtin-translator';
import { startPageRpc, waitFor } from '@/main/rpc';
import type {
  PageHookedUrl,
  PageHookedUrlParams,
  PageInnertubeStreamsParams,
  PagePlayerInfo,
  PagePoTokenParams,
  PagePoTokenResult,
  PageSabrClientInfo,
  PageSabrConfig,
  PageTranslateParams,
  PageYouTubeStreams,
  RawSabrFormat,
  StreamCandidate,
} from '@/shared/protocol';

interface YouTubePlayerElement extends HTMLElement {
  getVideoData?: () => { video_id?: string; title?: string; isLive?: boolean } | null;
  getPlayerResponse?: () => unknown;
  getAudioTrack?: () => { captionTracks?: unknown[] } | null;
}

interface RawCaptionTrack {
  baseUrl?: unknown;
  url?: unknown;
  languageCode?: unknown;
  vssId?: unknown;
  kind?: unknown;
  name?: unknown;
  isTranslatable?: unknown;
}

interface HookedCaptionUrl extends PageHookedUrl {
  at: number;
  videoId?: string;
}

interface HookedPlaybackUrl {
  url: string;
  mime: string;
  itag?: number;
  contentLength?: number;
  at: number;
  videoId?: string;
}

interface HookedSabrRequest {
  url: string;
  ei?: string;
  id?: string;
  n?: string;
  isSabr: boolean;
  isAd: boolean;
  videoId?: string;
  bodyBase64?: string;
  at: number;
}

interface RawStreamingFormat {
  url?: unknown;
  mimeType?: unknown;
  itag?: unknown;
  width?: unknown;
  height?: unknown;
  contentLength?: unknown;
  lastModified?: unknown;
  xtags?: unknown;
  fps?: unknown;
  audioQuality?: unknown;
  audioChannels?: unknown;
  bitrate?: unknown;
  averageBitrate?: unknown;
  quality?: unknown;
  qualityLabel?: unknown;
  audioTrack?: unknown;
  colorInfo?: unknown;
  isDrc?: unknown;
  isVb?: unknown;
  isSr?: unknown;
  approxDurationMs?: unknown;
  targetDurationSec?: unknown;
}

interface RawPlayerResponseShape {
  videoDetails?: {
    videoId?: unknown;
    isPostLiveDvr?: unknown;
  };
  streamingData?: {
    formats?: RawStreamingFormat[];
    adaptiveFormats?: RawStreamingFormat[];
    serverAbrStreamingUrl?: unknown;
  };
  playerConfig?: {
    mediaCommonConfig?: {
      mediaUstreamerRequestConfig?: {
        videoPlaybackUstreamerConfig?: unknown;
      };
    };
  };
}

const hooked: HookedCaptionUrl[] = [];
const hookedStreams: HookedPlaybackUrl[] = [];
const hookedSabrRequests: HookedSabrRequest[] = [];
const MAX_SABR_BODY_BYTES = 65_536;

function isAdPlayingNow(): boolean {
  const player = document.getElementById('movie_player');
  if (!player) return false;
  return player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
}

function absolutize(raw: string): string | null {
  try {
    return new URL(raw, location.href).toString();
  } catch {
    return null;
  }
}

function recordCaptionUrl(rawUrl: string): void {
  if (!rawUrl.includes('/api/timedtext')) return;
  const absolute = absolutize(rawUrl);
  if (!absolute) return;
  if (hooked.some((entry) => entry.url === absolute)) return;
  let language: string | undefined;
  let kind: string | undefined;
  let videoId: string | undefined;
  try {
    const url = new URL(absolute);
    language = url.searchParams.get('lang') ?? undefined;
    kind = url.searchParams.get('kind') ?? undefined;
    videoId = url.searchParams.get('v') ?? undefined;
  } catch {
    // ignore
  }
  hooked.push({
    url: absolute,
    at: Date.now(),
    ...(language ? { language } : {}),
    ...(kind ? { kind } : {}),
    ...(videoId ? { videoId } : {}),
  });
  if (hooked.length > 30) hooked.shift();
}

function cleanPlaybackUrl(rawUrl: string): string {
  const url = new URL(rawUrl);
  url.searchParams.delete('range');
  url.searchParams.delete('rn');
  url.searchParams.delete('rbuf');
  url.searchParams.delete('ump');
  url.searchParams.delete('srfvp');
  return url.toString();
}

function recordPlaybackUrl(rawUrl: string): void {
  if (!rawUrl.includes('/videoplayback')) return;
  if (isAdPlayingNow()) return;
  const absolute = absolutize(rawUrl);
  if (!absolute) return;
  try {
    const parsed = new URL(absolute);
    const videoId = currentVideoIdFromUrl() ?? undefined;
    const mime = parsed.searchParams.get('mime') ?? '';
    if (!mime.startsWith('video/') && !mime.startsWith('audio/')) return;
    const itagRaw = parsed.searchParams.get('itag');
    const itag = itagRaw ? Number(itagRaw) : undefined;
    const clenRaw = parsed.searchParams.get('clen');
    const clen = clenRaw ? Number(clenRaw) : undefined;
    const cleaned = cleanPlaybackUrl(absolute);
    const existingIdx = hookedStreams.findIndex(
      (entry) => entry.itag === itag && entry.mime === mime && entry.videoId === videoId,
    );
    const entry: HookedPlaybackUrl = {
      url: cleaned,
      mime,
      ...(itag && Number.isFinite(itag) ? { itag } : {}),
      ...(clen && Number.isFinite(clen) && clen > 0 ? { contentLength: clen } : {}),
      at: Date.now(),
      ...(videoId ? { videoId } : {}),
    };
    if (existingIdx >= 0) hookedStreams[existingIdx] = entry;
    else {
      hookedStreams.push(entry);
      if (hookedStreams.length > 40) hookedStreams.shift();
    }
  } catch {
    // ignore
  }
}

function bytesToBase64(bytes: Uint8Array): string | undefined {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_SABR_BODY_BYTES) return undefined;
  let binary = '';
  const step = 0x8000;
  for (let offset = 0; offset < bytes.byteLength; offset += step) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + step));
  }
  return btoa(binary);
}

function recordSabrRequest(rawUrl: string, bodyBase64?: string): HookedSabrRequest | null {
  if (!rawUrl.includes('/videoplayback')) return null;
  const absolute = absolutize(rawUrl);
  if (!absolute) return null;
  try {
    const parsed = new URL(absolute);
    const ei = parsed.searchParams.get('ei') ?? undefined;
    const id = parsed.searchParams.get('id') ?? undefined;
    const n = parsed.searchParams.get('n') ?? undefined;
    const isSabr =
      parsed.searchParams.get('sabr') === '1' || parsed.searchParams.get('ump') === '1';
    if (!isSabr && !n) return null;

    const videoId = currentVideoIdFromUrl() ?? undefined;
    const isAd = isAdPlayingNow();
    const existing = hookedSabrRequests.find(
      (entry) => entry.ei === ei && entry.n === n && entry.isSabr === isSabr,
    );
    if (existing) {
      existing.at = Date.now();
      existing.url = absolute;
      if (bodyBase64) existing.bodyBase64 = bodyBase64;
      return existing;
    }
    const entry: HookedSabrRequest = {
      url: absolute,
      isSabr,
      isAd,
      at: Date.now(),
      ...(ei ? { ei } : {}),
      ...(id ? { id } : {}),
      ...(n ? { n } : {}),
      ...(videoId ? { videoId } : {}),
      ...(bodyBase64 ? { bodyBase64 } : {}),
    };
    hookedSabrRequests.push(entry);
    if (hookedSabrRequests.length > 60) hookedSabrRequests.shift();
    return entry;
  } catch {
    return null;
  }
}

function attachBodyToSabrEntry(entry: HookedSabrRequest, body: unknown): void {
  if (!body) return;
  try {
    if (body instanceof ArrayBuffer) {
      const encoded = bytesToBase64(new Uint8Array(body));
      if (encoded) entry.bodyBase64 = encoded;
    } else if (ArrayBuffer.isView(body)) {
      const encoded = bytesToBase64(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
      if (encoded) entry.bodyBase64 = encoded;
    } else if (body instanceof Blob && body.size > 0 && body.size <= MAX_SABR_BODY_BYTES) {
      void body
        .arrayBuffer()
        .then((buf) => {
          const encoded = bytesToBase64(new Uint8Array(buf));
          if (encoded) entry.bodyBase64 = encoded;
        })
        .catch(() => {});
    }
  } catch {
    // ignore
  }
}

function recordNetworkUrl(rawUrl: string): void {
  recordCaptionUrl(rawUrl);
  recordPlaybackUrl(rawUrl);
  recordSabrRequest(rawUrl);
}

function installCaptionHooks(): void {
  const originalFetch = window.fetch;
  try {
    window.fetch = function patchedFetch(input: RequestInfo | URL, init?: RequestInit) {
      try {
        const raw =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (raw) {
          recordCaptionUrl(raw);
          recordPlaybackUrl(raw);
          if (raw.includes('/videoplayback')) {
            const entry = recordSabrRequest(raw);
            if (entry) {
              if (init?.body) {
                attachBodyToSabrEntry(entry, init.body);
              } else if (input instanceof Request && input.method.toUpperCase() === 'POST') {
                try {
                  const cloned = input.clone();
                  void cloned
                    .arrayBuffer()
                    .then((buf) => {
                      const encoded = bytesToBase64(new Uint8Array(buf));
                      if (encoded) entry.bodyBase64 = encoded;
                    })
                    .catch(() => {});
                } catch {
                  // Request body 可能不可克隆，忽略
                }
              }
            }
          }
        }
      } catch {
        // 保留页面原始行为
      }
      return originalFetch.call(this, input, init);
    };
  } catch {
    // 页面可能冻结 fetch，忽略
  }

  try {
    const xhrSabrMeta = new WeakMap<XMLHttpRequest, { url: string; entry: HookedSabrRequest | null }>();
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function patchedOpen(
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      try {
        const raw = typeof url === 'string' ? url : url.toString();
        recordCaptionUrl(raw);
        recordPlaybackUrl(raw);
        if (raw.includes('/videoplayback')) {
          xhrSabrMeta.set(this, { url: raw, entry: recordSabrRequest(raw) });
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

    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function patchedSend(
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) {
      try {
        const meta = xhrSabrMeta.get(this);
        if (meta && body) {
          const entry = meta.entry ?? recordSabrRequest(meta.url);
          if (entry) attachBodyToSabrEntry(entry, body);
        }
      } catch {
        // ignore
      }
      return originalSend.call(this, body);
    };
  } catch {
    // ignore
  }

  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        recordNetworkUrl(entry.name);
      }
    });
    observer.observe({ type: 'resource', buffered: true });
  } catch {
    // ignore
  }
}

function getPlayer(): YouTubePlayerElement | null {
  return document.getElementById('movie_player') as YouTubePlayerElement | null;
}

function currentVideoIdFromUrl(): string | null {
  try {
    return new URL(location.href).searchParams.get('v');
  } catch {
    return null;
  }
}

function parseRawTracks(input: unknown): RawCaptionTrack[] {
  const object = input as
    | {
        captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: unknown[] } };
        captionTracks?: unknown[];
      }
    | null;
  const lists = [
    object?.captions?.playerCaptionsTracklistRenderer?.captionTracks,
    object?.captionTracks,
  ];
  const out: RawCaptionTrack[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item && typeof item === 'object') out.push(item as RawCaptionTrack);
    }
  }
  return out;
}

function trackUrl(track: RawCaptionTrack): string | undefined {
  if (typeof track.baseUrl === 'string') return track.baseUrl;
  if (typeof track.url === 'string') return track.url;
  return undefined;
}

function trackKey(track: RawCaptionTrack): string {
  const language = typeof track.languageCode === 'string' ? track.languageCode : 'unknown';
  const kind = typeof track.kind === 'string' ? track.kind : 'cc';
  const vss = typeof track.vssId === 'string' ? track.vssId : '';
  return `${vss}|${language}|${kind}`;
}

/** 合并播放器运行时轨、ytInitialPlayerResponse 与 hook 到的真实请求 URL。 */
function collectTracks(player: YouTubePlayerElement | null): Track[] {
  const raw: RawCaptionTrack[] = [];

  try {
    const audioTrack = player?.getAudioTrack?.();
    if (audioTrack?.captionTracks) raw.push(...parseRawTracks({ captionTracks: audioTrack.captionTracks }));
  } catch {
    // ignore
  }
  try {
    raw.push(...parseRawTracks(player?.getPlayerResponse?.()));
  } catch {
    // ignore
  }
  try {
    raw.push(...parseRawTracks((window as unknown as { ytInitialPlayerResponse?: unknown }).ytInitialPlayerResponse));
  } catch {
    // ignore
  }

  const merged = new Map<string, RawCaptionTrack>();
  for (const track of raw) {
    const key = trackKey(track);
    if (!track.languageCode) continue;
    const existing = merged.get(key);
    const url = trackUrl(track);
    if (!existing) {
      merged.set(key, { ...track });
      continue;
    }
    const existingUrl = trackUrl(existing);
    const preferNew = url && (!existingUrl || (!existingUrl.includes('pot=') && url.includes('pot=')));
    if (preferNew) merged.set(key, { ...track });
  }

  // hook 到的请求 URL 比静态 baseUrl 更可靠（带 PoToken）
  const currentId = currentVideoIdFromUrl();
  for (const entry of hooked) {
    if (entry.videoId && currentId && entry.videoId !== currentId) continue;
    const language = entry.language ?? 'unknown';
    const kind = entry.kind ?? 'cc';
    let targetKey: string | null = null;
    for (const [key, track] of merged) {
      if (track.languageCode === language && (track.kind ?? 'cc') === kind) {
        targetKey = key;
        break;
      }
    }
    if (targetKey) {
      const track = merged.get(targetKey);
      if (track && !trackUrl(track)?.includes('pot=')) {
        merged.set(targetKey, { ...track, baseUrl: entry.url });
      }
    } else {
      merged.set(`hook:${language}:${kind}`, {
        baseUrl: entry.url,
        languageCode: language,
        kind,
        name: { simpleText: language },
        isTranslatable: true,
      });
    }
  }

  return parseYouTubeTracks({ captionTracks: [...merged.values()] });
}

async function playerInfo(): Promise<PagePlayerInfo> {
  const player = await waitFor(getPlayer, 12_000);
  if (!player) throw new Error('未找到 YouTube 播放器');

  const videoId = await waitFor(() => {
    try {
      return player.getVideoData?.()?.video_id ?? currentVideoIdFromUrl();
    } catch {
      return null;
    }
  }, 10_000);

  if (!videoId) throw new Error('无法读取当前视频 ID');

  let title = '';
  let isLive = false;
  try {
    const data = player.getVideoData?.();
    title = data?.title ?? '';
    isLive = data?.isLive === true;
  } catch {
    // ignore
  }
  if (!title) title = document.title.replace(/\s*-\s*YouTube\s*$/, '');
  if (!isLive) isLive = player.classList.contains('ytp-live');

  return { videoId, title, isLive, tracks: collectTracks(player) };
}

function hookedUrl(params: PageHookedUrlParams): PageHookedUrl | null {
  const currentId = currentVideoIdFromUrl();
  const scoped = hooked.filter((entry) => !entry.videoId || !currentId || entry.videoId === currentId);
  const matches = scoped.filter((entry) => {
    if (params.language && entry.language !== params.language) return false;
    if (params.kind && entry.kind !== params.kind) return false;
    return true;
  });
  const entry = matches[matches.length - 1] ?? scoped[scoped.length - 1];
  if (!entry) return null;
  const { url, language, kind } = entry;
  return { url, ...(language ? { language } : {}), ...(kind ? { kind } : {}) };
}

function toStreamCandidate(
  raw: RawStreamingFormat,
  sourceClient?: string,
): StreamCandidate | null {
  if (typeof raw.url !== 'string' || !raw.url) return null;
  const mime = typeof raw.mimeType === 'string' ? raw.mimeType.split(';')[0]!.trim() : 'video/mp4';
  const itag = typeof raw.itag === 'number' ? raw.itag : undefined;
  const width = typeof raw.width === 'number' ? raw.width : undefined;
  const height = typeof raw.height === 'number' ? raw.height : undefined;
  const contentLength =
    typeof raw.contentLength === 'string' || typeof raw.contentLength === 'number'
      ? Number(raw.contentLength)
      : undefined;
  return {
    url: raw.url,
    mime,
    ...(sourceClient ? { sourceClient } : {}),
    ...(itag ? { itag } : {}),
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(contentLength && Number.isFinite(contentLength) && contentLength > 0 ? { contentLength } : {}),
  };
}

// ---------------- 页面内 Innertube 流解析 ----------------
// 同源无 Cookie 请求在非风控 IP 上可直接拿到 VISIONOS / IOS_PRODUCER 的 mp4 直链；
// 注意：VISIONOS / IOS_PRODUCER 不支持登录态 Cookie，必须使用 credentials: 'omit'。

interface InnertubeClientEntry {
  id: number;
  supportsCookies: boolean;
  client: Record<string, string | number>;
  thirdParty?: Record<string, string>;
}

const PAGE_INNERTUBE_CLIENTS: InnertubeClientEntry[] = [
  {
    id: 101,
    supportsCookies: false,
    client: {
      clientName: 'VISIONOS',
      clientVersion: '1.02',
      deviceMake: 'Apple',
      deviceModel: 'RealityDevice17,1',
      osName: 'visionOS',
      osVersion: '26.5.23O471',
      hl: 'en',
      gl: 'US',
    },
  },
  {
    id: 92,
    supportsCookies: false,
    client: {
      clientName: 'IOS_PRODUCER',
      clientVersion: '0.147.945',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl: 'en',
      gl: 'US',
    },
  },
  {
    id: 56,
    supportsCookies: false,
    client: {
      clientName: 'WEB_EMBEDDED_PLAYER',
      clientVersion: '2.20260708.00.00',
      hl: 'en',
      gl: 'US',
    },
    thirdParty: {
      embedUrl: 'https://www.reddit.com/',
    },
  },
];

async function fetchInnertubeStreams(
  params: PageInnertubeStreamsParams,
): Promise<PageYouTubeStreams> {
  const { videoId, visitorData } = params;
  const collected = await Promise.all(
    PAGE_INNERTUBE_CLIENTS.map(async (entry) => {
      try {
        const context: Record<string, unknown> = { client: entry.client };
        if (entry.thirdParty) context.thirdParty = entry.thirdParty;
        const response = await fetch('/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          credentials: entry.supportsCookies ? 'include' : 'omit',
          headers: {
            'Content-Type': 'application/json',
            'X-YouTube-Client-Name': String(entry.id),
            'X-YouTube-Client-Version': String(entry.client.clientVersion ?? ''),
            ...(entry.supportsCookies && visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
          },
          body: JSON.stringify({
            videoId,
            context,
            contentCheckOk: true,
            racyCheckOk: true,
          }),
        });
        if (!response.ok) return null;
        const json = (await response.json()) as {
          streamingData?: {
            formats?: RawStreamingFormat[];
            adaptiveFormats?: RawStreamingFormat[];
          };
        };
        const sourceClient = String(entry.client.clientName);
        return {
          sourceClient,
          muxed: (json.streamingData?.formats ?? [])
            .map((raw) => toStreamCandidate(raw, sourceClient))
            .filter((item): item is StreamCandidate => item !== null),
          adaptive: (json.streamingData?.adaptiveFormats ?? [])
            .map((raw) => toStreamCandidate(raw, sourceClient))
            .filter((item): item is StreamCandidate => item !== null),
        };
      } catch {
        return null;
      }
    }),
  );

  const muxed: StreamCandidate[] = [];
  const adaptiveVideo: StreamCandidate[] = [];
  const adaptiveAudio: StreamCandidate[] = [];
  for (const result of collected) {
    if (!result) continue;
    for (const candidate of result.muxed) {
      if (!muxed.some((m) => m.itag === candidate.itag && m.sourceClient === candidate.sourceClient)) {
        muxed.push(candidate);
      }
    }
    for (const candidate of result.adaptive) {
      if (candidate.mime.startsWith('audio/')) {
        if (
          !adaptiveAudio.some((a) => a.itag === candidate.itag && a.sourceClient === candidate.sourceClient)
        ) {
          adaptiveAudio.push(candidate);
        }
      } else if (candidate.mime.startsWith('video/')) {
        if (
          !adaptiveVideo.some((v) => v.itag === candidate.itag && v.sourceClient === candidate.sourceClient)
        ) {
          adaptiveVideo.push(candidate);
        }
      }
    }
  }

  return { videoId, muxed, adaptiveVideo, adaptiveAudio };
}

function currentPlayerResponse(
  player: YouTubePlayerElement | null,
  expectedVideoId: string,
): RawPlayerResponseShape | undefined {
  const fromPlayer = player?.getPlayerResponse?.() as RawPlayerResponseShape | undefined;
  const playerVid =
    typeof fromPlayer?.videoDetails?.videoId === 'string'
      ? fromPlayer.videoDetails.videoId
      : undefined;
  if (fromPlayer && (!expectedVideoId || !playerVid || playerVid === expectedVideoId)) {
    return fromPlayer;
  }
  const initial = (window as unknown as { ytInitialPlayerResponse?: RawPlayerResponseShape })
    .ytInitialPlayerResponse;
  const initialVid =
    typeof initial?.videoDetails?.videoId === 'string'
      ? initial.videoDetails.videoId
      : undefined;
  if (initial && (!expectedVideoId || !initialVid || initialVid === expectedVideoId)) {
    return initial;
  }
  return fromPlayer ?? initial;
}

function toRawSabrFormat(raw: RawStreamingFormat): RawSabrFormat | null {
  if (typeof raw.itag !== 'number' || !Number.isFinite(raw.itag)) return null;
  const bitrate = typeof raw.bitrate === 'number' && Number.isFinite(raw.bitrate) ? raw.bitrate : 0;
  const audioTrackObj =
    raw.audioTrack && typeof raw.audioTrack === 'object'
      ? (raw.audioTrack as { id?: unknown })
      : undefined;
  const colorInfoObj =
    raw.colorInfo && typeof raw.colorInfo === 'object'
      ? (raw.colorInfo as Record<string, unknown>)
      : undefined;
  return {
    itag: raw.itag,
    bitrate,
    ...(typeof raw.lastModified === 'string' ? { lastModified: raw.lastModified } : {}),
    ...(typeof raw.xtags === 'string' ? { xtags: raw.xtags } : {}),
    ...(typeof raw.fps === 'number' ? { fps: raw.fps } : {}),
    ...(typeof raw.width === 'number' ? { width: raw.width } : {}),
    ...(typeof raw.height === 'number' ? { height: raw.height } : {}),
    ...(typeof raw.mimeType === 'string' ? { mimeType: raw.mimeType } : {}),
    ...(typeof raw.audioQuality === 'string' ? { audioQuality: raw.audioQuality } : {}),
    ...(typeof raw.audioChannels === 'number' ? { audioChannels: raw.audioChannels } : {}),
    ...(typeof raw.averageBitrate === 'number' ? { averageBitrate: raw.averageBitrate } : {}),
    ...(typeof raw.quality === 'string' ? { quality: raw.quality } : {}),
    ...(typeof raw.qualityLabel === 'string' ? { qualityLabel: raw.qualityLabel } : {}),
    ...(typeof audioTrackObj?.id === 'string' ? { audioTrack: { id: audioTrackObj.id } } : {}),
    ...(colorInfoObj ? { colorInfo: colorInfoObj } : {}),
    ...(typeof raw.isDrc === 'boolean' ? { isDrc: raw.isDrc } : {}),
    ...(typeof raw.isVb === 'boolean' ? { isVb: raw.isVb } : {}),
    ...(typeof raw.isSr === 'boolean' ? { isSr: raw.isSr } : {}),
    ...(typeof raw.approxDurationMs === 'string' || typeof raw.approxDurationMs === 'number'
      ? { approxDurationMs: String(raw.approxDurationMs) }
      : {}),
    ...(typeof raw.contentLength === 'string' || typeof raw.contentLength === 'number'
      ? { contentLength: String(raw.contentLength) }
      : {}),
    ...(typeof raw.targetDurationSec === 'number'
      ? { targetDurationSec: raw.targetDurationSec }
      : {}),
  };
}

function readYtcfgValue(key: string): unknown {
  try {
    const ytcfg = (window as unknown as { ytcfg?: { get?: (k: string) => unknown } }).ytcfg;
    return ytcfg?.get?.(key);
  } catch {
    return undefined;
  }
}

function readYtcfgString(key: string): string | undefined {
  const value = readYtcfgValue(key);
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function readSabrClientInfo(): PageSabrClientInfo {
  const clientVersion = readYtcfgString('INNERTUBE_CLIENT_VERSION') ?? '2.20260708.00.00';
  const hl = readYtcfgString('HL');
  return {
    clientName: 1,
    clientVersion,
    ...(hl ? { hl } : {}),
  };
}

function findMatchingHookedSabr(params: {
  rawEi?: string;
  rawId?: string;
  rawN?: string;
  videoId: string;
}): { solvedN?: string; bodyBase64?: string } {
  const { rawEi, rawId, rawN, videoId } = params;
  const matchTier = (entry: HookedSabrRequest): number => {
    if (rawEi && entry.ei && entry.ei === rawEi) return 0;
    if (rawId && entry.id && entry.id === rawId) return 1;
    if (videoId && entry.videoId === videoId && !entry.isAd && entry.isSabr) return 2;
    return -1;
  };

  let bestN: string | undefined;
  let bestNTier = 99;
  let bestNChanged = false;
  let bestBody: string | undefined;
  let bestBodyTier = 99;

  for (let i = hookedSabrRequests.length - 1; i >= 0; i -= 1) {
    const entry = hookedSabrRequests[i]!;
    const tier = matchTier(entry);
    if (tier < 0) continue;

    if (entry.n) {
      const changed = Boolean(rawN && entry.n !== rawN);
      if (tier < bestNTier || (tier === bestNTier && changed && !bestNChanged)) {
        bestN = entry.n;
        bestNTier = tier;
        bestNChanged = changed;
      }
    }
    if (entry.bodyBase64 && tier < bestBodyTier) {
      bestBody = entry.bodyBase64;
      bestBodyTier = tier;
    }
    if (bestNTier === 0 && bestNChanged && bestBodyTier === 0) break;
  }

  return {
    ...(bestN ? { solvedN: bestN } : {}),
    ...(bestBody ? { bodyBase64: bestBody } : {}),
  };
}

async function playerSabrConfig(): Promise<PageSabrConfig | null> {
  const player = getPlayer();
  const videoId = player?.getVideoData?.()?.video_id ?? currentVideoIdFromUrl() ?? '';
  if (!videoId) return null;

  const response = currentPlayerResponse(player, videoId);
  const rawSabrUrl =
    typeof response?.streamingData?.serverAbrStreamingUrl === 'string'
      ? response.streamingData.serverAbrStreamingUrl
      : '';
  const ustreamer =
    typeof response?.playerConfig?.mediaCommonConfig?.mediaUstreamerRequestConfig
      ?.videoPlaybackUstreamerConfig === 'string'
      ? response.playerConfig.mediaCommonConfig.mediaUstreamerRequestConfig
          .videoPlaybackUstreamerConfig
      : '';
  if (!rawSabrUrl || !ustreamer) return null;

  const formats = (response?.streamingData?.adaptiveFormats ?? [])
    .map((raw) => toRawSabrFormat(raw))
    .filter((item): item is RawSabrFormat => item !== null);
  if (formats.length === 0) return null;

  let parsedRaw: URL;
  try {
    parsedRaw = new URL(rawSabrUrl);
  } catch {
    return null;
  }
  const rawEi = parsedRaw.searchParams.get('ei') ?? undefined;
  const rawId = parsedRaw.searchParams.get('id') ?? undefined;
  const rawN = parsedRaw.searchParams.get('n') ?? undefined;

  let matched = findMatchingHookedSabr({
    ...(rawEi ? { rawEi } : {}),
    ...(rawId ? { rawId } : {}),
    ...(rawN ? { rawN } : {}),
    videoId,
  });

  // 页面刚打开时首条 SABR 请求可能仍在发出，短等 1.5s 让播放器完成 n 参数解算
  if (rawN && !matched.solvedN) {
    const deadline = Date.now() + 1500;
    while (Date.now() < deadline && !matched.solvedN) {
      await new Promise((resolve) => window.setTimeout(resolve, 150));
      matched = findMatchingHookedSabr({
        ...(rawEi ? { rawEi } : {}),
        ...(rawId ? { rawId } : {}),
        ...(rawN ? { rawN } : {}),
        videoId,
      });
    }
  }

  let effectiveUrl = rawSabrUrl;
  if (matched.solvedN) {
    parsedRaw.searchParams.set('n', matched.solvedN);
    effectiveUrl = parsedRaw.toString();
  }
  const hasSolvedN = !rawN || Boolean(matched.solvedN);

  return {
    videoId,
    serverAbrStreamingUrl: effectiveUrl,
    videoPlaybackUstreamerConfig: ustreamer,
    formats,
    clientInfo: readSabrClientInfo(),
    hasSolvedN,
    ...(matched.bodyBase64 ? { capturedBodyBase64: matched.bodyBase64 } : {}),
    ...(response?.videoDetails?.isPostLiveDvr === true ? { isPostLiveDvr: true } : {}),
  };
}

function playerStreams(): PageYouTubeStreams {
  const player = getPlayer();
  const videoId =
    player?.getVideoData?.()?.video_id ?? currentVideoIdFromUrl() ?? '';
  const response = currentPlayerResponse(player, videoId);

  const muxed: StreamCandidate[] = [];
  const adaptiveMetaByItag = new Map<number, RawStreamingFormat>();

  for (const format of response?.streamingData?.formats ?? []) {
    const candidate = toStreamCandidate(format);
    if (candidate) muxed.push(candidate);
  }
  for (const format of response?.streamingData?.adaptiveFormats ?? []) {
    if (typeof format.itag === 'number') {
      adaptiveMetaByItag.set(format.itag, format);
    }
  }

  const adaptiveVideo: StreamCandidate[] = [];
  const adaptiveAudio: StreamCandidate[] = [];
  const scopedHooked = hookedStreams.filter(
    (entry) => !entry.videoId || !videoId || entry.videoId === videoId,
  );

  for (const entry of scopedHooked) {
    const meta = entry.itag ? adaptiveMetaByItag.get(entry.itag) : undefined;
    // 若页面有 adaptiveFormats 列表且当前 itag 不在其中（例如广告流），跳过
    if (adaptiveMetaByItag.size > 0 && entry.itag && !meta) continue;
    const width = typeof meta?.width === 'number' ? meta.width : undefined;
    const height = typeof meta?.height === 'number' ? meta.height : undefined;
    const metaLen =
      meta?.contentLength !== undefined ? Number(meta.contentLength) : undefined;
    const contentLength =
      entry.contentLength ??
      (metaLen && Number.isFinite(metaLen) && metaLen > 0 ? metaLen : undefined);
    const candidate: StreamCandidate = {
      url: entry.url,
      mime: entry.mime,
      ...(entry.itag ? { itag: entry.itag } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      ...(contentLength ? { contentLength } : {}),
    };
    if (entry.mime.startsWith('audio/')) adaptiveAudio.push(candidate);
    else if (entry.mime.startsWith('video/')) adaptiveVideo.push(candidate);
  }

  // 同时补充 adaptiveFormats 中自带直链的条目作为兜底
  for (const format of response?.streamingData?.adaptiveFormats ?? []) {
    const candidate = toStreamCandidate(format);
    if (!candidate) continue;
    if (candidate.mime.startsWith('audio/')) {
      if (!adaptiveAudio.some((item) => item.itag === candidate.itag)) adaptiveAudio.push(candidate);
    } else if (candidate.mime.startsWith('video/')) {
      if (!adaptiveVideo.some((item) => item.itag === candidate.itag)) adaptiveVideo.push(candidate);
    }
  }

  return {
    videoId,
    muxed,
    adaptiveVideo,
    adaptiveAudio,
  };
}

// ---------------- PO Token 静默铸造 ----------------
// YouTube 页面会把 WebPoClient 挂到 window 的随机命名对象上（实验注入），
// client.mws({ c: contentBinding }) 可直接铸造 GVS PO Token，无需播放视频。

interface WebPoClientLike {
  mws: (params: { c: string; mc?: boolean; me?: boolean }) => Promise<string>;
}

type WebPoClientFactory = () => Promise<WebPoClientLike>;

const poTokenCache = new Map<string, { at: number; result: PagePoTokenResult }>();
const PO_TOKEN_CACHE_MS = 10 * 60 * 1000;
let cachedWebPoFactory: WebPoClientFactory | null = null;

function webPoFactoryOf(value: unknown): WebPoClientFactory | null {
  try {
    const wpc = (value as { bevasrs?: { wpc?: unknown } } | null | undefined)?.bevasrs?.wpc;
    return typeof wpc === 'function' ? (wpc as WebPoClientFactory) : null;
  } catch {
    return null;
  }
}

function findWebPoClientFactory(): WebPoClientFactory | null {
  if (cachedWebPoFactory) return cachedWebPoFactory;
  const known = ['havuokmhhs-0'];
  for (const key of known) {
    try {
      const factory = webPoFactoryOf((window as unknown as Record<string, unknown>)[key]);
      if (factory) {
        cachedWebPoFactory = factory;
        return factory;
      }
    } catch {
      // ignore
    }
  }
  let keys: string[];
  try {
    keys = Object.getOwnPropertyNames(window);
  } catch {
    return null;
  }
  for (const key of keys) {
    try {
      const factory = webPoFactoryOf((window as unknown as Record<string, unknown>)[key]);
      if (factory) {
        cachedWebPoFactory = factory;
        return factory;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function readVisitorData(): string | undefined {
  return readYtcfgString('VISITOR_DATA');
}

function readDataSyncId(): string | undefined {
  const raw = readYtcfgString('DATASYNC_ID');
  if (!raw) return undefined;
  const primary = raw.split('||')[0]?.trim();
  return primary || undefined;
}

function readDelegatedSessionId(): string | undefined {
  return readYtcfgString('DELEGATED_SESSION_ID');
}

function readLoggedIn(): boolean {
  return readYtcfgValue('LOGGED_IN') === true;
}

async function mintPoToken(binding: string): Promise<string> {
  const factory = findWebPoClientFactory();
  if (!factory) throw new Error('页面未暴露 WebPoClient');
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const client = await factory();
      const token = await client.mws({ c: binding, mc: false, me: false });
      if (typeof token === 'string' && token.length > 0) return token;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
    await new Promise((resolve) => window.setTimeout(resolve, 350));
  }
  throw lastError ?? new Error('PO Token 铸造超时');
}

async function playerPoToken(params: PagePoTokenParams): Promise<PagePoTokenResult> {
  const { videoId } = params;
  const cached = poTokenCache.get(videoId);
  if (cached && Date.now() - cached.at < PO_TOKEN_CACHE_MS) return cached.result;

  const loggedIn = readLoggedIn();
  const delegatedId = readDelegatedSessionId();
  const dataSyncId = readDataSyncId();
  const visitorData = readVisitorData();
  const tokens: PagePoTokenResult['tokens'] = [];
  const errors: string[] = [];

  // 登录态下 GVS PO Token 绑定到 DELEGATED_SESSION_ID（品牌号）或 DATASYNC_ID（|| 前半段）；
  // 未登录态下绑定到 VISITOR_DATA；videoId 用于 player 级校验。
  const bindings: Array<{
    binding: 'delegated' | 'datasync' | 'visitor' | 'video';
    value: string | undefined;
  }> = loggedIn
    ? [
        { binding: 'delegated', value: delegatedId },
        { binding: 'datasync', value: dataSyncId },
        { binding: 'video', value: videoId },
        { binding: 'visitor', value: visitorData },
      ]
    : [
        { binding: 'visitor', value: visitorData },
        { binding: 'video', value: videoId },
      ];

  const seenValues = new Set<string>();
  for (const entry of bindings) {
    if (!entry.value || seenValues.has(entry.value)) continue;
    seenValues.add(entry.value);
    try {
      tokens.push({ binding: entry.binding, token: await mintPoToken(entry.value) });
    } catch (error) {
      errors.push(`${entry.binding}: ${(error as Error).message}`);
    }
  }
  if (tokens.length === 0) {
    throw new Error(`无法生成 PO Token${errors.length > 0 ? `（${errors.join('；')}）` : ''}`);
  }
  const result: PagePoTokenResult = {
    tokens,
    loggedIn,
    ...(visitorData ? { visitorData } : {}),
  };
  poTokenCache.set(videoId, { at: Date.now(), result });
  return result;
}

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installCaptionHooks();
    startPageRpc({
      'player.info': async () => playerInfo(),
      'player.hookedUrl': (params) => hookedUrl((params ?? {}) as PageHookedUrlParams),
      'player.streams': () => playerStreams(),
      'player.innertubeStreams': (params) =>
        fetchInnertubeStreams((params ?? {}) as PageInnertubeStreamsParams),
      'player.sabrConfig': () => playerSabrConfig(),
      'player.skipAd': () => tryClickYouTubeAdSkip(document),
      'player.poToken': (params) => playerPoToken((params ?? {}) as PagePoTokenParams),
      'builtin.availability': (params) =>
        builtinAvailability((params ?? {}) as { source?: string; target?: string }),
      'builtin.translate': (params) => builtinTranslate((params ?? {}) as PageTranslateParams),
    });
    // 定期清理过期 hook 与 PO Token 缓存，避免长会话累积
    setInterval(() => {
      const cutoff = Date.now() - PO_TOKEN_CACHE_MS;
      while (hooked.length > 0 && (hooked[0]?.at ?? 0) < cutoff) hooked.shift();
      while (hookedStreams.length > 0 && (hookedStreams[0]?.at ?? 0) < cutoff) {
        hookedStreams.shift();
      }
      while (hookedSabrRequests.length > 0 && (hookedSabrRequests[0]?.at ?? 0) < cutoff) {
        hookedSabrRequests.shift();
      }
      for (const [key, entry] of poTokenCache) {
        if (entry.at < cutoff) poTokenCache.delete(key);
      }
    }, 60_000);
  },
});
