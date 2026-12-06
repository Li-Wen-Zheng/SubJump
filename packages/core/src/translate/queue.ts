export interface TranslationQueueItem {
  id: string;
  text: string;
  /** 越小越优先（例如距离当前句的距离）。 */
  priority?: number;
}

export interface TranslationQueueOptions {
  concurrency?: number;
  maxRetries?: number;
  retryDelaysMs?: readonly number[];
  breakerThreshold?: number;
  breakerCooldownMs?: number;
  translate: (text: string, signal: AbortSignal) => Promise<string>;
  onResult: (id: string, translated: string) => void;
  onError?: (id: string, error: Error) => void;
  onBreaker?: (until: number) => void;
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
 * 翻译调度：优先级队列 + 并发上限 + 重试 + 熔断 + 可整体中止。
 * 平移窗口由调用方通过 reprioritize 调整。
 */
export class TranslationQueue {
  private readonly options: Required<
    Pick<
      TranslationQueueOptions,
      'concurrency' | 'maxRetries' | 'retryDelaysMs' | 'breakerThreshold' | 'breakerCooldownMs'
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
  private disposed = false;

  constructor(options: TranslationQueueOptions) {
    this.options = {
      ...options,
      concurrency: options.concurrency ?? 3,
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

  /** 切换视频 / 切轨：撤销进行中与排队中的任务。 */
  clear(): void {
    this.generation += 1;
    this.controller.abort();
    this.controller = new AbortController();
    this.pending.clear();
    this.active = 0;
    this.consecutiveFailures = 0;
    this.breakerUntil = 0;
    if (this.breakerTimer) {
      clearTimeout(this.breakerTimer);
      this.breakerTimer = null;
    }
  }

  dispose(): void {
    this.clear();
    this.disposed = true;
  }

  private pump(): void {
    if (this.disposed) return;
    if (this.breakerActive) {
      this.scheduleBreakerRecovery();
      return;
    }

    while (this.active < this.options.concurrency && this.pending.size > 0) {
      const next = this.takeNext();
      if (!next) return;
      this.active += 1;
      void this.run(next, this.generation);
    }
  }

  private takeNext(): PendingItem | null {
    let best: PendingItem | null = null;
    for (const item of this.pending.values()) {
      if (!best || item.priority < best.priority) best = item;
    }
    if (!best) return null;
    this.pending.delete(best.id);
    return best;
  }

  private async run(item: PendingItem, generation: number): Promise<void> {
    const signal = this.controller.signal;
    try {
      const translated = await this.runWithRetry(item, signal);
      if (generation !== this.generation || signal.aborted) return;
      if (translated === undefined) return;
      this.consecutiveFailures = 0;
      this.options.onResult(item.id, translated);
    } catch (error) {
      if (generation !== this.generation || signal.aborted) return;
      if ((error as Error).name === 'AbortError') return;
      this.consecutiveFailures += 1;
      this.options.onError?.(item.id, error as Error);
      if (this.consecutiveFailures >= this.options.breakerThreshold) {
        this.tripBreaker();
      }
    } finally {
      if (generation === this.generation) {
        this.active = Math.max(0, this.active - 1);
        this.pump();
      }
    }
  }

  private async runWithRetry(item: PendingItem, signal: AbortSignal): Promise<string | undefined> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt <= this.options.maxRetries; attempt += 1) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      try {
        return await this.options.translate(item.text, signal);
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
        lastError = error as Error;
        if (attempt < this.options.maxRetries) {
          const delay = this.options.retryDelaysMs[attempt] ?? 2000;
          const sleep = this.options.sleep ?? defaultSleep;
          await sleep(delay, signal);
        }
      }
    }
    throw lastError ?? new Error('翻译失败');
  }

  private tripBreaker(): void {
    this.breakerUntil = Date.now() + this.options.breakerCooldownMs;
    this.pending.clear();
    this.options.onBreaker?.(this.breakerUntil);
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
