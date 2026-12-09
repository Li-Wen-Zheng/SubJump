import {
  downloadQualityTargetHeight,
  qualityMatchScore,
  type Cue,
  type DownloadQuality,
  type Site,
} from '@subjump/core';
import { browser } from 'wxt/browser';
import {
  OFFLINE_DOWNLOAD_PORT,
  type OfflinePortClientMessage,
  type OfflinePortServerMessage,
  type OfflinePortStartMeta,
  type OfflineSabrPlan,
  type PagePoTokenEntry,
  type PagePoTokenParams,
  type PagePoTokenResult,
  type PageSabrConfig,
  type PageYouTubeStreams,
  type StreamCandidate,
  type PageRpcClient,
} from '@/shared/protocol';
import {
  arrayBufferToBase64,
  formatBytes,
  offlineVideoId,
} from '@/storage/offline-videos';

export interface VideoDownloadProgress {
  progress: number;
  loadedBytes: number;
  totalBytes: number;
  statusText: string;
}

export interface DownloadVideoParams {
  site: Site;
  videoId: string;
  url: string;
  title: string;
  duration: number;
  trackLabel?: string;
  language?: string;
  cues: Cue[];
  videoElement: HTMLVideoElement | null;
  rpc: PageRpcClient;
  quality?: DownloadQuality;
  signal?: AbortSignal;
  onProgress?: (info: VideoDownloadProgress) => void;
}

const IPC_CHUNK_BYTES = 512 * 1024;
const HTTP_RANGE_BYTES = 1024 * 1024;

