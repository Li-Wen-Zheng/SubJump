import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';

/**
 * 鼠标移动时更新玻璃态按钮的局部径向扫光坐标（--sj-mx / --sj-my），
 * 全程直接写内联 CSS 变量，不触发 React 重渲染。
 */
export function handleGlassPointerMove(
  event: ReactPointerEvent<HTMLElement>,
  selector: string,
): void {
  const target = event.target as HTMLElement | null;
  const btn = target?.closest<HTMLElement>(selector);
  if (!btn) return;
  const rect = btn.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const mx = `${(((event.clientX - rect.left) / rect.width) * 100).toFixed(1)}%`;
  const my = `${(((event.clientY - rect.top) / rect.height) * 100).toFixed(1)}%`;
  btn.style.setProperty('--sj-mx', mx);
  btn.style.setProperty('--sj-my', my);
}

/**
 * 触发一次性的图标/元素微动效类名（例如重播逆时针旋转、循环 180° 翻转）。
 */
export function triggerButtonPulse(
  buttonEl: HTMLElement | null,
  animClass: string,
  targetSelector = 'svg',
): void {
  if (!buttonEl) return;
  const el = targetSelector ? buttonEl.querySelector<HTMLElement>(targetSelector) ?? buttonEl : buttonEl;
  el.classList.remove(animClass);
  // 强制回流以重置 CSS 关键帧，确保连续快速点击每次都能播完动效
  void el.getBoundingClientRect();
  el.classList.add(animClass);
}

/**
 * 计算原生 range 滑块当前的填充百分比 CSS 变量，供渐进填充轨道样式使用。
 */
export function rangePctStyle(value: number, min: number, max: number): CSSProperties {
  const span = max - min;
  const pct = span > 0 ? Math.min(100, Math.max(0, ((value - min) / span) * 100)) : 0;
  return { '--sj-range-pct': `${pct.toFixed(2)}%` } as CSSProperties;
}
