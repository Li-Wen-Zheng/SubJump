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
  type TranslateMessage,
} from '@/shared/protocol';
import {
  base64ToArrayBuffer,
  commitOfflineVideo,
  deleteVideoChunks,
  formatBytes,
  getOfflineVideo,
  hasOfflineVideo,
  saveOfflineChunk,
  type OfflineVideoRecord,
} from '@/storage/offline-videos';
import { loadSettings, saveSettings } from '@/storage/settings';
import { EngineError, engineOrigin, translateWithEngine } from '@/translate/engines';
import { lookupDictWord, speakWithExtensionTts, stopExtensionTts } from '@/dict/service';

const SW_CHUNK_BYTES = 512 * 1024;
const HTTP_RANGE_BYTES = 1024 * 1024;

async function handleTranslate(message: TranslateMessage): Promise<BackgroundResponse> {
  if (!Array.isArray(message.texts) || message.texts.length === 0 || message.texts.length > 100) {
    return { ok: false, error: '翻译文本数量不合法', code: 'config' };
  }

  const settings = await loadSettings();
  const origin = engineOrigin(message.engine, settings.engineConfigs);
  if (origin) {
    const granted = await browser.permissions
      .contains({ origins: [origin] })
      .catch(() => false);
    if (!granted) {
      return {
        ok: false,
        error: `尚未授权访问 ${origin}。请到 SubJump 设置页点击「测试连接」授权。`,
        code: 'permission',
      };
    }
  }

  try {
    const texts = await translateWithEngine({
      engine: message.engine,
      texts: message.texts,
      source: message.source,
      target: message.target,
      configs: settings.engineConfigs,
    });
    return { ok: true, texts };
  } catch (error) {
    if (error instanceof EngineError) {
      return { ok: false, error: error.message, code: error.code };
    }
    return { ok: false, error: (error as Error).message || '翻译失败', code: 'network' };
  }
}

async function openLibraryTab(videoId?: string): Promise<void> {
  const base = browser.runtime.getURL('/library.html');
  const url = videoId ? `${base}?id=${encodeURIComponent(videoId)}` : base;
  await browser.tabs.create({ url });
}

interface InnertubeFormatRaw {
  url?: unknown;
  mimeType?: unknown;
  itag?: unknown;
  width?: unknown;
  height?: unknown;
  contentLength?: unknown;
}

function parseInnertubeCandidate(
  raw: InnertubeFormatRaw,
  sourceClient: string,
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
    sourceClient,
    ...(itag ? { itag } : {}),
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(contentLength && Number.isFinite(contentLength) && contentLength > 0 ? { contentLength } : {}),
  };
}

// YouTube 当前的状态：
// - tv 客户端需要 Cookie（否则所有格式都会被 DRM 保护），因此请求必须带 credentials
// - visionos 自 2026.09 起媒体请求开始 403
// - mweb 需要 GVS PO Token（由页面播放请求中的 pot 参数提供）
// 因此按「tv → web_embedded → ios_producer → mweb → visionos」顺序合并可用流。
const INNERTUBE_CLIENTS = [
  {
    clientId: 7,
    client: {
      clientName: 'TVHTML5',
      clientVersion: '5.20260707',
      deviceMake: 'Samsung',
      deviceModel: 'UKS9800',
      osName: 'Tizen',
      osVersion: '2.4.0',
      userAgent:
        'Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1',
      hl: 'en',
      gl: 'US',
    },
  },
  {
    clientId: 56,
    client: {
      clientName: 'WEB_EMBEDDED_PLAYER',
      clientVersion: '2.20260708.00.00',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.5 Safari/605.1.15,gzip(gfe)',
      hl: 'en',
      gl: 'US',
    },
  },
  {
    clientId: 92,
    client: {
      clientName: 'IOS_PRODUCER',
      clientVersion: '0.147.945',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      userAgent: 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
      hl: 'en',
      gl: 'US',
    },
  },
  {
    clientId: 2,
    client: {
      clientName: 'MWEB',
      clientVersion: '2.20260708.05.00',
      userAgent:
        'Mozilla/5.0 (iPad; CPU OS 16_7_10 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1,gzip(gfe)',
      hl: 'en',
      gl: 'US',
    },
  },
  {
    clientId: 101,
    client: {
      clientName: 'VISIONOS',
      clientVersion: '1.02',
      deviceMake: 'Apple',
      deviceModel: 'RealityDevice17,1',
      osName: 'visionOS',
      osVersion: '26.5.23O471',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
      hl: 'en',
      gl: 'US',
    },
  },
];

