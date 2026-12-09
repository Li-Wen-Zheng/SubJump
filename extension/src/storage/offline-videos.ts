import type { Cue, Site } from '@subjump/core';

export type OfflineSite = Site | 'local';

export interface OfflineVideoRecord {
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
  videoHeight?: number;
  videoBytes: number;
  videoChunks: number;
  audioMime?: string;
  audioBytes?: number;
  audioChunks?: number;
  totalBytes: number;
  thumbDataUrl?: string;
  createdAt: number;
  updatedAt: number;
}

export interface OfflineMediaChunk {
  key: string;
  videoId: string;
  kind: 'video' | 'audio';
  index: number;
  data: ArrayBuffer;
}

export interface OfflineStorageStats {
  count: number;
  totalBytes: number;
}

export interface PlaybackProgress {
  position: number;
  duration: number;
  updatedAt: number;
}

const DB_NAME = 'subjump_offline_v1';
const DB_VERSION = 2;
const VIDEOS_STORE = 'videos';
const CHUNKS_STORE = 'chunks';
const META_STORE = 'meta';
const CHUNKS_VIDEO_INDEX = 'byVideoId';
const EXPORT_FOLDER_KEY = 'exportFolderHandle';
const PROGRESS_KEY_PREFIX = 'progress:';

let dbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(VIDEOS_STORE)) {
        const videos = db.createObjectStore(VIDEOS_STORE, { keyPath: 'id' });
        videos.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(CHUNKS_STORE)) {
        const chunks = db.createObjectStore(CHUNKS_STORE, { keyPath: 'key' });
        chunks.createIndex(CHUNKS_VIDEO_INDEX, 'videoId', { unique: false });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('离线存储数据库被其他标签页占用，请关闭后重试'));
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('无法打开离线存储数据库'));
    };
  });
  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 操作失败'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务已中止'));
  });
}

