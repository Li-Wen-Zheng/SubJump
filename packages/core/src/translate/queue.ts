export interface TranslationQueueItem {
  id: string;
  text: string;
  /** 越小越优先（例如距离当前句的距离）。 */
  priority?: number;
}

export interface TranslationQueueOptions {
  concurrency?: number;
  batchSize?: number;
  maxBatchChars?: number;
  minIntervalMs?: number | (() => number);
  maxRetries?: number;
  retryDelaysMs?: readonly number[];
  breakerThreshold?: number;
  breakerCooldownMs?: number;
  translate?: (text: string, signal: AbortSignal) => Promise<string>;
  translateBatch?: (texts: string[], signal: AbortSignal) => Promise<string[]>;
  isRetryable?: (error: Error) => boolean;
  shouldTripBreakerImmediately?: (error: Error) => boolean;
  onResult: (id: string, translated: string) => void;
  onError?: (id: string, error: Error) => void;
  onBreaker?: (until: number, lastError?: Error) => void;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

interface PendingItem extends TranslationQueueItem {
  priority: number;
  attempt: number;
}

const DEFAULT_RETRY_DELAYS = [500, 2000];

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * 翻译调度：优先级队列 + 批量合并 + 节流 + 并发上限 + 重试 + 熔断 + 可整体中止。
 * 平移窗口由调用方通过 reprioritize 调整。
 */
export class TranslationQueue {
  private readonly options: Required<
    Pick<
      TranslationQueueOptions,
      | 'concurrency'
      | 'batchSize'
      | 'maxBatchChars'
      | 'minIntervalMs'
      | 'maxRetries'
      | 'retryDelaysMs'
      | 'breakerThreshold'
      | 'breakerCooldownMs'
    >
  > &
    TranslationQueueOptions;

  private pending = new Map<string, PendingItem>();
  private active = 0;
  private generation = 0;
  private controller = new AbortController();
  private consecutiveFailures = 0;
  private breakerUntil = 0;
  private breakerTimer: ReturnType<typeof setTimeout> | null = null;
  private paceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastLaunchAt = 0;
  private disposed = false;

