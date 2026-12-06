import { extractWbiKeys, wbiSignedUrl, type Cue, type Site, type WbiKeys } from '@subjump/core';
import { browser } from 'wxt/browser';
import {
  OFFLINE_DOWNLOAD_PORT,
  type BackgroundRequest,
  type BackgroundResponse,
  type OfflinePortClientMessage,
  type OfflinePortServerMessage,
  type OfflinePortStartMeta,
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
  cid?: string;
  url: string;
  title: string;
  duration: number;
  trackLabel?: string;
  language?: string;
  cues: Cue[];
  videoElement: HTMLVideoElement | null;
  rpc: PageRpcClient;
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
    resolve: (res: { id: string; totalBytes: number }) => void;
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
        this.pendingDone?.resolve({ id: msg.id, totalBytes: msg.totalBytes });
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
  ): Promise<{ id: string; totalBytes: number }> {
    return new Promise((resolve, reject) => {
      this.pendingDone = { resolve, reject };
      this.send({ type: 'fetch-and-save', meta, plan });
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
  private buffer = new Uint8Array(0);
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
    const merged = new Uint8Array(this.buffer.byteLength + chunk.byteLength);
    merged.set(this.buffer, 0);
    merged.set(chunk, this.buffer.byteLength);
    this.buffer = merged;

    while (this.buffer.byteLength >= IPC_CHUNK_BYTES) {
      throwIfAborted(this.signal);
      const slice = this.buffer.slice(0, IPC_CHUNK_BYTES);
      this.buffer = this.buffer.slice(IPC_CHUNK_BYTES);
      await this.writer.writeChunk(this.kind, this.chunkCount, slice.buffer);
      this.chunkCount += 1;
    }
  }

  async flush(): Promise<void> {
    if (this.buffer.byteLength > 0) {
      throwIfAborted(this.signal);
      const slice = this.buffer;
      this.buffer = new Uint8Array(0);
      await this.writer.writeChunk(this.kind, this.chunkCount, slice.buffer);
      this.chunkCount += 1;
    }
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
        await new Promise((r) => window.setTimeout(r, 350 * (attempt + 1)));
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
  while (true) {
    throwIfAborted(signal);
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      await accumulator.push(value);
      onBytes(value.byteLength, knownTotal);
    }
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
): Array<{ video: StreamCandidate; audio: StreamCandidate }> {
  if (videos.length === 0 || audios.length === 0) return [];
  const sortedVideo = [...videos].sort((a, b) => {
    const aMp4 = a.mime.includes('mp4') ? 1 : 0;
    const bMp4 = b.mime.includes('mp4') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    const ah = a.height ?? 480;
    const bh = b.height ?? 480;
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
  const out: Array<{ video: StreamCandidate; audio: StreamCandidate }> = [];
  const bestAudio = sortedAudio[0]!;
  for (const video of sortedVideo.slice(0, 3)) {
    out.push({ video, audio: bestAudio });
  }
  return out;
}

async function probeUrlReadable(url: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const testUrl = new URL(url);
    if (testUrl.hostname.includes('googlevideo.com')) {
      testUrl.searchParams.set('range', '0-1023');
    }
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    // 不加自定义 Range 请求头，避免触发 CDN CORS 预检失败
    const res = await fetch(testUrl.toString(), {
      credentials: 'omit',
      signal: controller.signal,
    });
    signal?.removeEventListener('abort', onAbort);
    const ctype = res.headers.get('content-type') || '';
    await res.body?.cancel().catch(() => {});
    if (!res.ok || ctype.includes('yt-ump') || ctype.includes('text/html')) return false;
    return true;
  } catch {
    return false;
  }
}

async function resolveYouTubeStreams(
  videoId: string,
  rpc: PageRpcClient,
  videoElement: HTMLVideoElement | null,
  signal?: AbortSignal,
): Promise<{ innertube: PageYouTubeStreams | null; page: PageYouTubeStreams }> {
  const [innertubeRes, page] = await Promise.all([
    browser.runtime
      .sendMessage({ type: 'subjump:yt-innertube-streams', videoId } satisfies BackgroundRequest)
      .then((res) => {
        const typed = res as BackgroundResponse | undefined;
        return typed && typed.ok ? typed.streams ?? null : null;
      })
      .catch(() => null),
    rpc.call<PageYouTubeStreams>('player.streams').catch(() => ({
      videoId,
      muxed: [],
      adaptiveVideo: [],
      adaptiveAudio: [],
    })),
  ]);

  let currentPage = page;
  const hasInnertube =
    Boolean(innertubeRes) &&
    (innertubeRes!.muxed.length > 0 ||
      (innertubeRes!.adaptiveVideo.length > 0 && innertubeRes!.adaptiveAudio.length > 0));

  if (
    !hasInnertube &&
    currentPage.muxed.length === 0 &&
    (currentPage.adaptiveVideo.length === 0 || currentPage.adaptiveAudio.length === 0) &&
    videoElement
  ) {
    const wasPaused = videoElement.paused;
    const prevMuted = videoElement.muted;
    const prevTime = videoElement.currentTime;
    if (wasPaused) {
      try {
        videoElement.muted = true;
        await videoElement.play().catch(() => {});
        const deadline = Date.now() + 2600;
        while (Date.now() < deadline) {
          throwIfAborted(signal);
          await new Promise((r) => window.setTimeout(r, 320));
          currentPage = await rpc.call<PageYouTubeStreams>('player.streams');
          if (
            currentPage.muxed.length > 0 ||
            (currentPage.adaptiveVideo.length > 0 && currentPage.adaptiveAudio.length > 0)
          ) {
            break;
          }
        }
      } finally {
        videoElement.pause();
        videoElement.muted = prevMuted;
        if (Math.abs(videoElement.currentTime - prevTime) > 0.5) {
          videoElement.currentTime = prevTime;
        }
      }
    }
  }
  return { innertube: innertubeRes, page: currentPage };
}

interface BilibiliPlayUrlResponse {
  code?: number;
  data?: {
    durl?: Array<{ url?: string; backup_url?: string[]; size?: number }>;
    dash?: {
      video?: Array<{
        id?: number;
        baseUrl?: string;
        base_url?: string;
        backupUrl?: string[];
        backup_url?: string[];
        mimeType?: string;
        mime_type?: string;
        codecs?: string;
        width?: number;
        height?: number;
      }>;
      audio?: Array<{
        id?: number;
        baseUrl?: string;
        base_url?: string;
        backupUrl?: string[];
        backup_url?: string[];
        mimeType?: string;
        mime_type?: string;
      }>;
    };
  };
}

async function fetchBilibiliWbiKeys(): Promise<WbiKeys | null> {
  try {
    const res = await fetch('https://api.bilibili.com/x/web-interface/nav', {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: unknown };
    return extractWbiKeys(json.data);
  } catch {
    return null;
  }
}

async function fetchBilibiliPlayUrl(
  bvid: string,
  cid: string,
  fnval: number,
  keys: WbiKeys | null,
): Promise<BilibiliPlayUrlResponse | null> {
  const api = 'https://api.bilibili.com/x/player/wbi/playurl';
  const params = {
    bvid,
    cid,
    qn: '64',
    fnval: String(fnval),
    fourk: '0',
    platform: fnval === 1 ? 'html5' : 'pc',
  };
  const url = keys
    ? wbiSignedUrl(api, params, keys)
    : `${api}?${new URLSearchParams(params).toString()}`;
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    return (await res.json()) as BilibiliPlayUrlResponse;
  } catch {
    return null;
  }
}

function normalizeHttpsUrl(raw: string): string {
  return raw.startsWith('//') ? `https:${raw}` : raw.replace(/^http:\/\//i, 'https://');
}

interface ResolvedMediaPlan {
  mediaType: 'muxed' | 'dash';
  videoUrl: string;
  videoMime: string;
  videoLength?: number;
  audioUrl?: string;
  audioMime?: string;
  audioLength?: number;
  useQueryRange: boolean;
  credentials: RequestCredentials;
  preferBackgroundFetch?: boolean;
}

async function resolveYouTubePlans(params: DownloadVideoParams): Promise<ResolvedMediaPlan[]> {
  const { videoId, rpc, videoElement, signal } = params;
  const { innertube, page } = await resolveYouTubeStreams(videoId, rpc, videoElement, signal);

  const plans: ResolvedMediaPlan[] = [];
  const addFromStreams = (streams: PageYouTubeStreams | null, preferBg: boolean): void => {
    if (!streams) return;
    for (const muxed of rankYouTubeMuxed(streams.muxed)) {
      plans.push({
        mediaType: 'muxed',
        videoUrl: muxed.url,
        videoMime: muxed.mime || 'video/mp4',
        ...(muxed.contentLength ? { videoLength: muxed.contentLength } : {}),
        useQueryRange: true,
        credentials: 'omit',
        preferBackgroundFetch: preferBg,
      });
    }
    for (const adaptive of rankYouTubeAdaptive(streams.adaptiveVideo, streams.adaptiveAudio)) {
      plans.push({
        mediaType: 'dash',
        videoUrl: adaptive.video.url,
        videoMime: adaptive.video.mime || 'video/mp4',
        ...(adaptive.video.contentLength ? { videoLength: adaptive.video.contentLength } : {}),
        audioUrl: adaptive.audio.url,
        audioMime: adaptive.audio.mime || 'audio/mp4',
        ...(adaptive.audio.contentLength ? { audioLength: adaptive.audio.contentLength } : {}),
        useQueryRange: true,
        credentials: 'omit',
        preferBackgroundFetch: preferBg,
      });
    }
  };

  addFromStreams(innertube, true);
  addFromStreams(page, true);
  return plans;
}

async function resolveBilibiliPlan(params: DownloadVideoParams): Promise<ResolvedMediaPlan> {
  const { videoId, cid, rpc, signal } = params;
  if (!cid) {
    throw new Error('缺少 B 站分 P 编号（cid），请刷新页面重试');
  }

  const keys = await fetchBilibiliWbiKeys();
  const mp4Resp = await fetchBilibiliPlayUrl(videoId, cid, 1, keys);
  const durlList = mp4Resp?.data?.durl ?? [];
  for (const item of durlList) {
    const candidates = [item.url, ...(item.backup_url ?? [])].filter(
      (u): u is string => typeof u === 'string' && u.length > 0,
    );
    for (const raw of candidates) {
      const url = normalizeHttpsUrl(raw);
      if (await probeUrlReadable(url, signal)) {
        return {
          mediaType: 'muxed',
          videoUrl: url,
          videoMime: 'video/mp4',
          ...(item.size ? { videoLength: item.size } : {}),
          useQueryRange: false,
          credentials: 'omit',
        };
      }
    }
  }

  let dashResp = await fetchBilibiliPlayUrl(videoId, cid, 16, keys);
  if (!dashResp?.data?.dash) {
    const pagePlayInfo = (await rpc
      .call<BilibiliPlayUrlResponse | null>('bilibili.playInfo')
      .catch(() => null)) as BilibiliPlayUrlResponse | null;
    if (pagePlayInfo?.data?.dash) dashResp = pagePlayInfo;
  }

  const dashVideos = dashResp?.data?.dash?.video ?? [];
  const dashAudios = dashResp?.data?.dash?.audio ?? [];
  if (dashVideos.length > 0 && dashAudios.length > 0) {
    const sortedVideos = [...dashVideos].sort((a, b) => {
      const aAvc = a.codecs?.startsWith('avc1') ? 1 : 0;
      const bAvc = b.codecs?.startsWith('avc1') ? 1 : 0;
      if (aAvc !== bAvc) return bAvc - aAvc;
      const aFit = (a.id ?? 80) <= 64 ? 1 : 0;
      const bFit = (b.id ?? 80) <= 64 ? 1 : 0;
      if (aFit !== bFit) return bFit - aFit;
      return (b.id ?? 0) - (a.id ?? 0);
    });
    const pickedV = sortedVideos[0]!;
    const pickedA = dashAudios[dashAudios.length - 1] ?? dashAudios[0]!;
    const vUrls = [
      pickedV.baseUrl,
      pickedV.base_url,
      ...(pickedV.backupUrl ?? []),
      ...(pickedV.backup_url ?? []),
    ]
      .filter((u): u is string => typeof u === 'string' && u.length > 0)
      .map(normalizeHttpsUrl);
    const aUrls = [
      pickedA.baseUrl,
      pickedA.base_url,
      ...(pickedA.backupUrl ?? []),
      ...(pickedA.backup_url ?? []),
    ]
      .filter((u): u is string => typeof u === 'string' && u.length > 0)
      .map(normalizeHttpsUrl);

    for (const vUrl of vUrls) {
      if (!(await probeUrlReadable(vUrl, signal))) continue;
      for (const aUrl of aUrls) {
        if (!(await probeUrlReadable(aUrl, signal))) continue;
        return {
          mediaType: 'dash',
          videoUrl: vUrl,
          videoMime: (pickedV.mimeType ?? pickedV.mime_type ?? 'video/mp4').split(';')[0]!,
          audioUrl: aUrl,
          audioMime: (pickedA.mimeType ?? pickedA.mime_type ?? 'audio/mp4').split(';')[0]!,
          useQueryRange: false,
          credentials: 'omit',
        };
      }
    }
  }

  throw new Error('未能读取 B 站视频流（可能需要登录或受版权限制）');
}

async function executePlanViaBackground(
  meta: OfflinePortStartMeta,
  plan: ResolvedMediaPlan,
  signal?: AbortSignal,
  onProgress?: (info: VideoDownloadProgress) => void,
): Promise<{ id: string; totalBytes: number }> {
  const writer = new OfflinePortWriter(onProgress);
  const onAbort = () => writer.abort();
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
  const writer = new OfflinePortWriter(onProgress);
  const onAbort = () => writer.abort();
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
): Promise<{ id: string; totalBytes: number }> {
  const {
    site,
    videoId,
    cid,
    url,
    title,
    duration,
    trackLabel,
    language,
    cues,
    videoElement,
    signal,
    onProgress,
  } = params;

  throwIfAborted(signal);
  onProgress?.({ progress: 0, loadedBytes: 0, totalBytes: 0, statusText: '解析视频流…' });

  const id = offlineVideoId(site, videoId, cid);
  const thumbDataUrl = captureThumbnailDataUrl(videoElement);

  const buildMeta = (plan: ResolvedMediaPlan): OfflinePortStartMeta => ({
    id,
    site,
    videoId,
    ...(cid ? { cid } : {}),
    url,
    title,
    duration,
    ...(trackLabel ? { trackLabel } : {}),
    ...(language ? { language } : {}),
    cues,
    mediaType: plan.mediaType,
    videoMime: plan.videoMime,
    ...(plan.audioMime ? { audioMime: plan.audioMime } : {}),
    ...(thumbDataUrl ? { thumbDataUrl } : {}),
  });

  if (site === 'youtube') {
    const plans = await resolveYouTubePlans(params);
    if (plans.length === 0) {
      throw new Error('未能获取 YouTube 视频流地址，请先播放视频 1 秒后再试');
    }

    let lastError: Error | null = null;
    for (const plan of plans) {
      throwIfAborted(signal);
      const meta = buildMeta(plan);
      try {
        return await executePlanViaBackground(meta, plan, signal, onProgress);
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastError = err as Error;
        try {
          if (await probeUrlReadable(plan.videoUrl, signal)) {
            return await executePlanViaContentScript(meta, plan, signal, onProgress);
          }
        } catch (csErr) {
          if ((csErr as Error).name === 'AbortError') throw csErr;
          lastError = csErr as Error;
        }
      }
    }
    throw lastError ?? new Error('YouTube 视频流下载失败');
  }

  const plan = await resolveBilibiliPlan(params);
  throwIfAborted(signal);
  return executePlanViaContentScript(buildMeta(plan), plan, signal, onProgress);
}
