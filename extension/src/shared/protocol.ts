import type { Cue, DictLookupResult, Track, TranslationEngineId } from '@subjump/core';
import type { OfflineSite } from '@/storage/offline-videos';

/** ---------------- 页面 MAIN world ↔ ISOLATED content script ---------------- */

export const PAGE_REQUEST_SOURCE = 'subjump' as const;
export const PAGE_RESPONSE_SOURCE = 'subjump-page' as const;
export const PAGE_PROTOCOL_VERSION = 1 as const;

export interface PagePlayerInfo {
  videoId: string;
  title: string;
  isLive: boolean;
  tracks: Track[];
}

export interface PageHookedUrl {
  url: string;
  language?: string;
  kind?: string;
}

export type PageMethod =
  | 'player.info'
  | 'player.hookedUrl'
  | 'player.streams'
  | 'player.innertubeStreams'
  | 'player.sabrConfig'
  | 'player.skipAd'
  | 'player.poToken'
  | 'builtin.availability'
  | 'builtin.translate';

export interface StreamCandidate {
  url: string;
  mime: string;
  itag?: number;
  width?: number;
  height?: number;
  contentLength?: number;
  /** 产出该流的 Innertube 客户端名，用于判断是否需要附加 PO Token */
  sourceClient?: string;
}

export interface PageYouTubeStreams {
  videoId: string;
  muxed: StreamCandidate[];
  adaptiveVideo: StreamCandidate[];
  adaptiveAudio: StreamCandidate[];
}

export interface PageRequestMessage {
  source: typeof PAGE_REQUEST_SOURCE;
  v: typeof PAGE_PROTOCOL_VERSION;
  type: 'rpc';
  id: string;
  method: PageMethod;
  params?: unknown;
}

export interface PageResponseMessage {
  source: typeof PAGE_RESPONSE_SOURCE;
  v: typeof PAGE_PROTOCOL_VERSION;
  type: 'rpc-result';
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface PageTranslateParams {
  texts: string[];
  source: string;
  target: string;
}

export interface PageHookedUrlParams {
  language?: string;
  kind?: string;
}

/** 页面 WebPoClient 铸造的 PO Token（按不同内容绑定各一份） */
export interface PagePoTokenParams {
  videoId: string;
}

export interface PagePoTokenEntry {
  binding: 'delegated' | 'datasync' | 'visitor' | 'video';
  token: string;
}

export interface PagePoTokenResult {
  tokens: PagePoTokenEntry[];
  visitorData?: string;
  loggedIn?: boolean;
}

/** 从播放器响应中提取的可序列化 SABR 原始格式对象（供 googlevideo buildSabrFormat 使用） */
export interface RawSabrFormat {
  itag: number;
  lastModified?: string;
  xtags?: string;
  fps?: number;
  width?: number;
  height?: number;
  mimeType?: string;
  audioQuality?: string;
  audioChannels?: number;
  bitrate: number;
  averageBitrate?: number;
  quality?: string;
  qualityLabel?: string;
  audioTrack?: { id?: string };
  colorInfo?: Record<string, unknown>;
  isDrc?: boolean;
  isVb?: boolean;
  isSr?: boolean;
  approxDurationMs?: string;
  contentLength?: string;
  targetDurationSec?: number;
}

export interface PageSabrClientInfo {
  clientName: number;
  clientVersion: string;
  hl?: string;
  osName?: string;
  osVersion?: string;
  deviceMake?: string;
  deviceModel?: string;
}

/** 页面采集到的 SABR 会话配置，用于后台 googlevideo SabrStream 无感下载 */
export interface PageSabrConfig {
  videoId: string;
  serverAbrStreamingUrl: string;
  videoPlaybackUstreamerConfig: string;
  formats: RawSabrFormat[];
  clientInfo: PageSabrClientInfo;
  /** 是否已捕获到由页面播放器解算好的 n 参数（或原始 URL 本身不含 n） */
  hasSolvedN: boolean;
  /** 拦截到的真实播放器 VideoPlaybackAbrRequest protobuf（base64），内含已生效的 poToken / clientInfo */
  capturedBodyBase64?: string;
  isPostLiveDvr?: boolean;
}

/** 在页面上下文请求 Innertube 播放流（同源请求可拿到直链） */
export interface PageInnertubeStreamsParams {
  videoId: string;
  visitorData?: string;
}

export interface PageBuiltinAvailability {
  status: 'ready' | 'needs-setup' | 'unavailable';
  detail?: string;
}

export function isPageRequestMessage(data: unknown): data is PageRequestMessage {
  if (!data || typeof data !== 'object') return false;
  const value = data as Record<string, unknown>;
  return (
    value.source === PAGE_REQUEST_SOURCE &&
    value.v === PAGE_PROTOCOL_VERSION &&
    value.type === 'rpc' &&
    typeof value.id === 'string' &&
    typeof value.method === 'string'
  );
}

export function isPageResponseMessage(data: unknown): data is PageResponseMessage {
  if (!data || typeof data !== 'object') return false;
  const value = data as Record<string, unknown>;
  return (
    value.source === PAGE_RESPONSE_SOURCE &&
    value.v === PAGE_PROTOCOL_VERSION &&
    value.type === 'rpc-result' &&
    typeof value.id === 'string' &&
    typeof value.ok === 'boolean'
  );
}

export class PageRpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PageRpcError';
  }
}

