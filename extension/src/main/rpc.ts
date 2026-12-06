import {
  PAGE_PROTOCOL_VERSION,
  PAGE_RESPONSE_SOURCE,
  isPageRequestMessage,
  type PageMethod,
  type PageResponseMessage,
} from '@/shared/protocol';

export type PageHandler = (params: unknown) => unknown | Promise<unknown>;

/** MAIN world 侧 RPC 服务：校验来源、形状，统一回包。 */
export function startPageRpc(handlers: Partial<Record<PageMethod, PageHandler>>): () => void {
  const listener = (event: MessageEvent): void => {
    // 只接受本窗口消息；消息形状由 isPageRequestMessage 校验。
    // 不校验 event.origin：isolated world 发出的 postMessage 在不同
    // Chromium 版本上 origin 可能表现为扩展源或页面源。
    if (event.source !== window) return;
    const data: unknown = event.data;
    if (!isPageRequestMessage(data)) return;

    const handler = handlers[data.method];
    const respond = (response: Omit<PageResponseMessage, 'source' | 'v' | 'type' | 'id'>): void => {
      const message: PageResponseMessage = {
        source: PAGE_RESPONSE_SOURCE,
        v: PAGE_PROTOCOL_VERSION,
        type: 'rpc-result',
        id: data.id,
        ...response,
      };
      window.postMessage(message, location.origin);
    };

    if (!handler) {
      respond({ ok: false, error: `不支持的方法：${data.method}` });
      return;
    }

    void Promise.resolve(handler(data.params))
      .then((result) => respond({ ok: true, result }))
      .catch((error: unknown) =>
        respond({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
  };

  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}

export function waitFor<T>(
  read: () => T | null | undefined,
  timeoutMs: number,
  intervalMs = 250,
): Promise<T | null> {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = (): void => {
      let value: T | null | undefined;
      try {
        value = read();
      } catch {
        value = null;
      }
      if (value) {
        resolve(value);
        return;
      }
      if (Date.now() - started >= timeoutMs) {
        resolve(null);
        return;
      }
      setTimeout(check, intervalMs);
    };
    check();
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
