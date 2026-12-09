import { qualityMatchScore } from '@subjump/core';
import { VideoPlaybackAbrRequest, type ClientInfo } from 'googlevideo/protos';
import { SabrStream } from 'googlevideo/sabr-stream';
import type { FormatStream, SabrFormat } from 'googlevideo/shared-types';
import {
  EnabledTrackTypes,
  base64ToU8,
  buildSabrFormat,
  u8ToBase64,
} from 'googlevideo/utils';
import type { OfflineSabrPlan, RawSabrFormat } from '@/shared/protocol';

const SW_CHUNK_BYTES = 512 * 1024;

export interface SabrChunkRecord {
  key: string;
  videoId: string;
  kind: 'video' | 'audio';
  index: number;
  data: ArrayBuffer;
}

export interface SabrDownloadResult {
  videoBytes: number;
  videoChunks: number;
  audioBytes: number;
  audioChunks: number;
  videoMime: string;
  audioMime: string;
  videoHeight?: number;
}

export interface CapturedSabrContext {
  clientInfo?: ClientInfo;
  poToken?: string;
  ustreamerConfig?: string;
}

/**
 * 从拦截到的真实播放器 VideoPlaybackAbrRequest protobuf 中提取 clientInfo、poToken 与 ustreamerConfig。
 * 失败时静默返回空对象，回退到页面 ytcfg 与 WebPoClient 铸造的值。
 */
export function extractCapturedSabrContext(capturedBodyBase64?: string): CapturedSabrContext {
  if (!capturedBodyBase64) return {};
  try {
    const bytes = base64ToU8(capturedBodyBase64);
    const decoded = VideoPlaybackAbrRequest.decode(bytes);
    const ctx = decoded.streamerContext;
    const rawClient = ctx?.clientInfo;
    const clientInfo =
      rawClient && rawClient.clientName && rawClient.clientVersion ? rawClient : undefined;
    const poToken =
      ctx?.poToken && ctx.poToken.byteLength > 0 ? u8ToBase64(ctx.poToken) : undefined;
    const ustreamerConfig =
      decoded.videoPlaybackUstreamerConfig && decoded.videoPlaybackUstreamerConfig.byteLength > 0
        ? u8ToBase64(decoded.videoPlaybackUstreamerConfig)
        : undefined;
    return {
      ...(clientInfo ? { clientInfo } : {}),
      ...(poToken ? { poToken } : {}),
      ...(ustreamerConfig ? { ustreamerConfig } : {}),
    };
  } catch {
    return {};
  }
}

function videoCodecPenalty(mimeType?: string): number {
  const mime = (mimeType ?? '').toLowerCase();
  if (mime.includes('video/mp4') && (mime.includes('avc1') || mime.includes('avc3'))) return 0;
  if (mime.includes('video/mp4')) return 30;
  return 50;
}

function videoFormatScore(format: SabrFormat, targetHeight?: number): number {
  const height = format.height ?? 0;
  const codec = videoCodecPenalty(format.mimeType);
  const hdr = format.isHdr ? 15 : 0;
  const sr = format.isSr ? 10 : 0;
  const fpsTie = (format.fps ?? 30) <= 30 ? 0 : 1;

  if (targetHeight) {
    return qualityMatchScore(height, targetHeight) * 10 + codec + hdr + sr + fpsTie;
  }

  const tier =
    height === 720 ? 0 : height === 1080 ? 1 : height === 480 ? 2 : height === 360 ? 3 : 4;
  return tier * 100 + codec + hdr + sr + fpsTie + Math.abs(height - 720) * 0.01;
}

/** 按设置画质选择最佳 SABR 视频流：优先 H.264 MP4、非 HDR，自动模式以 720p 为首选。 */
export function selectSabrVideoFormat(
  formats: SabrFormat[],
  targetHeight?: number,
): SabrFormat | undefined {
  const videos = formats.filter((f) => f.hasVideo || Boolean(f.mimeType?.startsWith('video/')));
  if (videos.length === 0) return undefined;
  return [...videos].sort((a, b) => {
    const scoreDiff = videoFormatScore(a, targetHeight) - videoFormatScore(b, targetHeight);
    if (scoreDiff !== 0) return scoreDiff;
    return (a.bitrate || 0) - (b.bitrate || 0);
  })[0];
}

