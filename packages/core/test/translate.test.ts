import { describe, expect, it, vi } from 'vitest';
import { TranslationCache, TranslationQueue, translationCacheKey } from '../src';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TranslationCache', () => {
  it('LRU 淘汰最旧项并可持久化', () => {
    const persisted: Record<string, string>[] = [];
    const cache = new TranslationCache({ maxEntries: 2, onPersist: (e) => persisted.push(e) });
    cache.set('google', 'en', 'zh-CN', 'one', '一');
    cache.set('google', 'en', 'zh-CN', 'two', '二');
    expect(cache.get('google', 'en', 'zh-CN', 'one')).toBe('一');
    cache.set('google', 'en', 'zh-CN', 'three', '三');
    expect(cache.get('google', 'en', 'zh-CN', 'two')).toBeUndefined();
    expect(cache.get('google', 'en', 'zh-CN', 'one')).toBe('一');
    expect(cache.get('google', 'en', 'zh-CN', 'three')).toBe('三');
    expect(persisted).toHaveLength(3);
    expect(Object.keys(persisted[2] ?? {})).toHaveLength(2);
  });

  it('同一文本不同引擎/语言得到不同 key', () => {
    expect(translationCacheKey('google', 'en', 'zh-CN', 'hi')).not.toBe(
      translationCacheKey('deepl', 'en', 'zh-CN', 'hi'),
    );
  });
});

describe('TranslationQueue', () => {
  it('按优先级调度且并发不超过上限', async () => {
    const started: string[] = [];
    let running = 0;
    let maxRunning = 0;
    const queue = new TranslationQueue({
      concurrency: 2,
      translate: async (text) => {
        started.push(text);
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await flush();
        running -= 1;
        return `译:${text}`;
      },
      onResult: () => {},
    });

    queue.enqueue([
      { id: 'a', text: 'a', priority: 30 },
      { id: 'b', text: 'b', priority: 10 },
      { id: 'c', text: 'c', priority: 20 },
      { id: 'd', text: 'd', priority: 40 },
    ]);

    while (queue.pendingCount > 0 || queue.activeCount > 0) await flush();
    expect(started.slice(0, 2)).toEqual(['b', 'c']);
    expect(started).toEqual(['b', 'c', 'a', 'd']);
    expect(maxRunning).toBeLessThanOrEqual(2);
  });

  it('重试后成功并回调译文', async () => {
    let attempt = 0;
    const results: Array<[string, string]> = [];
    const queue = new TranslationQueue({
      concurrency: 1,
      retryDelaysMs: [0, 0],
      sleep: async () => {},
      translate: async () => {
        attempt += 1;
        if (attempt < 3) throw new Error('网络错误');
        return 'ok';
      },
      onResult: (id, text) => results.push([id, text]),
    });
    queue.enqueue([{ id: 'a', text: 'hello' }]);
    while (queue.pendingCount > 0 || queue.activeCount > 0) await flush();
    expect(attempt).toBe(3);
    expect(results).toEqual([['a', 'ok']]);
  });

  it('连续失败触发熔断并提示', async () => {
    const onBreaker = vi.fn();
    const errors: string[] = [];
    const queue = new TranslationQueue({
      concurrency: 1,
      maxRetries: 0,
      breakerThreshold: 2,
      breakerCooldownMs: 60_000,
      translate: async () => {
        throw new Error('429');
      },
      onResult: () => {},
      onError: (id) => errors.push(id),
      onBreaker,
    });
    queue.enqueue([
      { id: 'a', text: 'a' },
      { id: 'b', text: 'b' },
      { id: 'c', text: 'c' },
    ]);

    while (queue.activeCount > 0) await flush();
    expect(onBreaker).toHaveBeenCalledTimes(1);
    expect(queue.breakerActive).toBe(true);
    expect(errors.sort()).toEqual(['a', 'b']);
    queue.dispose();
  });

  it('clear 中止进行中的任务且不再回调', async () => {
    const results: string[] = [];
    const first = deferred<string>();
    const queue = new TranslationQueue({
      concurrency: 1,
      translate: (text, signal) =>
        new Promise<string>((resolve, reject) => {
          if (text === 'hello') {
            signal.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
            void first.promise.then(resolve);
            return;
          }
          resolve(`译:${text}`);
        }),
      onResult: (id) => results.push(id),
    });
    queue.enqueue([{ id: 'a', text: 'hello' }]);
    await flush();
    queue.clear();
    first.resolve('late');
    await flush();
    await flush();
    expect(results).toEqual([]);
    expect(queue.activeCount).toBe(0);

    queue.enqueue([{ id: 'b', text: 'again' }]);
    await flush();
    expect(results).toEqual(['b']);
    queue.dispose();
  });
});