function abortError(): DOMException {
  return new DOMException('已取消下载', 'AbortError');
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      window.clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function captureThumbnailDataUrl(video: HTMLVideoElement | null): string | undefined {
  if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return undefined;
  try {
    const width = 320;
    const height = Math.max(90, Math.round((video.videoHeight / video.videoWidth) * width));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(video, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}

class OfflinePortWriter {
  private readonly port: ReturnType<typeof browser.runtime.connect>;
  private pendingReady: { resolve: () => void; reject: (err: Error) => void } | null = null;
  private pendingAck: { resolve: () => void; reject: (err: Error) => void } | null = null;
  private pendingDone: {
    resolve: (res: { id: string; totalBytes: number; videoHeight?: number }) => void;
    reject: (err: Error) => void;
  } | null = null;
  private onProgressCb?: (info: VideoDownloadProgress) => void;
  private closed = false;

  constructor(onProgress?: (info: VideoDownloadProgress) => void) {
    this.onProgressCb = onProgress;
    this.port = browser.runtime.connect({ name: OFFLINE_DOWNLOAD_PORT });
    this.port.onMessage.addListener((raw) => {
      const msg = raw as OfflinePortServerMessage | undefined;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') {
        this.pendingReady?.resolve();
        this.pendingReady = null;
      } else if (msg.type === 'ack') {
        this.pendingAck?.resolve();
        this.pendingAck = null;
      } else if (msg.type === 'progress') {
        this.onProgressCb?.({
          progress: msg.progress,
          loadedBytes: msg.loadedBytes,
          totalBytes: msg.totalBytes,
          statusText: msg.statusText,
        });
      } else if (msg.type === 'done') {
        this.pendingDone?.resolve({
          id: msg.id,
          totalBytes: msg.totalBytes,
          ...(msg.videoHeight ? { videoHeight: msg.videoHeight } : {}),
        });
        this.pendingDone = null;
      } else if (msg.type === 'error') {
        const err = new Error(msg.error || '离线写入失败');
        this.rejectAll(err);
      }
    });
    this.port.onDisconnect.addListener(() => {
      this.closed = true;
      this.rejectAll(new Error('扩展后台连接已断开'));
    });
  }

  private rejectAll(err: Error): void {
    this.pendingReady?.reject(err);
    this.pendingReady = null;
    this.pendingAck?.reject(err);
    this.pendingAck = null;
    this.pendingDone?.reject(err);
    this.pendingDone = null;
  }

  private send(msg: OfflinePortClientMessage): void {
    if (this.closed) throw new Error('下载通道已关闭');
    this.port.postMessage(msg);
  }

  start(meta: OfflinePortStartMeta): Promise<void> {
    return new Promise((resolve, reject) => {
      this.pendingReady = { resolve, reject };
      this.send({ type: 'start', meta });
    });
  }

  fetchAndSave(
    meta: OfflinePortStartMeta,
    plan: {
      videoUrl: string;
      audioUrl?: string;
      videoLength?: number;
      audioLength?: number;
      useQueryRange: boolean;
    },
  ): Promise<{ id: string; totalBytes: number; videoHeight?: number }> {
    return new Promise((resolve, reject) => {
      this.pendingDone = { resolve, reject };
      this.send({ type: 'fetch-and-save', meta, plan });
    });
  }

  fetchAndSaveSabr(
    meta: OfflinePortStartMeta,
    plan: OfflineSabrPlan,
  ): Promise<{ id: string; totalBytes: number; videoHeight?: number }> {
    return new Promise((resolve, reject) => {
      this.pendingDone = { resolve, reject };
      this.send({ type: 'fetch-and-save-sabr', meta, plan });
    });
  }

  writeChunk(kind: 'video' | 'audio', index: number, buffer: ArrayBuffer): Promise<void> {
    return new Promise((resolve, reject) => {
      this.pendingAck = { resolve, reject };
      this.send({
        type: 'chunk',
        kind,
        index,
        dataBase64: arrayBufferToBase64(buffer),
      });
    });
  }

  finish(stats: {
    videoBytes: number;
    videoChunks: number;
    audioBytes?: number;
    audioChunks?: number;
  }): Promise<{ id: string; totalBytes: number }> {
    return new Promise((resolve, reject) => {
      this.pendingDone = { resolve, reject };
      this.send({ type: 'finish', ...stats });
    });
  }

  abort(): void {
    try {
      if (!this.closed) this.port.postMessage({ type: 'abort' } satisfies OfflinePortClientMessage);
    } catch {
      // ignore
    }
    // 主动断开不会触发本端 onDisconnect，必须立即 reject 挂起的 Promise 防止取消下载永久挂起
    this.rejectAll(abortError());
    this.close();
  }

  close(): void {
    this.closed = true;
    try {
      this.port.disconnect();
    } catch {
      // ignore
    }
  }
}

class ChunkAccumulator {
  private readonly stage = new Uint8Array(IPC_CHUNK_BYTES);
  private filled = 0;
  chunkCount = 0;
  totalBytes = 0;

  constructor(
    private readonly kind: 'video' | 'audio',
    private readonly writer: OfflinePortWriter,
    private readonly signal?: AbortSignal,
  ) {}

  async push(chunk: Uint8Array): Promise<void> {
    if (chunk.byteLength === 0) return;
    this.totalBytes += chunk.byteLength;

    let offset = 0;
    while (offset < chunk.byteLength) {
      const take = Math.min(IPC_CHUNK_BYTES - this.filled, chunk.byteLength - offset);
      this.stage.set(chunk.subarray(offset, offset + take), this.filled);
      this.filled += take;
      offset += take;
      if (this.filled === IPC_CHUNK_BYTES) {
        throwIfAborted(this.signal);
        const copy = this.stage.slice(0, IPC_CHUNK_BYTES);
        this.filled = 0;
        await this.writer.writeChunk(this.kind, this.chunkCount, copy.buffer);
        this.chunkCount += 1;
      }
    }
  }

  async flush(): Promise<void> {
    if (this.filled === 0) return;
    throwIfAborted(this.signal);
    const copy = this.stage.slice(0, this.filled);
    this.filled = 0;
    await this.writer.writeChunk(this.kind, this.chunkCount, copy.buffer);
    this.chunkCount += 1;
  }
}

async function fetchStreamWithChunks(params: {
  url: string;
  contentLength?: number;
  useQueryRange: boolean;
  credentials: RequestCredentials;
  accumulator: ChunkAccumulator;
  signal?: AbortSignal;
  onBytes: (deltaBytes: number, knownTotal?: number) => void;
}): Promise<void> {
  const { url, contentLength, useQueryRange, credentials, accumulator, signal, onBytes } = params;

  if (useQueryRange && contentLength && contentLength > 0) {
    let offset = 0;
    while (offset < contentLength) {
      throwIfAborted(signal);
      const end = Math.min(offset + HTTP_RANGE_BYTES - 1, contentLength - 1);
      const chunkUrl = new URL(url);
      chunkUrl.searchParams.set('range', `${offset}-${end}`);

      let response: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        throwIfAborted(signal);
        try {
          response = await fetch(chunkUrl.toString(), { credentials, signal });
          if (response.ok) break;
        } catch (err) {
          if ((err as Error).name === 'AbortError') throw err;
        }
        await abortableSleep(350 * (attempt + 1), signal);
      }
      if (!response || !response.ok) {
        throw new Error(`媒体分片下载失败（HTTP ${response?.status ?? 'network'}）`);
      }
      const ctype = response.headers.get('content-type') || '';
      if (ctype.includes('yt-ump')) {
        throw new Error('命中 YouTube UMP 分片流，请切换备选流');
      }

      const buf = new Uint8Array(await response.arrayBuffer());
      if (buf.byteLength === 0) break;
      await accumulator.push(buf);
      offset += buf.byteLength;
      onBytes(buf.byteLength, contentLength);
    }
    await accumulator.flush();
    return;
  }

  const response = await fetch(url, { credentials, signal });
  if (!response.ok) {
    throw new Error(`媒体下载失败（HTTP ${response.status}）`);
  }
  const ctype = response.headers.get('content-type') || '';
  if (ctype.includes('yt-ump')) {
    throw new Error('命中 YouTube UMP 分片流，请切换备选流');
  }
  const headerLen = Number(response.headers.get('content-length') || '0');
  const knownTotal = headerLen > 0 ? headerLen : contentLength;

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    await accumulator.push(buf);
    await accumulator.flush();
    onBytes(buf.byteLength, knownTotal ?? buf.byteLength);
    return;
  }

  const reader = response.body.getReader();
  try {
    while (true) {
      throwIfAborted(signal);
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        await accumulator.push(value);
        onBytes(value.byteLength, knownTotal);
      }
    }
  } finally {
    reader.releaseLock();
  }
  await accumulator.flush();
}

