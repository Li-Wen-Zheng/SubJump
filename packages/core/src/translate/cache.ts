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
  /** 每次写入后即时推送全量快照（适合轻量测试场景）。 */
  onPersist?: (entries: Record<string, string>) => void;
  /** 写入/清空时仅通知脏标记，由调用方防抖后主动调用 exportEntries()，避免大缓存 O(N²) 复制。 */
  onDirty?: () => void;
}

/** 内存 LRU + 可选持久化（扩展侧对接 storage.local）。 */
export class TranslationCache {
  private readonly memory: LruCache<string, string>;
  private readonly onPersist?: (entries: Record<string, string>) => void;
  private readonly onDirty?: () => void;

  constructor(options: TranslationCacheOptions = {}) {
    this.memory = new LruCache<string, string>(options.maxEntries ?? 5000);
    this.onPersist = options.onPersist;
    this.onDirty = options.onDirty;
  }

  get(engine: string, from: string, to: string, text: string): string | undefined {
    return this.memory.get(translationCacheKey(engine, from, to, text));
  }

  set(engine: string, from: string, to: string, text: string, translation: string): void {
    this.memory.set(translationCacheKey(engine, from, to, text), translation);
    if (this.onPersist) {
      this.onPersist(this.exportEntries());
    }
    this.onDirty?.();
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

  /** 按字符字节估算保留最新（LRU 尾部）的条目，保持最旧→最新顺序以便后续水合。 */
  exportRecentEntries(maxBytes = 2_000_000, maxEntries = 5000): Record<string, string> {
    const all = this.memory.entries();
    const kept: Array<[string, string]> = [];
    let size = 0;
    for (let i = all.length - 1; i >= 0 && kept.length < maxEntries; i -= 1) {
      const entry = all[i]!;
      const cost = entry[0].length + entry[1].length + 6;
      if (size + cost > maxBytes && kept.length > 0) break;
      size += cost;
      kept.push(entry);
    }
    const entries: Record<string, string> = {};
    for (let i = kept.length - 1; i >= 0; i -= 1) {
      const [key, value] = kept[i]!;
      entries[key] = value;
    }
    return entries;
  }

  get size(): number {
    return this.memory.size;
  }

  clear(): void {
    this.memory.clear();
    this.onPersist?.({});
    this.onDirty?.();
  }
}