async function fetchYouTubeInnertubeStreams(
  videoId: string,
  visitorData?: string,
): Promise<PageYouTubeStreams> {
  const muxed: StreamCandidate[] = [];
  const adaptiveVideo: StreamCandidate[] = [];
  const adaptiveAudio: StreamCandidate[] = [];

  for (const client of INNERTUBE_CLIENTS) {
    try {
      const response = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-YouTube-Client-Name': String(client.clientId),
          'X-YouTube-Client-Version': client.client.clientVersion,
          ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
        },
        body: JSON.stringify({
          videoId,
          context: { client: client.client },
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      if (!response.ok) continue;
      const json = (await response.json()) as {
        streamingData?: {
          formats?: InnertubeFormatRaw[];
          adaptiveFormats?: InnertubeFormatRaw[];
        };
      };
      const sourceClient = client.client.clientName;
      for (const fmt of json.streamingData?.formats ?? []) {
        const c = parseInnertubeCandidate(fmt, sourceClient);
        if (c && !muxed.some((m) => m.itag === c.itag && m.sourceClient === sourceClient)) {
          muxed.push(c);
        }
      }
      for (const fmt of json.streamingData?.adaptiveFormats ?? []) {
        const c = parseInnertubeCandidate(fmt, sourceClient);
        if (!c) continue;
        if (c.mime.startsWith('audio/')) {
          if (!adaptiveAudio.some((a) => a.itag === c.itag && a.sourceClient === sourceClient)) {
            adaptiveAudio.push(c);
          }
        } else if (c.mime.startsWith('video/')) {
          if (!adaptiveVideo.some((v) => v.itag === c.itag && v.sourceClient === sourceClient)) {
            adaptiveVideo.push(c);
          }
        }
      }
    } catch {
      // try next client
    }
  }

  return { videoId, muxed, adaptiveVideo, adaptiveAudio };
}

async function writeStreamDirectToIdb(params: {
  videoId: string;
  kind: 'video' | 'audio';
  url: string;
  contentLength?: number;
  useQueryRange: boolean;
  signal: AbortSignal;
  onBytes: (delta: number, knownTotal?: number) => void;
}): Promise<{ bytes: number; chunks: number }> {
  const { videoId, kind, url, contentLength, useQueryRange, signal, onBytes } = params;
  let pending = new Uint8Array(0);
  let chunks = 0;
  let bytes = 0;

  const flushChunk = async (force: boolean): Promise<void> => {
    while (pending.byteLength >= SW_CHUNK_BYTES || (force && pending.byteLength > 0)) {
      if (signal.aborted) throw new DOMException('已取消', 'AbortError');
      const size = Math.min(SW_CHUNK_BYTES, pending.byteLength);
      const slice = pending.slice(0, size);
      pending = pending.slice(size);
      await saveOfflineChunk({
        key: `${videoId}:${kind}:${chunks}`,
        videoId,
        kind,
        index: chunks,
        data: slice.buffer,
      });
      chunks += 1;
    }
  };

  const pushBytes = async (chunk: Uint8Array, knownTotal?: number): Promise<void> => {
    if (chunk.byteLength === 0) return;
    bytes += chunk.byteLength;
    onBytes(chunk.byteLength, knownTotal);
    const merged = new Uint8Array(pending.byteLength + chunk.byteLength);
    merged.set(pending, 0);
    merged.set(chunk, pending.byteLength);
    pending = merged;
    await flushChunk(false);
  };

  if (useQueryRange && contentLength && contentLength > 0) {
    let offset = 0;
    while (offset < contentLength) {
      if (signal.aborted) throw new DOMException('已取消', 'AbortError');
      const end = Math.min(offset + HTTP_RANGE_BYTES - 1, contentLength - 1);
      const chunkUrl = new URL(url);
      chunkUrl.searchParams.set('range', `${offset}-${end}`);

      let res: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (signal.aborted) throw new DOMException('已取消', 'AbortError');
        try {
          res = await fetch(chunkUrl.toString(), { signal });
          if (res.ok) break;
        } catch (err) {
          if ((err as Error).name === 'AbortError') throw err;
        }
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
      if (!res || !res.ok) {
        throw new Error(`流分片请求失败（HTTP ${res?.status ?? 'network'}）`);
      }
      const ctype = res.headers.get('content-type') || '';
      if (ctype.includes('yt-ump')) {
        throw new Error('命中 YouTube UMP 分片流，尝试回退其他流');
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength === 0) break;
      offset += buf.byteLength;
      await pushBytes(buf, contentLength);
    }
    await flushChunk(true);
    return { bytes, chunks };
  }

  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`流下载失败（HTTP ${res.status}）`);
  }
  const ctype = res.headers.get('content-type') || '';
  if (ctype.includes('yt-ump')) {
    throw new Error('命中 YouTube UMP 分片流，尝试回退其他流');
  }
  const headerLen = Number(res.headers.get('content-length') || '0');
  const knownTotal = headerLen > 0 ? headerLen : contentLength;

  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    await pushBytes(buf, knownTotal ?? buf.byteLength);
    await flushChunk(true);
    return { bytes, chunks };
  }

  const reader = res.body.getReader();
  while (true) {
    if (signal.aborted) throw new DOMException('已取消', 'AbortError');
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      await pushBytes(value, knownTotal);
    }
  }
  await flushChunk(true);
  return { bytes, chunks };
}