function rankYouTubeMuxed(candidates: StreamCandidate[]): StreamCandidate[] {
  return [...candidates].sort((a, b) => {
    const aMp4 = a.mime.includes('mp4') ? 1 : 0;
    const bMp4 = b.mime.includes('mp4') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    const ah = a.height ?? 360;
    const bh = b.height ?? 360;
    const aFit = ah <= 720 ? 1 : 0;
    const bFit = bh <= 720 ? 1 : 0;
    if (aFit !== bFit) return bFit - aFit;
    return bh - ah;
  });
}

function rankYouTubeAdaptive(
  videos: StreamCandidate[],
  audios: StreamCandidate[],
  targetHeight?: number,
): Array<{ video: StreamCandidate; audio: StreamCandidate }> {
  if (videos.length === 0 || audios.length === 0) return [];
  const sortedVideo = [...videos].sort((a, b) => {
    const aMp4 = a.mime.includes('mp4') ? 1 : 0;
    const bMp4 = b.mime.includes('mp4') ? 1 : 0;
    const ah = a.height ?? 480;
    const bh = b.height ?? 480;
    if (targetHeight) {
      const distance = qualityMatchScore(ah, targetHeight) - qualityMatchScore(bh, targetHeight);
      if (distance !== 0) return distance;
      return bMp4 - aMp4;
    }
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    const aFit = ah <= 720 ? 1 : 0;
    const bFit = bh <= 720 ? 1 : 0;
    if (aFit !== bFit) return bFit - aFit;
    if (aFit === 1 && ah !== bh) return bh - ah;
    return ah - bh;
  });
  const sortedAudio = [...audios].sort((a, b) => {
    const aMp4 = a.mime.includes('mp4') ? 1 : 0;
    const bMp4 = b.mime.includes('mp4') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    return (a.contentLength ?? 0) - (b.contentLength ?? 0);
  });
  const audioByClient = new Map<string, StreamCandidate[]>();
  for (const audio of sortedAudio) {
    const key = audio.sourceClient ?? '';
    const list = audioByClient.get(key) ?? [];
    list.push(audio);
    audioByClient.set(key, list);
  }
  const out: Array<{ video: StreamCandidate; audio: StreamCandidate }> = [];
  const seenHeights = new Set<number>();
  const bestAudio = sortedAudio[0]!;
  for (const video of sortedVideo) {
    const height = video.height ?? 0;
    if (seenHeights.has(height)) continue;
    seenHeights.add(height);
    const sameClient = video.sourceClient
      ? audioByClient.get(video.sourceClient)?.[0]
      : undefined;
    out.push({ video, audio: sameClient ?? bestAudio });
    if (out.length >= 5) break;
  }
  return out;
}