function audioFormatScore(format: SabrFormat): number {
  // 多音轨视频（AI 配音 / 口述音轨）优先原声轨
  const trackPenalty = format.isDescriptive
    ? 1000
    : format.isAutoDubbed
      ? 800
      : format.isDubbed
        ? 600
        : format.isSecondary
          ? 400
          : format.isOriginal === false
            ? 200
            : 0;
  const dspPenalty = (format.isDrc ? 50 : 0) + (format.isVb ? 40 : 0);
  const mime = (format.mimeType ?? '').toLowerCase();
  const codecPenalty = mime.includes('audio/mp4') ? 0 : 100;
  const qualityPenalty =
    format.audioQuality === 'AUDIO_QUALITY_MEDIUM'
      ? 0
      : format.audioQuality === 'AUDIO_QUALITY_HIGH'
        ? 10
        : 30;
  return trackPenalty + dspPenalty + codecPenalty + qualityPenalty;
}

/** 选择最佳 SABR 音频流：优先原声 AAC MP4（itag 140），避开自动配音、口述与 DRC 轨。 */
export function selectSabrAudioFormat(formats: SabrFormat[]): SabrFormat | undefined {
  const audios = formats.filter((f) => f.hasAudio || Boolean(f.mimeType?.startsWith('audio/')));
  if (audios.length === 0) return undefined;
  return [...audios].sort((a, b) => {
    const scoreDiff = audioFormatScore(a) - audioFormatScore(b);
    if (scoreDiff !== 0) return scoreDiff;
    return (b.bitrate || 0) - (a.bitrate || 0);
  })[0];
}

function stripMimeParams(mimeType: string | undefined, fallback: string): string {
  if (!mimeType) return fallback;
  return mimeType.split(';')[0]?.trim() || fallback;
}

function toFormatStream(raw: RawSabrFormat): FormatStream {
  return {
    itag: raw.itag,
    bitrate: raw.bitrate,
    ...(raw.lastModified !== undefined ? { lastModified: raw.lastModified } : {}),
    ...(raw.xtags !== undefined ? { xtags: raw.xtags } : {}),
    ...(raw.fps !== undefined ? { fps: raw.fps } : {}),
    ...(raw.width !== undefined ? { width: raw.width } : {}),
    ...(raw.height !== undefined ? { height: raw.height } : {}),
    ...(raw.mimeType !== undefined ? { mimeType: raw.mimeType } : {}),
    ...(raw.audioQuality !== undefined ? { audioQuality: raw.audioQuality } : {}),
    ...(raw.audioChannels !== undefined ? { audioChannels: raw.audioChannels } : {}),
    ...(raw.averageBitrate !== undefined ? { averageBitrate: raw.averageBitrate } : {}),
    ...(raw.quality !== undefined ? { quality: raw.quality } : {}),
    ...(raw.qualityLabel !== undefined ? { qualityLabel: raw.qualityLabel } : {}),
    ...(raw.audioTrack ? { audioTrack: raw.audioTrack } : {}),
    ...(raw.colorInfo ? { colorInfo: raw.colorInfo } : {}),
    ...(raw.isDrc !== undefined ? { isDrc: raw.isDrc } : {}),
    ...(raw.isVb !== undefined ? { isVb: raw.isVb } : {}),
    ...(raw.isSr !== undefined ? { isSr: raw.isSr } : {}),
    ...(raw.approxDurationMs !== undefined ? { approxDurationMs: raw.approxDurationMs } : {}),
    ...(raw.contentLength !== undefined ? { contentLength: raw.contentLength } : {}),
    ...(raw.targetDurationSec !== undefined ? { targetDurationSec: raw.targetDurationSec } : {}),
  };
}

function combineSignals(outer: AbortSignal, inner?: AbortSignal | null): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  if (!inner) return { signal: outer, cleanup: () => {} };
  if (typeof AbortSignal.any === 'function') {
    return { signal: AbortSignal.any([outer, inner]), cleanup: () => {} };
  }
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (outer.aborted || inner.aborted) {
    controller.abort();
    return { signal: controller.signal, cleanup: () => {} };
  }
  outer.addEventListener('abort', abort, { once: true });
  inner.addEventListener('abort', abort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      outer.removeEventListener('abort', abort);
      inner.removeEventListener('abort', abort);
    },
  };
}