export function offlineVideoId(site: OfflineSite, videoId: string, cid?: string): string {
  return `${site}:${videoId}${cid ? `:${cid}` : ''}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** 清理某个视频关联的所有媒体分块。 */
export async function deleteVideoChunks(videoId: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(CHUNKS_STORE, 'readwrite');
  const store = tx.objectStore(CHUNKS_STORE);
  const index = store.index(CHUNKS_VIDEO_INDEX);
  const keys = await reqToPromise(index.getAllKeys(IDBKeyRange.only(videoId)));
  for (const key of keys) {
    store.delete(key);
  }
  await txDone(tx);
}

export async function saveOfflineChunk(chunk: OfflineMediaChunk): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(CHUNKS_STORE, 'readwrite');
  tx.objectStore(CHUNKS_STORE).put(chunk);
  await txDone(tx);
}

/** 按序号读取单个媒体分块，供导出时流式写入磁盘。 */
export async function loadOfflineChunk(
  videoId: string,
  kind: 'video' | 'audio',
  index: number,
): Promise<ArrayBuffer | null> {
  const db = await openOfflineDb();
  const tx = db.transaction(CHUNKS_STORE, 'readonly');
  const item = (await reqToPromise(
    tx.objectStore(CHUNKS_STORE).get(`${videoId}:${kind}:${index}`),
  )) as OfflineMediaChunk | undefined;
  await txDone(tx);
  return item?.data ?? null;
}

/** 持久化导出文件夹句柄；FileSystemDirectoryHandle 只能存进 IndexedDB。 */
export async function saveExportFolderHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(META_STORE, 'readwrite');
  tx.objectStore(META_STORE).put(handle, EXPORT_FOLDER_KEY);
  await txDone(tx);
}

export async function getExportFolderHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openOfflineDb();
  const tx = db.transaction(META_STORE, 'readonly');
  const value = await reqToPromise(tx.objectStore(META_STORE).get(EXPORT_FOLDER_KEY));
  await txDone(tx);
  return (value as FileSystemDirectoryHandle | undefined) ?? null;
}

export async function clearExportFolderHandle(): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(META_STORE, 'readwrite');
  tx.objectStore(META_STORE).delete(EXPORT_FOLDER_KEY);
  await txDone(tx);
}

/** 保存某个离线视频的播放进度；position 单位为秒。 */
export async function savePlaybackProgress(
  id: string,
  position: number,
  duration: number,
): Promise<void> {
  if (!Number.isFinite(position) || position < 0) return;
  const db = await openOfflineDb();
  const tx = db.transaction(META_STORE, 'readwrite');
  const progress: PlaybackProgress = {
    position,
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    updatedAt: Date.now(),
  };
  tx.objectStore(META_STORE).put(progress, `${PROGRESS_KEY_PREFIX}${id}`);
  await txDone(tx);
}

export async function getPlaybackProgress(id: string): Promise<PlaybackProgress | null> {
  const db = await openOfflineDb();
  const tx = db.transaction(META_STORE, 'readonly');
  const value = await reqToPromise(tx.objectStore(META_STORE).get(`${PROGRESS_KEY_PREFIX}${id}`));
  await txDone(tx);
  return (value as PlaybackProgress | undefined) ?? null;
}

export async function clearPlaybackProgress(id: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(META_STORE, 'readwrite');
  tx.objectStore(META_STORE).delete(`${PROGRESS_KEY_PREFIX}${id}`);
  await txDone(tx);
}

export async function commitOfflineVideo(record: OfflineVideoRecord): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(VIDEOS_STORE, 'readwrite');
  tx.objectStore(VIDEOS_STORE).put(record);
  await txDone(tx);
}

export async function listOfflineVideos(): Promise<OfflineVideoRecord[]> {
  const db = await openOfflineDb();
  const tx = db.transaction(VIDEOS_STORE, 'readonly');
  const all = await reqToPromise(tx.objectStore(VIDEOS_STORE).getAll());
  await txDone(tx);
  return (all as OfflineVideoRecord[]).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getOfflineVideo(id: string): Promise<OfflineVideoRecord | null> {
  const db = await openOfflineDb();
  const tx = db.transaction(VIDEOS_STORE, 'readonly');
  const item = await reqToPromise(tx.objectStore(VIDEOS_STORE).get(id));
  await txDone(tx);
  return (item as OfflineVideoRecord | undefined) ?? null;
}

export async function hasOfflineVideo(id: string): Promise<boolean> {
  const db = await openOfflineDb();
  const tx = db.transaction(VIDEOS_STORE, 'readonly');
  const count = await reqToPromise(tx.objectStore(VIDEOS_STORE).count(id));
  await txDone(tx);
  return count > 0;
}

export async function loadOfflineVideoMedia(id: string): Promise<{
  record: OfflineVideoRecord;
  videoBlob: Blob;
  audioBlob?: Blob;
} | null> {
  const db = await openOfflineDb();
  const tx = db.transaction([VIDEOS_STORE, CHUNKS_STORE], 'readonly');
  const record = (await reqToPromise(tx.objectStore(VIDEOS_STORE).get(id))) as
    | OfflineVideoRecord
    | undefined;
  if (!record) {
    await txDone(tx);
    return null;
  }
  const chunkIndex = tx.objectStore(CHUNKS_STORE).index(CHUNKS_VIDEO_INDEX);
  const rawChunks = (await reqToPromise(
    chunkIndex.getAll(IDBKeyRange.only(id)),
  )) as OfflineMediaChunk[];
  await txDone(tx);

  const videoParts: Array<{ index: number; data: ArrayBuffer }> = [];
  const audioParts: Array<{ index: number; data: ArrayBuffer }> = [];
  for (const chunk of rawChunks) {
    if (chunk.kind === 'audio') audioParts.push({ index: chunk.index, data: chunk.data });
    else videoParts.push({ index: chunk.index, data: chunk.data });
  }
  videoParts.sort((a, b) => a.index - b.index);
  audioParts.sort((a, b) => a.index - b.index);

  const videoBlob = new Blob(
    videoParts.map((part) => part.data),
    { type: record.videoMime || 'video/mp4' },
  );
  const audioBlob =
    record.mediaType === 'dash' && audioParts.length > 0
      ? new Blob(
          audioParts.map((part) => part.data),
          { type: record.audioMime || 'audio/mp4' },
        )
      : undefined;

  return { record, videoBlob, ...(audioBlob ? { audioBlob } : {}) };
}

export async function deleteOfflineVideo(id: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction([VIDEOS_STORE, CHUNKS_STORE, META_STORE], 'readwrite');
  tx.objectStore(VIDEOS_STORE).delete(id);
  tx.objectStore(META_STORE).delete(`${PROGRESS_KEY_PREFIX}${id}`);
  const chunkStore = tx.objectStore(CHUNKS_STORE);
  const keys = await reqToPromise(chunkStore.index(CHUNKS_VIDEO_INDEX).getAllKeys(IDBKeyRange.only(id)));
  for (const key of keys) {
    chunkStore.delete(key);
  }
  await txDone(tx);
}

export async function clearOfflineVideos(): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction([VIDEOS_STORE, CHUNKS_STORE, META_STORE], 'readwrite');
  tx.objectStore(VIDEOS_STORE).clear();
  tx.objectStore(CHUNKS_STORE).clear();
  const meta = tx.objectStore(META_STORE);
  const keys = await reqToPromise(meta.getAllKeys());
  for (const key of keys) {
    if (typeof key === 'string' && key.startsWith(PROGRESS_KEY_PREFIX)) meta.delete(key);
  }
  await txDone(tx);
}

export async function getOfflineStorageStats(): Promise<OfflineStorageStats> {
  const records = await listOfflineVideos();
  return {
    count: records.length,
    totalBytes: records.reduce((sum, item) => sum + (item.totalBytes || 0), 0),
  };
}

/** 将本地文件直接写入离线视频库。 */
export async function saveLocalMediaToOffline(params: {
  id: string;
  title: string;
  duration: number;
  cues: Cue[];
  videoFile: File;
  thumbDataUrl?: string;
  onProgress?: (loadedBytes: number, totalBytes: number) => void;
}): Promise<OfflineVideoRecord> {
  const CHUNK_SIZE = 512 * 1024;
  await deleteVideoChunks(params.id);

  const totalBytes = params.videoFile.size;
  let videoChunks = 0;
  try {
    for (let offset = 0; offset < totalBytes; offset += CHUNK_SIZE) {
      const end = Math.min(offset + CHUNK_SIZE, totalBytes);
      const data = await params.videoFile.slice(offset, end).arrayBuffer();
      await saveOfflineChunk({
        key: `${params.id}:video:${videoChunks}`,
        videoId: params.id,
        kind: 'video',
        index: videoChunks,
        data,
      });
      videoChunks += 1;
      params.onProgress?.(end, totalBytes);
    }

    const now = Date.now();
    const record: OfflineVideoRecord = {
      id: params.id,
      site: 'local',
      videoId: params.id,
      url: '',
      title: params.title,
      duration: params.duration,
      cues: params.cues,
      mediaType: 'muxed',
      videoMime: params.videoFile.type || 'video/mp4',
      videoBytes: totalBytes,
      videoChunks,
      totalBytes,
      ...(params.thumbDataUrl ? { thumbDataUrl: params.thumbDataUrl } : {}),
      createdAt: now,
      updatedAt: now,
    };
    await commitOfflineVideo(record);
    return record;
  } catch (error) {
    await deleteVideoChunks(params.id).catch(() => {});
    throw error;
  }
}