async function probeUrlReadable(url: string, signal?: AbortSignal): Promise<boolean> {
  const controller = new AbortController();
  const onAbort = (): void => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    if (signal?.aborted) return false;
    const testUrl = new URL(url);
    if (testUrl.hostname.includes('googlevideo.com')) {
      testUrl.searchParams.set('range', '0-1023');
    }
    // 不加自定义 Range 请求头，避免触发 CDN CORS 预检失败
    const res = await fetch(testUrl.toString(), {
      credentials: 'omit',
      signal: controller.signal,
    });
    const ctype = res.headers.get('content-type') || '';
    await res.body?.cancel().catch(() => {});
    if (!res.ok || ctype.includes('yt-ump') || ctype.includes('text/html')) return false;
    return true;
  } catch {
    return false;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

async function resolveYouTubeStreams(
  videoId: string,
  rpc: PageRpcClient,
  visitorData?: string,
): Promise<{ innertube: PageYouTubeStreams | null; page: PageYouTubeStreams }> {
  const [innertubeRes, page] = await Promise.all([
    rpc
      .call<PageYouTubeStreams>(
        'player.innertubeStreams',
        {
          videoId,
          ...(visitorData ? { visitorData } : {}),
        },
        20_000,
      )
      .catch((): PageYouTubeStreams | null => null),
    rpc.call<PageYouTubeStreams>('player.streams').catch(
      (): PageYouTubeStreams => ({
        videoId,
        muxed: [],
        adaptiveVideo: [],
        adaptiveAudio: [],
      }),
    ),
  ]);

  return { innertube: innertubeRes, page };
}

interface ResolvedMediaPlan {
  mediaType: 'muxed' | 'dash';
  videoUrl: string;
  videoMime: string;
  videoHeight?: number;
  videoLength?: number;
  audioUrl?: string;
  audioMime?: string;
  audioLength?: number;
  useQueryRange: boolean;
  credentials: RequestCredentials;
  videoSourceClient?: string;
  audioSourceClient?: string;
}

// WebPO 系客户端的 GVS 请求需要 pot 参数（Web 播放器本身也属于 WEB）
const WEB_PO_TOKEN_CLIENTS = new Set([
  'MWEB',
  'WEB',
  'WEB_SAFARI',
  'WEB_EMBEDDED_PLAYER',
  'WEB_MUSIC',
  'WEB_CREATOR',
  'TVHTML5',
  'TVHTML5_SIMPLY',
]);

function withPoToken(url: string, poToken?: string, sourceClient?: string): string {
  if (!poToken) return url;
  if (sourceClient && !WEB_PO_TOKEN_CLIENTS.has(sourceClient)) return url;
  if (/[?&]pot=/.test(url)) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}pot=${encodeURIComponent(poToken)}`;
}

async function fetchPagePoTokens(
  rpc: PageRpcClient,
  videoId: string,
  signal?: AbortSignal,
): Promise<PagePoTokenResult | null> {
  throwIfAborted(signal);
  try {
    return await rpc.call<PagePoTokenResult>(
      'player.poToken',
      { videoId } satisfies PagePoTokenParams,
      15_000,
    );
  } catch {
    return null;
  }
}

function planSourceClient(plan: ResolvedMediaPlan): string | undefined {
  return plan.videoSourceClient ?? plan.audioSourceClient;
}

function planNeedsPoToken(plan: ResolvedMediaPlan): boolean {
  const client = planSourceClient(plan);
  return Boolean(client && WEB_PO_TOKEN_CLIENTS.has(client));
}

/** 用一个小的 range 请求探测哪一份 Token 对当前网络/会话有效 */
async function selectWorkingPoToken(
  plans: ResolvedMediaPlan[],
  tokens: PagePoTokenEntry[],
  signal?: AbortSignal,
): Promise<PagePoTokenEntry | null> {
  if (tokens.length === 0) return null;

  const clientPriority: Record<string, number> = {
    MWEB: 0,
    WEB_EMBEDDED_PLAYER: 1,
    WEB_SAFARI: 2,
    WEB: 3,
    TVHTML5: 4,
    TVHTML5_SIMPLY: 5,
  };
  const probePlans = plans
    .filter(
      (plan) =>
        planNeedsPoToken(plan) &&
        !plan.videoUrl.includes('sabr=1') &&
        !plan.videoUrl.includes('yt-ump'),
    )
    .sort((a, b) => {
      const aMuxed = a.mediaType === 'muxed' ? 0 : 1;
      const bMuxed = b.mediaType === 'muxed' ? 0 : 1;
      if (aMuxed !== bMuxed) return aMuxed - bMuxed;
      const aClient = clientPriority[planSourceClient(a) ?? ''] ?? 9;
      const bClient = clientPriority[planSourceClient(b) ?? ''] ?? 9;
      return aClient - bClient;
    })
    .slice(0, 3);
  if (probePlans.length === 0) return null;

  for (const entry of tokens) {
    for (const plan of probePlans) {
      throwIfAborted(signal);
      const url = withPoToken(plan.videoUrl, entry.token, planSourceClient(plan));
      if (await probeUrlReadable(url, signal)) return entry;
    }
  }
  return null;
}

function applyPoToken(
  plan: ResolvedMediaPlan,
  token?: PagePoTokenEntry | null,
): ResolvedMediaPlan {
  if (!token) return plan;
  return {
    ...plan,
    videoUrl: withPoToken(plan.videoUrl, token.token, plan.videoSourceClient),
    ...(plan.audioUrl
      ? { audioUrl: withPoToken(plan.audioUrl, token.token, plan.audioSourceClient) }
      : {}),
  };
}

async function fetchPageSabrConfig(
  rpc: PageRpcClient,
  signal?: AbortSignal,
): Promise<PageSabrConfig | null> {
  throwIfAborted(signal);
  try {
    return await rpc.call<PageSabrConfig | null>('player.sabrConfig', undefined, 10_000);
  } catch {
    return null;
  }
}

function buildPlansFromStreams(
  streams: PageYouTubeStreams | null,
  targetHeight?: number,
): ResolvedMediaPlan[] {
  if (!streams) return [];
  const plans: ResolvedMediaPlan[] = [];
  for (const muxed of rankYouTubeMuxed(streams.muxed)) {
    plans.push({
      mediaType: 'muxed',
      videoUrl: muxed.url,
      videoMime: muxed.mime || 'video/mp4',
      ...(muxed.height ? { videoHeight: muxed.height } : {}),
      ...(muxed.contentLength ? { videoLength: muxed.contentLength } : {}),
      useQueryRange: true,
      credentials: 'omit',
      videoSourceClient: muxed.sourceClient ?? 'WEB',
    });
  }
  for (const adaptive of rankYouTubeAdaptive(
    streams.adaptiveVideo,
    streams.adaptiveAudio,
    targetHeight,
  )) {
    plans.push({
      mediaType: 'dash',
      videoUrl: adaptive.video.url,
      videoMime: adaptive.video.mime || 'video/mp4',
      ...(adaptive.video.height ? { videoHeight: adaptive.video.height } : {}),
      ...(adaptive.video.contentLength ? { videoLength: adaptive.video.contentLength } : {}),
      audioUrl: adaptive.audio.url,
      audioMime: adaptive.audio.mime || 'audio/mp4',
      ...(adaptive.audio.contentLength ? { audioLength: adaptive.audio.contentLength } : {}),
      useQueryRange: true,
      credentials: 'omit',
      videoSourceClient: adaptive.video.sourceClient ?? 'WEB',
      audioSourceClient: adaptive.audio.sourceClient ?? 'WEB',
    });
  }
  plans.sort((a, b) => planQualityScore(a, targetHeight) - planQualityScore(b, targetHeight));
  return plans;
}

async function resolveYouTubePlanGroups(
  params: DownloadVideoParams,
  visitorData?: string,
): Promise<{ innertubePlans: ResolvedMediaPlan[]; pagePlans: ResolvedMediaPlan[] }> {
  const { videoId, rpc } = params;
  const { innertube, page } = await resolveYouTubeStreams(videoId, rpc, visitorData);
  const targetHeight =
    params.quality === undefined ? undefined : downloadQualityTargetHeight(params.quality);
  return {
    innertubePlans: buildPlansFromStreams(innertube, targetHeight),
    pagePlans: buildPlansFromStreams(page, targetHeight),
  };
}

/**
 * 自动模式：720p mp4 优先，其次 1080p / 480p / 360p，同档优先 muxed（少一次合并）。
 * 指定分辨率：按目标高度匹配，mp4 略优先。
 */
function planQualityScore(plan: ResolvedMediaPlan, targetHeight?: number): number {
  const height = plan.videoHeight ?? 0;
  const mp4 = plan.videoMime.includes('mp4') ? 0 : 1;
  const muxed = plan.mediaType === 'muxed' ? 0 : 1;
  if (targetHeight) {
    return qualityMatchScore(height, targetHeight) + (mp4 ? 40 : 0) + (muxed ? 5 : 0);
  }
  const tier =
    height === 720 ? 0 : height === 1080 ? 1 : height === 480 ? 2 : height === 360 ? 3 : 4;
  return mp4 * 100 + tier * 10 + muxed;
}

async function executeSabrViaBackground(
  meta: OfflinePortStartMeta,
  plan: OfflineSabrPlan,
  signal?: AbortSignal,
  onProgress?: (info: VideoDownloadProgress) => void,
): Promise<{ id: string; totalBytes: number; videoHeight?: number }> {
  throwIfAborted(signal);
  const writer = new OfflinePortWriter(onProgress);
  const onAbort = (): void => writer.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const result = await writer.fetchAndSaveSabr(meta, plan);
    writer.close();
    return result;
  } catch (err) {
    writer.abort();
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

async function executePlanViaBackground(
  meta: OfflinePortStartMeta,
  plan: ResolvedMediaPlan,
  signal?: AbortSignal,
  onProgress?: (info: VideoDownloadProgress) => void,
): Promise<{ id: string; totalBytes: number; videoHeight?: number }> {
  throwIfAborted(signal);
  const writer = new OfflinePortWriter(onProgress);
  const onAbort = (): void => writer.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const result = await writer.fetchAndSave(meta, {
      videoUrl: plan.videoUrl,
      ...(plan.audioUrl ? { audioUrl: plan.audioUrl } : {}),
      ...(plan.videoLength ? { videoLength: plan.videoLength } : {}),
      ...(plan.audioLength ? { audioLength: plan.audioLength } : {}),
      useQueryRange: plan.useQueryRange,
    });
    writer.close();
    return result;
  } catch (err) {
    writer.abort();
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

async function executePlanViaContentScript(
  meta: OfflinePortStartMeta,
  plan: ResolvedMediaPlan,
  signal?: AbortSignal,
  onProgress?: (info: VideoDownloadProgress) => void,
): Promise<{ id: string; totalBytes: number }> {
  throwIfAborted(signal);
  const writer = new OfflinePortWriter(onProgress);
  const onAbort = (): void => writer.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    await writer.start(meta);

    let loadedBytes = 0;
    let estimatedTotal = (plan.videoLength ?? 0) + (plan.audioLength ?? 0);

    const report = (delta: number, streamKnownTotal?: number): void => {
      loadedBytes += delta;
      if (estimatedTotal === 0 && streamKnownTotal && streamKnownTotal > 0) {
        estimatedTotal = streamKnownTotal;
      }
      const total = Math.max(estimatedTotal, loadedBytes);
      const progress = total > 0 ? Math.min(0.98, loadedBytes / total) : 0.25;
      onProgress?.({
        progress,
        loadedBytes,
        totalBytes: total,
        statusText:
          total > 0
            ? `下载中 ${Math.round(progress * 100)}% (${formatBytes(loadedBytes)})`
            : `已下载 ${formatBytes(loadedBytes)}`,
      });
    };

    const videoAcc = new ChunkAccumulator('video', writer, signal);
    await fetchStreamWithChunks({
      url: plan.videoUrl,
      ...(plan.videoLength ? { contentLength: plan.videoLength } : {}),
      useQueryRange: plan.useQueryRange,
      credentials: plan.credentials,
      accumulator: videoAcc,
      signal,
      onBytes: report,
    });

    let audioAcc: ChunkAccumulator | null = null;
    if (plan.mediaType === 'dash' && plan.audioUrl) {
      audioAcc = new ChunkAccumulator('audio', writer, signal);
      await fetchStreamWithChunks({
        url: plan.audioUrl,
        ...(plan.audioLength ? { contentLength: plan.audioLength } : {}),
        useQueryRange: plan.useQueryRange,
        credentials: plan.credentials,
        accumulator: audioAcc,
        signal,
        onBytes: report,
      });
    }

    onProgress?.({
      progress: 0.99,
      loadedBytes,
      totalBytes: loadedBytes,
      statusText: '写入本地存储…',
    });

    const result = await writer.finish({
      videoBytes: videoAcc.totalBytes,
      videoChunks: videoAcc.chunkCount,
      ...(audioAcc
        ? { audioBytes: audioAcc.totalBytes, audioChunks: audioAcc.chunkCount }
        : {}),
    });
    writer.close();
    return result;
  } catch (err) {
    writer.abort();
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function downloadVideoToOffline(
  params: DownloadVideoParams,
): Promise<{ id: string; totalBytes: number; videoHeight?: number }> {
  const {
    site,
    videoId,
    url,
    title,
    duration,
    trackLabel,
    language,
    cues,
    videoElement,
    rpc,
    signal,
    onProgress,
  } = params;

  throwIfAborted(signal);
  onProgress?.({ progress: 0, loadedBytes: 0, totalBytes: 0, statusText: '解析视频流…' });

  const id = offlineVideoId(site, videoId);
  const thumbDataUrl = captureThumbnailDataUrl(videoElement);

  const buildMeta = (plan: ResolvedMediaPlan): OfflinePortStartMeta => ({
    id,
    site,
    videoId,
    url,
    title,
    duration,
    ...(trackLabel ? { trackLabel } : {}),
    ...(language ? { language } : {}),
    cues,
    mediaType: plan.mediaType,
    videoMime: plan.videoMime,
    ...(plan.audioMime ? { audioMime: plan.audioMime } : {}),
    ...(plan.videoHeight ? { videoHeight: plan.videoHeight } : {}),
    ...(thumbDataUrl ? { thumbDataUrl } : {}),
  });

  onProgress?.({ progress: 0.02, loadedBytes: 0, totalBytes: 0, statusText: '获取播放凭证…' });
  const tokenResult = await fetchPagePoTokens(rpc, videoId, signal);
  throwIfAborted(signal);
  const tokens = tokenResult?.tokens ?? [];

  const [{ innertubePlans, pagePlans }, sabrConfig] = await Promise.all([
    resolveYouTubePlanGroups(params, tokenResult?.visitorData),
    fetchPageSabrConfig(rpc, signal),
  ]);
  throwIfAborted(signal);

  const targetHeight =
    params.quality === undefined ? undefined : downloadQualityTargetHeight(params.quality);
  const allDirectPlans = [...innertubePlans, ...pagePlans];

  if (allDirectPlans.length === 0 && !sabrConfig) {
    throw new Error(
      tokens.length === 0
        ? '未能获取 YouTube 视频流地址，且页面无法生成 PO Token'
        : '未能获取 YouTube 视频流地址（请刷新页面或先播放视频 1 秒后再试）',
    );
  }

  const tokenState: { working: PagePoTokenEntry | null } = { working: null };
  const ensureWorkingToken = async (plans: ResolvedMediaPlan[]): Promise<PagePoTokenEntry | null> => {
    if (tokenState.working) return tokenState.working;
    if (!plans.some(planNeedsPoToken) || tokens.length === 0) return null;
    onProgress?.({ progress: 0.03, loadedBytes: 0, totalBytes: 0, statusText: '校验播放凭证…' });
    tokenState.working = await selectWorkingPoToken(plans, tokens, signal);
    throwIfAborted(signal);
    return tokenState.working;
  };

  let lastError: Error | null = null;
  let attempted = 0;

  const tryDirectPlans = async (
    plans: ResolvedMediaPlan[],
  ): Promise<{ id: string; totalBytes: number; videoHeight?: number } | null> => {
    if (plans.length === 0) return null;
    const token = await ensureWorkingToken(plans);
    for (const plan of plans) {
      throwIfAborted(signal);
      const effective = applyPoToken(plan, token);
      const meta = buildMeta(effective);
      attempted += 1;
      try {
        const result = await executePlanViaBackground(meta, effective, signal, onProgress);
        return {
          ...result,
          ...(effective.videoHeight ? { videoHeight: effective.videoHeight } : {}),
        };
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastError = err as Error;
        try {
          if (await probeUrlReadable(effective.videoUrl, signal)) {
            const result = await executePlanViaContentScript(meta, effective, signal, onProgress);
            return {
              ...result,
              ...(effective.videoHeight ? { videoHeight: effective.videoHeight } : {}),
            };
          }
        } catch (csErr) {
          if ((csErr as Error).name === 'AbortError') throw csErr;
          lastError = csErr as Error;
        }
      }
    }
    return null;
  };

  // 1. 优先尝试无 Cookie Innertube 直链（VISIONOS / IOS_PRODUCER，干净网络下速度最快）
  const directInnertubeResult = await tryDirectPlans(innertubePlans);
  if (directInnertubeResult) return directInnertubeResult;

  // 2. 回退到后台 SABR/UMP 流下载（支持风控代理 IP、登录态、多分辨率与 SABR-only 视频）
  let sabrNeedsPlayback = false;
  let sabrAttempted = false;
  if (sabrConfig) {
    if (sabrConfig.hasSolvedN) {
      sabrAttempted = true;
      attempted += 1;
      onProgress?.({ progress: 0.04, loadedBytes: 0, totalBytes: 0, statusText: '建立 SABR 下载流…' });
      const sabrMeta: OfflinePortStartMeta = {
        id,
        site,
        videoId,
        url,
        title,
        duration,
        ...(trackLabel ? { trackLabel } : {}),
        ...(language ? { language } : {}),
        cues,
        mediaType: 'dash',
        videoMime: 'video/mp4',
        audioMime: 'audio/mp4',
        ...(thumbDataUrl ? { thumbDataUrl } : {}),
      };
      const sabrPlan: OfflineSabrPlan = {
        videoId: sabrConfig.videoId,
        serverAbrStreamingUrl: sabrConfig.serverAbrStreamingUrl,
        videoPlaybackUstreamerConfig: sabrConfig.videoPlaybackUstreamerConfig,
        formats: sabrConfig.formats,
        clientInfo: sabrConfig.clientInfo,
        poTokens: tokens.map((entry) => entry.token),
        ...(sabrConfig.capturedBodyBase64
          ? { capturedBodyBase64: sabrConfig.capturedBodyBase64 }
          : {}),
        ...(targetHeight ? { targetHeight } : {}),
        ...(sabrConfig.isPostLiveDvr ? { isPostLiveDvr: true } : {}),
      };
      try {
        return await executeSabrViaBackground(sabrMeta, sabrPlan, signal, onProgress);
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastError = err as Error;
      }
    } else {
      sabrNeedsPlayback = true;
    }
  }

  // 3. 最后尝试页面自身直链候选（含 hook 到的非 SABR 流）
  const directPageResult = await tryDirectPlans(pagePlans);
  if (directPageResult) return directPageResult;

  if (sabrNeedsPlayback) {
    throw new Error('请先点击播放视频 1 秒后再点击下载（当前网络需通过页面播放器完成鉴权）');
  }

  const tokenDetail =
    tokens.length === 0
      ? '未生成 PO Token'
      : tokenState.working
        ? `PO Token 有效（${tokenState.working.binding} 绑定）`
        : sabrAttempted
          ? '已尝试 SABR 流'
          : 'PO Token 校验失败';
  const detail = `已尝试 ${attempted} 个流，${tokenDetail}`;
  throw lastError
    ? new Error(`${lastError.message}（${detail}）`)
    : new Error(`YouTube 视频流下载失败（${detail}）`);
}
