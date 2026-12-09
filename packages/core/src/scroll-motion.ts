export type SidebarScrollEffect =
  | 'cascade'
  | 'spring'
  | 'expo'
  | 'stage'
  | 'teleprompter'
  | 'deadzone';

export interface ScrollEffectOption {
  value: SidebarScrollEffect;
  label: string;
  shortLabel: string;
  description: string;
}

export const DEFAULT_SCROLL_EFFECT: SidebarScrollEffect = 'deadzone';

export const SIDEBAR_SCROLL_EFFECTS: ReadonlyArray<ScrollEffectOption> = [
  {
    value: 'deadzone',
    label: '舒适区静稳跟随（默认）',
    shortLabel: '舒适区稳',
    description: '视野舒适区内列表静止，仅玻璃胶囊丝滑切换。',
  },
  {
    value: 'cascade',
    label: '涟漪级联波浪',
    shortLabel: '级联波浪',
    description: '每行独立弹簧带微延迟级联上浮，灵动有呼吸感。',
  },
  {
    value: 'spring',
    label: '阻尼弹簧景深',
    shortLabel: '阻尼弹簧',
    description: '二阶临界阻尼弹簧 + 动量继承 + 远行渐隐景深。',
  },
  {
    value: 'expo',
    label: '极速磁吸滑轨',
    shortLabel: '磁吸滑轨',
    description: '保留经典左侧蓝条与通栏高亮，指数缓动帧级同步。',
  },
  {
    value: 'stage',
    label: '固定聚光灯滚筒',
    shortLabel: '聚光滚筒',
    description: '高亮焦点窗锁定黄金读区，字幕如胶片滑入点亮。',
  },
  {
    value: 'teleprompter',
    label: '提词器连续漂移',
    shortLabel: '连续漂移',
    description: '随语音播放进度亚像素匀速流动，附句内进度光丝。',
  },
];

export function normalizeScrollEffect(value: unknown): SidebarScrollEffect {
  if (
    value === 'cascade' ||
    value === 'spring' ||
    value === 'expo' ||
    value === 'stage' ||
    value === 'teleprompter' ||
    value === 'deadzone'
  ) {
    return value;
  }
  return DEFAULT_SCROLL_EFFECT;
}

export interface SpringState {
  value: number;
  velocity: number;
}

/** 四子步半隐式欧拉二阶弹簧积分，确保 60Hz/120Hz/240Hz 下物理表现一致且绝不发散。 */
export function stepSpring(
  value: number,
  velocity: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): SpringState {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const substeps = 4;
  const h = clampedDt / substeps;
  let y = value;
  let v = velocity;
  for (let i = 0; i < substeps; i += 1) {
    const acc = stiffness * (target - y) - damping * v;
    v += acc * h;
    y += v * h;
  }
  return { value: y, velocity: v };
}

/** 帧率无关的指数平滑衰减。 */
export function stepExpo(value: number, target: number, lambda: number, dt: number): number {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  return value + (target - value) * (1 - Math.exp(-lambda * clampedDt));
}

/** 计算「舒适区静稳跟随」模式的目标滚动偏移：视野安全区内完全不滚动，出界后一次性温和换页。 */
export function computeDeadzoneTarget(
  rowTop: number,
  rowHeight: number,
  currentScrollTop: number,
  viewportHeight: number,
  maxScroll: number,
): { scrollTop: number; shouldScroll: boolean } {
  const safeTop = viewportHeight * 0.2;
  const safeBottom = viewportHeight * 0.7;
  const relTop = rowTop - currentScrollTop;
  const relBottom = relTop + rowHeight;

  if (relTop >= safeTop && relBottom <= safeBottom) {
    return { scrollTop: currentScrollTop, shouldScroll: false };
  }
  const desired = Math.max(0, Math.min(maxScroll, rowTop - viewportHeight * 0.24));
  return {
    scrollTop: desired,
    shouldScroll: Math.abs(desired - currentScrollTop) >= 1,
  };
}

/** 计算「涟漪级联波浪」单行微延迟（秒）：当前句优先启动，后续行按距离波浪接力。 */
export function computeCascadeDelay(
  rowIndex: number,
  activeIndex: number,
  direction: 1 | -1,
  jumpDistance: number,
): number {
  const stepSec = jumpDistance > 3 ? 0.011 : 0.023;
  const delta = (rowIndex - activeIndex) * direction;
  const stepsAway = delta >= 0 ? delta : Math.abs(delta) * 0.72;
  return Math.min(0.15, stepsAway * stepSec);
}

/** 计算「提词器连续漂移」当前句内归一化进度 [0, 1]。 */
export function computeTeleprompterProgress(
  currentTime: number,
  cueStart: number,
  cueEnd: number,
): number {
  const duration = Math.max(0.25, cueEnd - cueStart);
  return Math.max(0, Math.min(1, (currentTime - cueStart) / duration));
}
