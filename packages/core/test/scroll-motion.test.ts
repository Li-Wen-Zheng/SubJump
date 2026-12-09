import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCROLL_EFFECT,
  SIDEBAR_SCROLL_EFFECTS,
  computeCascadeDelay,
  computeDeadzoneTarget,
  computeTeleprompterProgress,
  normalizeScrollEffect,
  stepExpo,
  stepSpring,
} from '../src/scroll-motion';

describe('scroll-motion catalog & normalization', () => {
  it('defaults to deadzone (舒适区静稳跟随) and exposes all 6 effects', () => {
    expect(DEFAULT_SCROLL_EFFECT).toBe('deadzone');
    expect(SIDEBAR_SCROLL_EFFECTS.map((o) => o.value)).toEqual([
      'deadzone',
      'cascade',
      'spring',
      'expo',
      'stage',
      'teleprompter',
    ]);
    expect(SIDEBAR_SCROLL_EFFECTS[0]?.shortLabel).toBe('舒适区稳');
  });

  it('normalizes valid values and falls back safely to deadzone', () => {
    expect(normalizeScrollEffect('cascade')).toBe('cascade');
    expect(normalizeScrollEffect('spring')).toBe('spring');
    expect(normalizeScrollEffect('expo')).toBe('expo');
    expect(normalizeScrollEffect('stage')).toBe('stage');
    expect(normalizeScrollEffect('teleprompter')).toBe('teleprompter');
    expect(normalizeScrollEffect('deadzone')).toBe('deadzone');
    expect(normalizeScrollEffect('unknown')).toBe('deadzone');
    expect(normalizeScrollEffect(undefined)).toBe('deadzone');
    expect(normalizeScrollEffect(123)).toBe('deadzone');
  });
});

describe('scroll-motion physics primitives', () => {
  it('stepSpring converges smoothly and stays consistent across 60Hz vs 120Hz', () => {
    let s60 = { value: 120, velocity: 0 };
    for (let i = 0; i < 60; i += 1) {
      s60 = stepSpring(s60.value, s60.velocity, 0, 165, 25.2, 1 / 60);
    }

    let s120 = { value: 120, velocity: 0 };
    for (let i = 0; i < 120; i += 1) {
      s120 = stepSpring(s120.value, s120.velocity, 0, 165, 25.2, 1 / 120);
    }

    expect(Math.abs(s60.value)).toBeLessThan(0.2);
    expect(Math.abs(s120.value)).toBeLessThan(0.2);
    expect(Math.abs(s60.value - s120.value)).toBeLessThan(0.05);
  });

  it('stepExpo is frame-rate independent', () => {
    let v60 = 100;
    for (let i = 0; i < 30; i += 1) v60 = stepExpo(v60, 0, 11.2, 1 / 60);

    let v120 = 100;
    for (let i = 0; i < 60; i += 1) v120 = stepExpo(v120, 0, 11.2, 1 / 120);

    expect(Math.abs(v60 - v120)).toBeLessThan(1e-9);
    expect(v60).toBeLessThan(1);
  });

  it('computeDeadzoneTarget keeps scroll steady inside comfort band and shifts outside', () => {
    // Viewport 500px -> safe band [100, 350]
    const inside = computeDeadzoneTarget(1200, 70, 1000, 500, 3000);
    expect(inside.shouldScroll).toBe(false);
    expect(inside.scrollTop).toBe(1000);

    // Row bottom = 1390 - 1000 = 390 > 350 -> scrolls row to 24% (120px)
    const below = computeDeadzoneTarget(1320, 70, 1000, 500, 3000);
    expect(below.shouldScroll).toBe(true);
    expect(below.scrollTop).toBe(1200);
  });

  it('computeCascadeDelay prioritizes active cue and caps maximum wave lag', () => {
    expect(computeCascadeDelay(5, 5, 1, 1)).toBe(0);
    expect(computeCascadeDelay(6, 5, 1, 1)).toBeCloseTo(0.023, 5);
    expect(computeCascadeDelay(7, 5, 1, 1)).toBeGreaterThan(computeCascadeDelay(6, 5, 1, 1));
    expect(computeCascadeDelay(30, 5, 1, 1)).toBeLessThanOrEqual(0.15);
    // Larger jumps compress stagger delay
    expect(computeCascadeDelay(6, 5, 1, 10)).toBeLessThan(computeCascadeDelay(6, 5, 1, 1));
  });

  it('computeTeleprompterProgress clamps to [0, 1] and handles tiny durations safely', () => {
    expect(computeTeleprompterProgress(10, 10, 14)).toBe(0);
    expect(computeTeleprompterProgress(12, 10, 14)).toBe(0.5);
    expect(computeTeleprompterProgress(16, 10, 14)).toBe(1);
    expect(computeTeleprompterProgress(8, 10, 14)).toBe(0);
    // Zero-duration cue does not return NaN
    expect(Number.isFinite(computeTeleprompterProgress(10.1, 10, 10))).toBe(true);
  });
});
