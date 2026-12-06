import { md5 } from '../md5';

/** 翻译缓存键：engine|from|to|text 的摘要，跨视频复用。 */
export function translationCacheKey(
  engine: string,
  from: string,
  to: string,
  text: string,
): string {
  return md5(`${engine}|${from}|${to}|${text}`);
}

/** 简单 LRU（Map 迭代顺序即时间顺序）。 */
export class LruCache<K, V> {
  private readonly map = new Map<K, V>();

  constructor(private readonly maxEntries: number) {}

  get size(): number {
    return this.map.size;
  }

  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key) as V;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next();
      if (oldest.done) break;
      this.map.delete(oldest.value);
    }
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  entries(): Array<[K, V]> {
    return [...this.map.entries()];
  }
}

export interface TranslationCacheOptions {
  maxEntries?: number;
  onPersist?: (entries: Record<string, string>) => void;
}

/** 内存 LRU + 可选持久化（扩展侧对接 storage.local）。 */
export class TranslationCache {
  private readonly memory: LruCache<string, string>;
  private readonly onPersist?: (entries: Record<string, string>) => void;

  constructor(options: TranslationCacheOptions = {}) {
    this.memory = new LruCache<string, string>(options.maxEntries ?? 5000);
    this.onPersist = options.onPersist;
  }

  get(engine: string, from: string, to: string, text: string): string | undefined {
    return this.memory.get(translationCacheKey(engine, from, to, text));
  }

  set(engine: string, from: string, to: string, text: string, translation: string): void {
    this.memory.set(translationCacheKey(engine, from, to, text), translation);
    if (this.onPersist) {
      const entries: Record<string, string> = {};
      for (const [key, value] of this.memory.entries()) entries[key] = value;
      this.onPersist(entries);
    }
  }

  hydrate(entries: Record<string, string>): void {
    for (const [key, value] of Object.entries(entries)) {
      if (typeof value === 'string' && value) this.memory.set(key, value);
    }
  }

  exportEntries(): Record<string, string> {
    const entries: Record<string, string> = {};
    for (const [key, value] of this.memory.entries()) entries[key] = value;
    return entries;
  }

  get size(): number {
    return this.memory.size;
  }

  clear(): void {
    this.memory.clear();
    this.onPersist?.({});
  }
}
