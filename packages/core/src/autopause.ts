import type { CueIndex } from './cues';

export type AutoPausePhase = 'idle' | 'armed' | 'paused';

export const AUTO_PAUSE_EPSILON = 0.02;

/**
 * 句末自动暂停状态机：Idle → Armed(cueId) → PausedAt(cueId)。
 * 只处理正向跨过句末；seek / 手动播放 / 改倍速后由控制器重新武装。
 */
export class AutoPause {
  private enabled = true;
  private phase: AutoPausePhase = 'idle';
  private armedCue: { id: string; end: number } | null = null;

  get state(): AutoPausePhase {
    return this.phase;
  }

  get armedCueId(): string | null {
    return this.armedCue?.id ?? null;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean, index?: CueIndex, time?: number): void {
    this.enabled = enabled;
    if (!enabled) {
      this.phase = 'idle';
      this.armedCue = null;
      return;
    }
    if (index && time !== undefined) this.arm(index, time);
  }

  toggle(index: CueIndex, time: number): boolean {
    this.setEnabled(!this.enabled, index, time);
    return this.enabled;
  }

  /** 武装当前时间之后（含当前句）的句末。 */
  arm(index: CueIndex, time: number): void {
    if (!this.enabled) {
      this.phase = 'idle';
      this.armedCue = null;
      return;
    }
    const currentIndex = index.indexAt(time);
    let target = currentIndex >= 0 ? index.at(currentIndex) : undefined;

    if (!target || time >= target.end - AUTO_PAUSE_EPSILON) {
      const next = index.nextIndex(time);
      target = next >= 0 ? index.at(next) : undefined;
    }

    if (!target) {
      this.phase = 'idle';
      this.armedCue = null;
      return;
    }

    this.armedCue = { id: target.id, end: target.end };
    this.phase = 'armed';
  }

  /**
   * 每次 tick 调用。返回 true 表示本 tick 应执行暂停。
   * 重复 tick 不会重复触发（幂等）。
   */
  tick(time: number): boolean {
    if (!this.enabled || this.phase !== 'armed' || !this.armedCue) return false;
    if (time + AUTO_PAUSE_EPSILON >= this.armedCue.end) {
      this.phase = 'paused';
      return true;
    }
    return false;
  }

  /** 用户 seek 后重新武装。 */
  onSeek(index: CueIndex, time: number): void {
    if (!this.enabled) return;
    if (this.phase === 'paused') this.phase = 'idle';
    this.arm(index, time);
  }

  /** 播放（含从暂停恢复）后重新武装，避免在同一句末立即再次暂停。 */
  onPlay(index: CueIndex, time: number): void {
    if (!this.enabled) return;
    this.phase = 'idle';
    this.arm(index, time);
  }

  /** 用户手动暂停 → 回到 Idle；自动暂停 → 保持 Paused。 */
  onPause(byAutoPause: boolean): void {
    if (byAutoPause) {
      this.phase = 'paused';
      return;
    }
    if (this.phase !== 'paused') {
      this.phase = 'idle';
      this.armedCue = null;
    }
  }

  /** 改倍速后重新武装。 */
  onRateChange(index: CueIndex, time: number): void {
    if (!this.enabled) return;
    this.phase = 'idle';
    this.arm(index, time);
  }

  reset(): void {
    this.phase = 'idle';
    this.armedCue = null;
  }
}