async function drainReadableToIdb(params: {
  recordId: string;
  kind: 'video' | 'audio';
  stream: ReadableStream<ArrayBufferView<ArrayBufferLike>>;
  knownTotal?: number;
  signal: AbortSignal;
  saveChunk: (chunk: SabrChunkRecord) => Promise<void>;
  onBytes: (delta: number, knownTotal?: number) => void;
}): Promise<{ bytes: number; chunks: number }> {
  const { recordId, kind, stream, knownTotal, signal, saveChunk, onBytes } = params;
  const stage = new Uint8Array(SW_CHUNK_BYTES);
  let filled = 0;
  let chunks = 0;
  let bytes = 0;

  const commitChunk = async (data: ArrayBuffer): Promise<void> => {
    if (signal.aborted) throw new DOMException('已取消', 'AbortError');
    await saveChunk({
      key: `${recordId}:${kind}:${chunks}`,
      videoId: recordId,
      kind,
      index: chunks,
      data,
    });
    chunks += 1;
  };

  const reader = stream.getReader();
  try {
    while (true) {
      if (signal.aborted) throw new DOMException('已取消', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      const chunk = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      bytes += chunk.byteLength;
      onBytes(chunk.byteLength, knownTotal);

      let offset = 0;
      while (offset < chunk.byteLength) {
        const take = Math.min(SW_CHUNK_BYTES - filled, chunk.byteLength - offset);
        stage.set(chunk.subarray(offset, offset + take), filled);
        filled += take;
        offset += take;
        if (filled === SW_CHUNK_BYTES) {
          const copy = stage.slice(0, SW_CHUNK_BYTES);
          filled = 0;
          await commitChunk(copy.buffer);
        }
      }
    }
    if (filled > 0) {
      const copy = stage.slice(0, filled);
      filled = 0;
      await commitChunk(copy.buffer);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }

  return { bytes, chunks };
}

/**
 * 通过 YouTube SABR/UMP 协议在后台流式下载视频与音频轨道，并直接写入 IndexedDB 分块存储。
 */
export async function downloadSabrToIdb(params: {
  recordId: string;
  plan: OfflineSabrPlan;
  signal: AbortSignal;
  saveChunk: (chunk: SabrChunkRecord) => Promise<void>;
  onBytes: (delta: number, knownTotal?: number) => void;
  fetchFn?: typeof fetch;
}): Promise<SabrDownloadResult> {
  const { recordId, plan, signal, saveChunk, onBytes } = params;
  const baseFetch = params.fetchFn ?? fetch;

  if (signal.aborted) throw new DOMException('已取消', 'AbortError');

  const captured = extractCapturedSabrContext(plan.capturedBodyBase64);
  const sabrFormats = plan.formats.map((raw) => buildSabrFormat(toFormatStream(raw)));
  const videoFormat = selectSabrVideoFormat(sabrFormats, plan.targetHeight);
  const audioFormat = selectSabrAudioFormat(sabrFormats);
  if (!videoFormat || !audioFormat) {
    throw new Error('SABR 媒体清单中缺少可用的视频或音频轨道');
  }

  const candidateTokens: string[] = [];
  for (const token of [captured.poToken, ...plan.poTokens]) {
    if (token && !candidateTokens.includes(token)) candidateTokens.push(token);
  }
  let tokenCursor = 0;

  const clientInfo: ClientInfo = captured.clientInfo ?? {
    clientName: plan.clientInfo.clientName,
    clientVersion: plan.clientInfo.clientVersion,
    ...(plan.clientInfo.hl ? { hl: plan.clientInfo.hl } : {}),
    ...(plan.clientInfo.osName ? { osName: plan.clientInfo.osName } : {}),
    ...(plan.clientInfo.osVersion ? { osVersion: plan.clientInfo.osVersion } : {}),
    ...(plan.clientInfo.deviceMake ? { deviceMake: plan.clientInfo.deviceMake } : {}),
    ...(plan.clientInfo.deviceModel ? { deviceModel: plan.clientInfo.deviceModel } : {}),
  };

  const ustreamerConfig = plan.videoPlaybackUstreamerConfig || captured.ustreamerConfig || '';
  if (!ustreamerConfig) {
    throw new Error('缺少 SABR ustreamerConfig');
  }

  const sabrFetch: typeof fetch = async (input, init) => {
    const combined = combineSignals(signal, init?.signal);
    try {
      const headers = new Headers(init?.headers);
      // 浏览器 fetch 禁止手动设置 accept-encoding，剔除以消除控制台告警
      headers.delete('accept-encoding');
      return await baseFetch(input, {
        ...init,
        headers,
        credentials: 'omit',
        signal: combined.signal,
      });
    } finally {
      combined.cleanup();
    }
  };

  const sabrStream = new SabrStream({
    videoId: plan.videoId,
    fetchFunction: sabrFetch,
    serverAbrStreamingUrl: plan.serverAbrStreamingUrl,
    videoPlaybackUstreamerConfig: ustreamerConfig,
    clientInfo,
    ...(candidateTokens[0] ? { poToken: candidateTokens[0] } : {}),
    formats: sabrFormats,
    ...(candidateTokens.length > 0
      ? {
          callbacks: {
            onMintPoToken: async () => {
              // SabrStream 会在 setupStreaming 初期立即调用一次，首次返回下标 0，
              // 仅在服务端返回 STREAM_PROTECTION_STATUS 拒绝时再依次轮换备选绑定 Token
              const idx = Math.min(tokenCursor, candidateTokens.length - 1);
              tokenCursor += 1;
              return base64ToU8(candidateTokens[idx]!);
            },
          },
        }
      : {}),
  });

  let streamError: Error | null = null;
  sabrStream.on('error', (err) => {
    streamError = err instanceof Error ? err : new Error(String(err));
  });

  const onAbort = (): void => {
    void sabrStream.abort().catch(() => {});
  };
  signal.addEventListener('abort', onAbort, { once: true });

  const estimatedTotal = (videoFormat.contentLength ?? 0) + (audioFormat.contentLength ?? 0);

  try {
    const { videoStream, audioStream, selectedFormats } = sabrStream.start({
      videoFormat,
      audioFormat,
      enabledTrackTypes: EnabledTrackTypes.VIDEO_AND_AUDIO,
      isPostLiveDvr: Boolean(plan.isPostLiveDvr),
      maxRetries: 4,
      stallDetectionMs: 25_000,
    });

    // 必须并行消费 videoStream 与 audioStream，否则任一轨道背压会阻塞 SABR 拉流循环
    const [videoStats, audioStats] = await Promise.all([
      drainReadableToIdb({
        recordId,
        kind: 'video',
        stream: videoStream,
        ...(estimatedTotal > 0 ? { knownTotal: estimatedTotal } : {}),
        signal,
        saveChunk,
        onBytes,
      }),
      drainReadableToIdb({
        recordId,
        kind: 'audio',
        stream: audioStream,
        ...(estimatedTotal > 0 ? { knownTotal: estimatedTotal } : {}),
        signal,
        saveChunk,
        onBytes,
      }),
    ]);

    if (streamError) throw streamError;
    if (videoStats.bytes === 0 || audioStats.bytes === 0) {
      throw new Error('SABR 下载结果为空，请重试');
    }

    const chosenVideo = selectedFormats.videoFormat ?? videoFormat;
    const chosenAudio = selectedFormats.audioFormat ?? audioFormat;

    return {
      videoBytes: videoStats.bytes,
      videoChunks: videoStats.chunks,
      audioBytes: audioStats.bytes,
      audioChunks: audioStats.chunks,
      videoMime: stripMimeParams(chosenVideo.mimeType, 'video/mp4'),
      audioMime: stripMimeParams(chosenAudio.mimeType, 'audio/mp4'),
      ...(chosenVideo.height ? { videoHeight: chosenVideo.height } : {}),
    };
  } catch (error) {
    await sabrStream.abort().catch(() => {});
    if (signal.aborted) throw new DOMException('已取消', 'AbortError');
    throw streamError ?? error;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