  constructor(options: TranslationQueueOptions) {
    if (!options.translate && !options.translateBatch) {
      throw new Error('TranslationQueue requires translate or translateBatch');
    }
    const defaultBatchSize = options.translateBatch ? 8 : 1;
    this.options = {
      ...options,
      concurrency: Math.max(1, options.concurrency ?? 3),
      batchSize: Math.max(1, options.batchSize ?? defaultBatchSize),
      maxBatchChars: Math.max(100, options.maxBatchChars ?? 1200),
      minIntervalMs: options.minIntervalMs ?? 0,
      maxRetries: options.maxRetries ?? 2,
      retryDelaysMs: options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS,
      breakerThreshold: options.breakerThreshold ?? 5,
      breakerCooldownMs: options.breakerCooldownMs ?? 30_000,
    };
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  get activeCount(): number {
    return this.active;
  }

  get breakerActive(): boolean {
    return Date.now() < this.breakerUntil;
  }

  enqueue(items: readonly TranslationQueueItem[]): void {
    if (this.disposed) return;
    for (const item of items) {
      if (!item.text.trim()) continue;
      if (this.pending.has(item.id)) continue;
      this.pending.set(item.id, {
        id: item.id,
        text: item.text,
        priority: item.priority ?? 1000,
        attempt: 0,
      });
    }
    this.pump();
  }

  /** orderedIds 靠前者优先（例如当前句 ±20 的滚动窗口）。 */
  reprioritize(orderedIds: readonly string[]): void {
    orderedIds.forEach((id, index) => {
      const item = this.pending.get(id);
      if (item) item.priority = index;
    });
    this.pump();
  }

  /** 手动重置熔断冷却（例如用户点击失败译文主动重试）。 */
  resetBreaker(): void {
    this.consecutiveFailures = 0;
    this.breakerUntil = 0;
    if (this.breakerTimer) {
      clearTimeout(this.breakerTimer);
      this.breakerTimer = null;
    }
    this.pump();
  }

  /** 切换视频 / 切轨：撤销进行中与排队中的任务。 */
  clear(): void {
    this.generation += 1;
    this.controller.abort();
    this.controller = new AbortController();
    this.pending.clear();
    this.active = 0;
    this.consecutiveFailures = 0;
    this.breakerUntil = 0;
    this.lastLaunchAt = 0;
    if (this.breakerTimer) {
      clearTimeout(this.breakerTimer);
      this.breakerTimer = null;
    }
    if (this.paceTimer) {
      clearTimeout(this.paceTimer);
      this.paceTimer = null;
    }
  }

  dispose(): void {
    this.clear();
    this.disposed = true;
  }

  private resolveMinIntervalMs(): number {
    const raw =
      typeof this.options.minIntervalMs === 'function'
        ? this.options.minIntervalMs()
        : this.options.minIntervalMs;
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }

  private pump(): void {
    if (this.disposed) return;
    if (this.breakerActive) {
      this.scheduleBreakerRecovery();
      return;
    }

    while (this.active < this.options.concurrency && this.pending.size > 0) {
      const minInterval = this.resolveMinIntervalMs();
      if (minInterval > 0 && this.lastLaunchAt > 0) {
        const wait = this.lastLaunchAt + minInterval - Date.now();
        if (wait > 0) {
          this.schedulePace(wait);
          return;
        }
      }

      const batch = this.takeNextBatch();
      if (batch.length === 0) return;
      this.lastLaunchAt = Date.now();
      this.active += 1;
      void this.runBatch(batch, this.generation);
    }
  }

  private schedulePace(waitMs: number): void {
    if (this.paceTimer) return;
    this.paceTimer = setTimeout(() => {
      this.paceTimer = null;
      this.pump();
    }, waitMs);
  }

  private takeNextBatch(): PendingItem[] {
    if (this.pending.size === 0) return [];
    const sorted = [...this.pending.values()].sort((a, b) => a.priority - b.priority);
    const batch: PendingItem[] = [];
    let chars = 0;
    for (const item of sorted) {
      if (batch.length >= this.options.batchSize) break;
      const nextChars = chars + (batch.length > 0 ? 1 : 0) + item.text.length;
      if (batch.length > 0 && nextChars > this.options.maxBatchChars) break;
      batch.push(item);
      chars = nextChars;
      this.pending.delete(item.id);
    }
    return batch;
  }

  private async runBatch(batch: PendingItem[], generation: number): Promise<void> {
    const signal = this.controller.signal;
    try {
      const translations = await this.runWithRetry(batch, signal);
      if (generation !== this.generation || signal.aborted) return;
      if (!translations) return;
      this.consecutiveFailures = 0;
      for (let i = 0; i < batch.length; i += 1) {
        const item = batch[i];
        if (!item) continue;
        this.options.onResult(item.id, translations[i] ?? '');
      }
    } catch (error) {
      if (generation !== this.generation || signal.aborted) return;
      const err = error as Error;
      if (err.name === 'AbortError') return;
      this.consecutiveFailures += 1;
      for (const item of batch) {
        this.options.onError?.(item.id, err);
      }
      const tripImmediately = this.options.shouldTripBreakerImmediately?.(err) ?? false;
      if (
        !this.breakerActive &&
        (tripImmediately || this.consecutiveFailures >= this.options.breakerThreshold)
      ) {
        this.tripBreaker(err);
      }
    } finally {
      if (generation === this.generation) {
        this.active = Math.max(0, this.active - 1);
        this.pump();
      }
    }
  }

  private async executeBatch(batch: PendingItem[], signal: AbortSignal): Promise<string[]> {
    if (this.options.translateBatch) {
      const results = await this.options.translateBatch(
        batch.map((item) => item.text),
        signal,
      );
      if (results.length !== batch.length) {
        throw new Error('翻译结果数量不匹配');
      }
      return results;
    }
    const translate = this.options.translate!;
    const out: string[] = [];
    for (const item of batch) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      out.push(await translate(item.text, signal));
    }
    return out;
  }

  private async runWithRetry(
    batch: PendingItem[],
    signal: AbortSignal,
  ): Promise<string[] | undefined> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt <= this.options.maxRetries; attempt += 1) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      try {
        return await this.executeBatch(batch, signal);
      } catch (error) {
        const err = error as Error;
        if (err.name === 'AbortError') throw err;
        lastError = err;
        const retryable = this.options.isRetryable ? this.options.isRetryable(err) : true;
        if (!retryable || attempt >= this.options.maxRetries) break;
        const delay = this.options.retryDelaysMs[attempt] ?? 2000;
        const sleep = this.options.sleep ?? defaultSleep;
        await sleep(delay, signal);
      }
    }
    throw lastError ?? new Error('翻译失败');
  }

  private tripBreaker(lastError?: Error): void {
    this.breakerUntil = Date.now() + this.options.breakerCooldownMs;
    this.pending.clear();
    if (this.paceTimer) {
      clearTimeout(this.paceTimer);
      this.paceTimer = null;
    }
    this.options.onBreaker?.(this.breakerUntil, lastError);
    this.scheduleBreakerRecovery();
  }

  private scheduleBreakerRecovery(): void {
    if (this.breakerTimer) return;
    const wait = Math.max(0, this.breakerUntil - Date.now());
    this.breakerTimer = setTimeout(() => {
      this.breakerTimer = null;
      this.breakerUntil = 0;
      this.consecutiveFailures = 0;
      this.pump();
    }, wait);
  }
}
