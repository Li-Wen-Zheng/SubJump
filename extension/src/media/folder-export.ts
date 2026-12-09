import { cuesToSrt, sanitizeFileSystemFilename } from '@subjump/core';
import { loadOfflineChunk, type OfflineVideoRecord } from '@/storage/offline-videos';

export interface FolderExportProgress {
  fileName: string;
  loadedBytes: number;
  totalBytes: number;
}

export interface FolderExportResult {
  folderName: string;
  files: string[];
  totalBytes: number;
}

export function exportBaseName(record: OfflineVideoRecord): string {
  return sanitizeFileSystemFilename(record.title || record.videoId || 'subjump-video');
}

async function writeMediaFile(params: {
  directory: FileSystemDirectoryHandle;
  fileName: string;
  videoId: string;
  kind: 'video' | 'audio';
  chunkCount: number;
  loadedBefore: number;
  totalBytes: number;
  onProgress?: (progress: FolderExportProgress) => void;
}): Promise<number> {
  const { directory, fileName, videoId, kind, chunkCount, totalBytes } = params;
  const fileHandle = await directory.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  let loaded = 0;
  let loadedBytes = params.loadedBefore;
  try {
    for (let index = 0; index < chunkCount; index += 1) {
      const data = await loadOfflineChunk(videoId, kind, index);
      if (!data) throw new Error(`离线分块缺失：${kind} #${index}`);
      await writable.write(new Uint8Array(data));
      loaded += data.byteLength;
      loadedBytes += data.byteLength;
      params.onProgress?.({ fileName, loadedBytes, totalBytes });
    }
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
  return loaded;
}

/**
 * 把离线库里的视频、音频（DASH）与字幕流式写入用户选定的文件夹。
 * 不经过整体 Blob，避免大文件占用过多内存。
 */
export async function exportOfflineVideoToFolder(
  record: OfflineVideoRecord,
  directory: FileSystemDirectoryHandle,
  onProgress?: (progress: FolderExportProgress) => void,
): Promise<FolderExportResult> {
  const base = exportBaseName(record);
  const videoExt = record.videoMime.includes('webm') ? 'webm' : 'mp4';
  const files: string[] = [];
  const totalBytes =
    record.videoBytes + (record.mediaType === 'dash' ? record.audioBytes ?? 0 : 0);
  let completedBytes = 0;

  const videoName = `${base}.${videoExt}`;
  completedBytes += await writeMediaFile({
    directory,
    fileName: videoName,
    videoId: record.id,
    kind: 'video',
    chunkCount: record.videoChunks,
    loadedBefore: completedBytes,
    totalBytes,
    ...(onProgress ? { onProgress } : {}),
  });
  files.push(videoName);

  if (record.mediaType === 'dash' && (record.audioChunks ?? 0) > 0) {
    const audioExt = record.audioMime?.includes('webm') ? 'webm' : 'm4a';
    const audioName = `${base}.audio.${audioExt}`;
    completedBytes += await writeMediaFile({
      directory,
      fileName: audioName,
      videoId: record.id,
      kind: 'audio',
      chunkCount: record.audioChunks ?? 0,
      loadedBefore: completedBytes,
      totalBytes,
      ...(onProgress ? { onProgress } : {}),
    });
    files.push(audioName);
  }

  if (record.cues.length > 0) {
    const subtitleName = `${base}.srt`;
    const fileHandle = await directory.getFileHandle(subtitleName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(cuesToSrt(record.cues));
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
    files.push(subtitleName);
  }

  return {
    folderName: directory.name,
    files,
    totalBytes: completedBytes,
  };
}