function attachOfflineDownloadPort(port: ReturnType<typeof browser.runtime.connect>): void {
  let meta: OfflinePortStartMeta | null = null;
  let finished = false;
  let aborted = false;
  let fetchAbort: AbortController | null = null;

  const post = (msg: OfflinePortServerMessage): void => {
    try {
      port.postMessage(msg);
    } catch {
      // port closed
    }
  };

  let chain = Promise.resolve();

  const saveMetadata = async (
    currentMeta: OfflinePortStartMeta,
    stats: { videoBytes: number; videoChunks: number; audioBytes?: number; audioChunks?: number },
  ): Promise<number> => {
    const existing = await getOfflineVideo(currentMeta.id);
    const now = Date.now();
    const totalBytes = stats.videoBytes + (stats.audioBytes ?? 0);
    const record: OfflineVideoRecord = {
      id: currentMeta.id,
      site: currentMeta.site,
      videoId: currentMeta.videoId,
      ...(currentMeta.cid ? { cid: currentMeta.cid } : {}),
      url: currentMeta.url,
      title: currentMeta.title,
      duration: currentMeta.duration,
      ...(currentMeta.trackLabel ? { trackLabel: currentMeta.trackLabel } : {}),
      ...(currentMeta.language ? { language: currentMeta.language } : {}),
      cues: currentMeta.cues,
      mediaType: currentMeta.mediaType,
      videoMime: currentMeta.videoMime,
      ...(currentMeta.videoHeight ? { videoHeight: currentMeta.videoHeight } : {}),
      videoBytes: stats.videoBytes,
      videoChunks: stats.videoChunks,
      ...(currentMeta.audioMime ? { audioMime: currentMeta.audioMime } : {}),
      ...(stats.audioBytes !== undefined ? { audioBytes: stats.audioBytes } : {}),
      ...(stats.audioChunks !== undefined ? { audioChunks: stats.audioChunks } : {}),
      totalBytes,
      ...(currentMeta.thumbDataUrl ? { thumbDataUrl: currentMeta.thumbDataUrl } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await commitOfflineVideo(record);
    return totalBytes;
  };

  port.onMessage.addListener((raw) => {
    const msg = raw as OfflinePortClientMessage | undefined;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'abort') {
      aborted = true;
      fetchAbort?.abort();
      if (meta) void deleteVideoChunks(meta.id).catch(() => {});
      post({ type: 'aborted' });
      return;
    }

    chain = chain.then(async () => {
      if (aborted) return;
      try {
        if (msg.type === 'start') {
          meta = msg.meta;
          await deleteVideoChunks(meta.id);
          post({ type: 'ready' });
        } else if (msg.type === 'fetch-and-save') {
          meta = msg.meta;
          await deleteVideoChunks(meta.id);
          const controller = new AbortController();
          fetchAbort = controller;

          let loadedBytes = 0;
          let estimatedTotal = (msg.plan.videoLength ?? 0) + (msg.plan.audioLength ?? 0);
          let lastProgressAt = 0;
          const onBytes = (delta: number, streamKnownTotal?: number): void => {
            loadedBytes += delta;
            if (estimatedTotal === 0 && streamKnownTotal && streamKnownTotal > 0) {
              estimatedTotal = streamKnownTotal;
            }
            const now = Date.now();
            if (now - lastProgressAt < 180) return;
            lastProgressAt = now;
            const total = Math.max(estimatedTotal, loadedBytes);
            const progress = total > 0 ? Math.min(0.98, loadedBytes / total) : 0.25;
            post({
              type: 'progress',
              progress,
              loadedBytes,
              totalBytes: total,
              statusText:
                total > 0
                  ? `下载中 ${Math.round(progress * 100)}% (${formatBytes(loadedBytes)})`
                  : `已下载 ${formatBytes(loadedBytes)}`,
            });
          };

          const videoStats = await writeStreamDirectToIdb({
            videoId: meta.id,
            kind: 'video',
            url: msg.plan.videoUrl,
            ...(msg.plan.videoLength ? { contentLength: msg.plan.videoLength } : {}),
            useQueryRange: msg.plan.useQueryRange,
            signal: controller.signal,
            onBytes,
          });

          let audioStats: { bytes: number; chunks: number } | null = null;
          if (meta.mediaType === 'dash' && msg.plan.audioUrl) {
            audioStats = await writeStreamDirectToIdb({
              videoId: meta.id,
              kind: 'audio',
              url: msg.plan.audioUrl,
              ...(msg.plan.audioLength ? { contentLength: msg.plan.audioLength } : {}),
              useQueryRange: msg.plan.useQueryRange,
              signal: controller.signal,
              onBytes,
            });
          }

          const totalBytes = await saveMetadata(meta, {
            videoBytes: videoStats.bytes,
            videoChunks: videoStats.chunks,
            ...(audioStats ? { audioBytes: audioStats.bytes, audioChunks: audioStats.chunks } : {}),
          });
          finished = true;
          post({ type: 'done', id: meta.id, totalBytes });
        } else if (msg.type === 'chunk') {
          if (!meta) throw new Error('下载会话未初始化');
          const key = `${meta.id}:${msg.kind}:${msg.index}`;
          const data = base64ToArrayBuffer(msg.dataBase64);
          await saveOfflineChunk({
            key,
            videoId: meta.id,
            kind: msg.kind,
            index: msg.index,
            data,
          });
          post({ type: 'ack', key });
        } else if (msg.type === 'finish') {
          if (!meta) throw new Error('下载会话未初始化');
          const totalBytes = await saveMetadata(meta, msg);
          finished = true;
          post({ type: 'done', id: meta.id, totalBytes });
        }
      } catch (error) {
        aborted = true;
        if (meta && !finished) await deleteVideoChunks(meta.id).catch(() => {});
        post({ type: 'error', error: (error as Error).message || '离线保存失败' });
      }
    });
  });

  port.onDisconnect.addListener(() => {
    fetchAbort?.abort();
    if (!finished && meta && !aborted) {
      const targetId = meta.id;
      aborted = true;
      void deleteVideoChunks(targetId).catch(() => {});
    }
  });
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void loadSettings().then((settings) => saveSettings(settings));
  });

  browser.runtime.onConnect.addListener((port) => {
    if (port.name === OFFLINE_DOWNLOAD_PORT) {
      attachOfflineDownloadPort(port);
    }
  });

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const request = message as BackgroundRequest | undefined;
    if (!request || typeof request !== 'object' || typeof request.type !== 'string') return false;

    if (request.type === 'subjump:translate') {
      void handleTranslate(request).then(sendResponse);
      return true;
    }

    if (request.type === 'subjump:open-options') {
      void browser.runtime.openOptionsPage();
      sendResponse({ ok: true, texts: [] } satisfies BackgroundResponse);
      return true;
    }

    if (request.type === 'subjump:open-library') {
      void openLibraryTab(request.videoId);
      sendResponse({ ok: true, texts: [] } satisfies BackgroundResponse);
      return true;
    }

    if (request.type === 'subjump:offline-check') {
      void hasOfflineVideo(request.id)
        .then((exists) => sendResponse({ ok: true, texts: [], exists } satisfies BackgroundResponse))
        .catch(() => sendResponse({ ok: true, texts: [], exists: false } satisfies BackgroundResponse));
      return true;
    }

    if (request.type === 'subjump:yt-innertube-streams') {
      void fetchYouTubeInnertubeStreams(request.videoId, request.visitorData)
        .then((streams) => sendResponse({ ok: true, texts: [], streams } satisfies BackgroundResponse))
        .catch(() =>
          sendResponse({
            ok: false,
            error: '获取 YouTube 流信息失败',
            code: 'network',
          } satisfies BackgroundResponse),
        );
      return true;
    }

    if (request.type === 'subjump:dict-lookup') {
      void lookupDictWord(request.word)
        .then((dict) => sendResponse({ ok: true, texts: [], dict } satisfies BackgroundResponse))
        .catch(() =>
          sendResponse({
            ok: false,
            error: '查词失败',
            code: 'network',
          } satisfies BackgroundResponse),
        );
      return true;
    }

    if (request.type === 'subjump:speak') {
      void speakWithExtensionTts(request.text, request.rate)
        .then((res) =>
          res.ok
            ? sendResponse({ ok: true, texts: [] } satisfies BackgroundResponse)
            : sendResponse({
                ok: false,
                error: res.error || '发音失败',
                code: 'config',
              } satisfies BackgroundResponse),
        )
        .catch(() =>
          sendResponse({
            ok: false,
            error: '发音失败',
            code: 'config',
          } satisfies BackgroundResponse),
        );
      return true;
    }

    if (request.type === 'subjump:speak-stop') {
      stopExtensionTts();
      sendResponse({ ok: true, texts: [] } satisfies BackgroundResponse);
      return true;
    }

    return false;
  });
});
