/** File System Access API 的最小类型补充（TypeScript DOM 尚未内置选择器与权限方法）。 */

export interface FileSystemHandlePermissionApi {
  queryPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

export type PermissionedDirectoryHandle = FileSystemDirectoryHandle &
  Partial<FileSystemHandlePermissionApi>;

export interface DirectoryPickerOptions {
  id?: string;
  mode?: 'read' | 'readwrite';
  startIn?: string;
}

declare global {
  interface Window {
    showDirectoryPicker?: (
      options?: DirectoryPickerOptions,
    ) => Promise<FileSystemDirectoryHandle>;
  }
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

/** 弹出系统目录选择器；用户取消时抛出 AbortError。 */
export async function pickExportFolder(): Promise<FileSystemDirectoryHandle> {
  if (!window.showDirectoryPicker) {
    throw new Error('当前浏览器不支持选择文件夹（需要 Chrome / Edge 116+）');
  }
  return window.showDirectoryPicker({
    id: 'subjump-export',
    mode: 'readwrite',
    startIn: 'documents',
  });
}

export async function queryDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite',
): Promise<PermissionState> {
  const api = handle as PermissionedDirectoryHandle;
  if (!api.queryPermission) return 'prompt';
  try {
    return await api.queryPermission({ mode });
  } catch {
    return 'prompt';
  }
}

/** 请求文件夹读写权限；必须由用户点击直接触发。 */
export async function requestDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite',
): Promise<PermissionState> {
  const api = handle as PermissionedDirectoryHandle;
  // 没有权限方法的环境（如 OPFS 句柄）直接尝试写入，由实际写入结果兜底
  if (!api.requestPermission) return 'granted';
  try {
    return await api.requestPermission({ mode });
  } catch {
    return 'denied';
  }
}