/** ISOLATED 侧 RPC 客户端：postMessage + 超时 + 单飞 id。 */
export class PageRpcClient {
  private sequence = 0;
  private readonly pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: number }
  >();
  private readonly listener: (event: MessageEvent) => void;

  constructor(private readonly timeoutMs = 25_000) {
    this.listener = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as unknown;
      if (!isPageResponseMessage(data)) return;
      const entry = this.pending.get(data.id);
      if (!entry) return;
      this.pending.delete(data.id);
      clearTimeout(entry.timer);
      if (data.ok) entry.resolve(data.result);
      else entry.reject(new PageRpcError(data.error || '页面脚本返回错误'));
    };
    window.addEventListener('message', this.listener);
  }

  call<T>(method: PageMethod, params?: unknown, timeoutMs = this.timeoutMs): Promise<T> {
    const id = `rpc-${Date.now()}-${(this.sequence += 1)}`;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new PageRpcError('页面脚本响应超时'));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      const message: PageRequestMessage = {
        source: PAGE_REQUEST_SOURCE,
        v: PAGE_PROTOCOL_VERSION,
        type: 'rpc',
        id,
        method,
        ...(params === undefined ? {} : { params }),
      };
      window.postMessage(message, '*');
    });
  }

  dispose(): void {
    window.removeEventListener('message', this.listener);
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new PageRpcError('页面脚本已卸载'));
    }
    this.pending.clear();
  }
}

/** ---------------- content ↔ background ---------------- */

export type RemoteEngineId = Exclude<TranslationEngineId, 'chrome-builtin'>;

export interface TranslateMessage {
  type: 'subjump:translate';
  engine: RemoteEngineId;
  texts: string[];
  source: string;
  target: string;
}

export type BackgroundRequest =
  | TranslateMessage
  | { type: 'subjump:open-options' }
  | { type: 'subjump:open-library'; videoId?: string }
  | { type: 'subjump:offline-check'; id: string }
  | { type: 'subjump:dict-lookup'; word: string }
  | { type: 'subjump:dict-phrases' }
  | { type: 'subjump:speak'; text: string; rate?: number }
  | { type: 'subjump:speak-stop' };

export type BackgroundResponse =
  | {
      ok: true;
      texts: string[];
      exists?: boolean;
      dict?: DictLookupResult;
      phrases?: string[];
    }
  | { ok: false; error: string; code?: 'permission' | 'rate-limit' | 'config' | 'network' };

export const OFFLINE_DOWNLOAD_PORT = 'subjump:offline-download' as const;

export interface OfflinePortStartMeta {
  id: string;
  site: OfflineSite;
  videoId: string;
  cid?: string;
  url: string;
  title: string;
  duration: number;
  trackLabel?: string;
  language?: string;
  cues: Cue[];
  mediaType: 'muxed' | 'dash';
  videoMime: string;
  audioMime?: string;
  videoHeight?: number;
  thumbDataUrl?: string;
}

export interface OfflineSabrPlan {
  videoId: string;
  serverAbrStreamingUrl: string;
  videoPlaybackUstreamerConfig: string;
  formats: RawSabrFormat[];
  clientInfo: PageSabrClientInfo;
  poTokens: string[];
  capturedBodyBase64?: string;
  targetHeight?: number;
  isPostLiveDvr?: boolean;
}

export type OfflinePortClientMessage =
  | { type: 'start'; meta: OfflinePortStartMeta }
  | {
      type: 'fetch-and-save';
      meta: OfflinePortStartMeta;
      plan: {
        videoUrl: string;
        audioUrl?: string;
        videoLength?: number;
        audioLength?: number;
        useQueryRange: boolean;
      };
    }
  | {
      type: 'fetch-and-save-sabr';
      meta: OfflinePortStartMeta;
      plan: OfflineSabrPlan;
    }
  | { type: 'chunk'; kind: 'video' | 'audio'; index: number; dataBase64: string }
  | {
      type: 'finish';
      videoBytes: number;
      videoChunks: number;
      audioBytes?: number;
      audioChunks?: number;
    }
  | { type: 'abort' };

export type OfflinePortServerMessage =
  | { type: 'ready' }
  | { type: 'ack'; key: string }
  | { type: 'progress'; progress: number; loadedBytes: number; totalBytes: number; statusText: string }
  | { type: 'done'; id: string; totalBytes: number; videoHeight?: number }
  | { type: 'aborted' }
  | { type: 'error'; error: string };

/** ---------------- popup ↔ content ---------------- */

export type ContentCommand =
  | 'toggle-overlay'
  | 'toggle-sidebar'
  | 'toggle-autopause'
  | 'toggle-autoskip-ads'
  | 'toggle-translation'
  | 'download-subtitles'
  | 'download-video'
  | 'get-status';

export interface ContentCommandMessage {
  type: 'subjump:command';
  command: ContentCommand;
}

export interface ContentStatus {
  ready: boolean;
  site: 'youtube' | null;
  title: string;
  cueCount: number;
  overlayVisible: boolean;
  sidebarVisible: boolean;
  autoPauseEnabled: boolean;
  autoSkipAds: boolean;
  translationEnabled: boolean;
  offlineSaved: boolean;
  videoDownloading: boolean;
  videoDownloadProgress: number;
}

export function isContentCommand(data: unknown): data is ContentCommandMessage {
  if (!data || typeof data !== 'object') return false;
  const value = data as Record<string, unknown>;
  return value.type === 'subjump:command' && typeof value.command === 'string';
}
