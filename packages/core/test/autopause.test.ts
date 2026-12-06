import { describe, expect, it } from 'vitest';
import { AutoPause, CueIndex } from '../src';
import type { Cue } from '../src';

const cues: Cue[] = [
  { id: 'c0', start: 0, end: 2, text: 'one' },
  { id: 'c1', start: 2.5, end: 4, text: 'two' },
  { id: 'c2', start: 5, end: 7, text: 'three' },
];
const index = new CueIndex(cues);

describe('AutoPause', () => {
  it('Arm 当前句并在跨过句末时触发一次', () => {
    const auto = new AutoPause();
    auto.arm(index, 0.5);
    expect(auto.state).toBe('armed');
    expect(auto.armedCueId).toBe('c0');

    expect(auto.tick(1.9)).toBe(false);
    expect(auto.tick(2.0)).toBe(true);
    expect(auto.state).toBe('paused');
    expect(auto.tick(2.1)).toBe(false);
    expect(auto.tick(2.1)).toBe(false);
  });

  it('句间空隙时武装下一句', () => {
    const auto = new AutoPause();
    auto.arm(index, 2.2);
    expect(auto.armedCueId).toBe('c1');
    expect(auto.tick(3.9)).toBe(false);
    expect(auto.tick(4.0)).toBe(true);
  });

  it('关闭后不再触发', () => {
    const auto = new AutoPause();
    auto.setEnabled(false);
    auto.arm(index, 0.5);
    expect(auto.tick(10)).toBe(false);
    expect(auto.state).toBe('idle');
  });

  it('自动暂停后按播放继续，不会在同一句末重复暂停', () => {
    const auto = new AutoPause();
    auto.arm(index, 0.5);
    expect(auto.tick(2)).toBe(true);
    auto.onPause(true);
    expect(auto.state).toBe('paused');

    auto.onPlay(index, 2);
    expect(auto.state).toBe('armed');
    expect(auto.armedCueId).toBe('c1');
  });

  it('seek 后重新武装', () => {
    const auto = new AutoPause();
    auto.arm(index, 0.5);
    auto.tick(2);
    expect(auto.state).toBe('paused');
    auto.onSeek(index, 5.2);
    expect(auto.state).toBe('armed');
    expect(auto.armedCueId).toBe('c2');
  });

  it('手动暂停回到 Idle', () => {
    const auto = new AutoPause();
    auto.arm(index, 0.5);
    auto.onPause(false);
    expect(auto.state).toBe('idle');
    expect(auto.tick(2)).toBe(false);
  });

  it('最后一句之后无目标时保持 idle', () => {
    const auto = new AutoPause();
    auto.arm(index, 7.2);
    expect(auto.state).toBe('idle');
    expect(auto.tick(99)).toBe(false);
  });
});
