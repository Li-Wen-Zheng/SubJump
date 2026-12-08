/** 触发浏览器下载一个 Blob 文件。 */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

/** 触发浏览器下载一个文本文件。 */
export function downloadText(
  filename: string,
  text: string,
  mime = 'application/json;charset=utf-8',
): void {
  downloadBlob(filename, new Blob([text], { type: mime }));
}
