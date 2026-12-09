import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Virtualizer } from '@tanstack/react-virtual';
import {
  computeCascadeDelay,
  computeDeadzoneTarget,
  computeTeleprompterProgress,
  stepExpo,
  stepSpring,
  type Cue,
  type SidebarScrollEffect,
} from '@subjump/core';

const ANCHOR_RATIO = 0.44;
const MAX_FLIP_DISTANCE = 1400;
const SETTLE_POS_EPS = 0.08;
const SETTLE_VEL_EPS = 0.5;

export interface ScrollMotionRefs {
  expoFillRef: RefObject<HTMLDivElement | null>;
  expoBarRef: RefObject<HTMLDivElement | null>;
  expoTopRef: RefObject<HTMLDivElement | null>;
  expoBotRef: RefObject<HTMLDivElement | null>;
  stageWrapRef: RefObject<HTMLDivElement | null>;
  stageBgRef: RefObject<HTMLDivElement | null>;
  stageTopRef: RefObject<HTMLDivElement | null>;
  stageBotRef: RefObject<HTMLDivElement | null>;
  stagePinRef: RefObject<HTMLDivElement | null>;
  dzWrapRef: RefObject<HTMLDivElement | null>;
  dzCapsuleRef: RefObject<HTMLDivElement | null>;
  dzBarRef: RefObject<HTMLDivElement | null>;
}

export interface SubtitleScrollMotionOptions {
  effect: SidebarScrollEffect;
  listRef: RefObject<HTMLDivElement | null>;
  innerRef: RefObject<HTMLDivElement | null>;
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  activeVisibleIndex: number;
  activeCue: Cue | undefined;
  epochKey: string | number;
  activeRowMounted: boolean;
  rowCount: number;
  follow: boolean;
  paused: boolean;
  searching: boolean;
  rowSelector: string;
  progressBarSelector?: string;
  getPlaybackTime: () => number | null;
  layoutSignature: string;
}

interface CascadeRowSpring {
  y: number;
  v: number;
  delay: number;
}

interface MotionRuntime {
  rafId: number;
  lastTs: number;
  deltaY: number;
  deltaV: number;
  indY: number;
  indYv: number;
  indH: number;
  indHv: number;
  indReady: boolean;
  lensCenter: number;
  lensCenterV: number;
  lensH: number;
  lensHv: number;
  lensReady: boolean;
  tpStepPx: number;
  cascadeRows: Map<number, CascadeRowSpring>;
  prevIndex: number;
  prevEpoch: string | number;
  prevFollow: boolean;
  prevEffect: SidebarScrollEffect;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * 60/120fps GPU FLIP 字幕滚动引擎（支持 6 种动效，在线侧栏与离线视频库共享）。
 *
 * 核心原理：
 * 1. 切句时一次性同步更新 `scrollTop` 到目标锚点，并用增量 `deltaY` 通过 GPU `translate3d` 做零跳变 FLIP 补偿；
 * 2. 滚动动画全程不修改 `scrollTop`、不触发虚拟列表重渲、不触发 `height` 布局重排；
 * 3. 连续短句快速切换时保留当前动量（C¹ 连续），用户滚轮接管时瞬时把残余 `deltaY` 回写进 `scrollTop` 无缝脱管。
 */
export function useSubtitleScrollMotion(options: SubtitleScrollMotionOptions): {
  refs: ScrollMotionRefs;
  absorbAndStop: () => void;
} {
  const expoFillRef = useRef<HTMLDivElement | null>(null);
  const expoBarRef = useRef<HTMLDivElement | null>(null);
  const expoTopRef = useRef<HTMLDivElement | null>(null);
  const expoBotRef = useRef<HTMLDivElement | null>(null);

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const stageBgRef = useRef<HTMLDivElement | null>(null);
  const stageTopRef = useRef<HTMLDivElement | null>(null);
  const stageBotRef = useRef<HTMLDivElement | null>(null);
  const stagePinRef = useRef<HTMLDivElement | null>(null);

  const dzWrapRef = useRef<HTMLDivElement | null>(null);
  const dzCapsuleRef = useRef<HTMLDivElement | null>(null);
  const dzBarRef = useRef<HTMLDivElement | null>(null);

  const latestRef = useRef(options);
  latestRef.current = options;

  const rtRef = useRef<MotionRuntime>({
    rafId: 0,
    lastTs: 0,
    deltaY: 0,
    deltaV: 0,
    indY: 0,
    indYv: 0,
    indH: 64,
    indHv: 0,
    indReady: false,
    lensCenter: 180,
    lensCenterV: 0,
    lensH: 64,
    lensHv: 0,
    lensReady: false,
    tpStepPx: 72,
    cascadeRows: new Map(),
    prevIndex: -1,
    prevEpoch: '',
    prevFollow: false,
    prevEffect: options.effect,
  });

  const stopRaf = useCallback((): void => {
    const rt = rtRef.current;
    if (rt.rafId) {
      window.cancelAnimationFrame(rt.rafId);
      rt.rafId = 0;
    }
    rt.lastTs = 0;
  }, []);

  const clearRowVisuals = useCallback((): void => {
    const innerEl = latestRef.current.innerRef.current;
    if (!innerEl) return;
    innerEl.style.transform = '';
    const rows = innerEl.querySelectorAll<HTMLElement>(latestRef.current.rowSelector);
    for (const row of rows) {
      if (row.style.transform) row.style.transform = '';
      if (row.style.opacity) row.style.opacity = '';
    }
  }, []);

  const setViewportOverlayVisibility = useCallback((visible: boolean): void => {
    const stageWrap = stageWrapRef.current;
    if (stageWrap) stageWrap.style.opacity = visible ? '1' : '0';
    const dzWrap = dzWrapRef.current;
    if (dzWrap) dzWrap.style.opacity = visible ? '1' : '0';
  }, []);

  const paintExpoIndicator = useCallback((top: number, height: number, visible: boolean): void => {
    const opacity = visible ? '1' : '0';
    const sy = (Math.max(1, height) / 100).toFixed(5);
    const ty = top.toFixed(2);
    const bot = (top + height).toFixed(2);
    if (expoFillRef.current) {
      expoFillRef.current.style.opacity = opacity;
      expoFillRef.current.style.transform = `translate3d(0, ${ty}px, 0) scaleY(${sy})`;
    }
    if (expoBarRef.current) {
      expoBarRef.current.style.opacity = opacity;
      expoBarRef.current.style.transform = `translate3d(0, ${ty}px, 0) scaleY(${sy})`;
    }
    if (expoTopRef.current) {
      expoTopRef.current.style.opacity = opacity;
      expoTopRef.current.style.transform = `translate3d(0, ${ty}px, 0)`;
    }
    if (expoBotRef.current) {
      expoBotRef.current.style.opacity = opacity;
      expoBotRef.current.style.transform = `translate3d(0, ${bot}px, 0)`;
    }
  }, []);

  const paintStageLens = useCallback((center: number, height: number, visible: boolean): void => {
    const wrap = stageWrapRef.current;
    if (!wrap) return;
    wrap.style.opacity = visible ? '1' : '0';
    if (!visible) return;
    const top = center - height * 0.5;
    const bot = center + height * 0.5;
    const sy = (Math.max(1, height) / 100).toFixed(5);
    const pinH = Math.max(12, height - 16);
    if (stageBgRef.current) {
      stageBgRef.current.style.transform = `translate3d(0, ${top.toFixed(2)}px, 0) scaleY(${sy})`;
    }
    if (stageTopRef.current) {
      stageTopRef.current.style.transform = `translate3d(0, ${top.toFixed(2)}px, 0)`;
    }
    if (stageBotRef.current) {
      stageBotRef.current.style.transform = `translate3d(0, ${bot.toFixed(2)}px, 0)`;
    }
    if (stagePinRef.current) {
      stagePinRef.current.style.transform = `translate3d(0, ${(top + 8).toFixed(2)}px, 0) scaleY(${(pinH / 100).toFixed(5)})`;
    }
  }, []);

  const paintDeadzoneCapsule = useCallback(
    (docTop: number, height: number, scrollTop: number, deltaY: number, viewportH: number, visible: boolean): void => {
      const wrap = dzWrapRef.current;
      if (!wrap) return;
      if (!visible || viewportH <= 0) {
        wrap.style.opacity = '0';
        return;
      }
      const viewTop = docTop - scrollTop + deltaY;
      const viewBot = viewTop + height;
      if (viewBot < -20 || viewTop > viewportH + 20) {
        wrap.style.opacity = '0';
        return;
      }
      wrap.style.opacity = '1';
      const topInset = Math.max(0, viewTop + 3);
      const botInset = Math.max(0, viewportH - (viewBot - 3));
      if (dzCapsuleRef.current) {
        dzCapsuleRef.current.style.clipPath = `inset(${topInset.toFixed(2)}px 7px ${botInset.toFixed(2)}px 7px round 10px)`;
      }
      if (dzBarRef.current) {
        const barH = Math.max(10, height - 20);
        dzBarRef.current.style.transform = `translate3d(0, ${(viewTop + 10).toFixed(2)}px, 0) scaleY(${(barH / 100).toFixed(5)})`;
      }
    },
    [],
  );

  /** 用户手动接管滚动时：立即把残余视觉位移回写到真实 scrollTop，保证画面 0 跳动。 */
  const absorbAndStop = useCallback((): void => {
    stopRaf();
    const rt = rtRef.current;
    const { listRef, innerRef, activeVisibleIndex, effect } = latestRef.current;
    const listEl = listRef.current;

    let residual = rt.deltaY;
    if (effect === 'cascade') {
      const activeSpring = rt.cascadeRows.get(activeVisibleIndex);
      if (activeSpring) residual = activeSpring.y;
    }

    if (listEl && Math.abs(residual) >= 0.5) {
      const maxScroll = Math.max(0, listEl.scrollHeight - listEl.clientHeight);
      listEl.scrollTop = Math.max(0, Math.min(maxScroll, listEl.scrollTop - residual));
    }

    rt.deltaY = 0;
    rt.deltaV = 0;
    rt.indReady = false;
    rt.lensReady = false;
    rt.cascadeRows.clear();

    if (innerRef.current) {
      innerRef.current.style.transform = '';
    }
    clearRowVisuals();
    setViewportOverlayVisibility(false);
  }, [clearRowVisuals, setViewportOverlayVisibility, stopRaf]);

  const queryRow = useCallback((index: number): HTMLElement | null => {
    if (index < 0) return null;
    const innerEl = latestRef.current.innerRef.current;
    if (!innerEl) return null;
    return innerEl.querySelector<HTMLElement>(
      `${latestRef.current.rowSelector}[data-index="${index}"]`,
    );
  }, []);

  /** 刷新距离景深视觉（Spring / Stage / Teleprompter 共用；先全量读几何再批量写样式，避免布局抖动）。 */
  const applyDepthVisuals = useCallback(
    (anchorInDoc: number, isStage: boolean): void => {
      const { innerRef, rowSelector, activeVisibleIndex, follow, searching, effect } =
        latestRef.current;
      const innerEl = innerRef.current;
      if (!innerEl) return;
      const rows = innerEl.querySelectorAll<HTMLElement>(rowSelector);

      if (!follow || searching || activeVisibleIndex < 0) {
        for (const row of rows) {
          if (row.style.opacity) row.style.opacity = '';
          if (row.style.transform) row.style.transform = '';
        }
        return;
      }

      const measured: Array<{ row: HTMLElement; idx: number; center: number }> = [];
      for (const row of rows) {
        const idx = Number(row.dataset.index);
        if (!Number.isFinite(idx)) continue;
        measured.push({ row, idx, center: row.offsetTop + row.offsetHeight * 0.5 });
      }

      for (const { row, idx, center } of measured) {
        if (isStage) {
          const norm = Math.min(1, Math.abs(center - anchorInDoc) / 140);
          const focus = 1 - norm * norm;
          const op = 0.36 + focus * 0.64;
          const sc = 0.976 + focus * 0.036;
          row.style.opacity = op.toFixed(3);
          row.style.transform = `scale(${sc.toFixed(4)})`;
        } else {
          const isCur = idx === activeVisibleIndex;
          const dist = Math.abs(center - anchorInDoc) / 155;
          const op = isCur ? 1 : Math.max(0.35, 0.86 - dist * 0.34);
          row.style.opacity = op.toFixed(3);
          if (effect === 'spring') {
            const sc = isCur ? 1.012 : Math.max(0.98, 1 - dist * 0.012);
            row.style.transform = `scale(${sc.toFixed(4)})`;
          } else if (row.style.transform) {
            row.style.transform = '';
          }
        }
      }
    },
    [],
  );

  const ensureLoop = useCallback((): void => {
    const rt = rtRef.current;
    if (rt.rafId) return;

    const frame = (now: number): void => {
      rt.rafId = 0;
      const opts = latestRef.current;
      const listEl = opts.listRef.current;
      const innerEl = opts.innerRef.current;
      if (!listEl || !innerEl || !opts.follow || opts.searching || opts.activeVisibleIndex < 0) {
        rt.lastTs = 0;
        return;
      }

      const dt = rt.lastTs > 0 ? Math.min(0.05, Math.max(0.001, (now - rt.lastTs) / 1000)) : 1 / 60;
      rt.lastTs = now;

      const viewportH = listEl.clientHeight;
      const scrollTop = listEl.scrollTop;
      const activeRow = queryRow(opts.activeVisibleIndex);
      const activeTop = activeRow ? activeRow.offsetTop : rt.indY;
      const activeH = activeRow ? activeRow.offsetHeight : rt.indH;
      const activeCenter = activeTop + activeH * 0.5;
      let keepRunning = false;

      if (opts.effect === 'cascade') {
        innerEl.style.transform = '';
        const rows = innerEl.querySelectorAll<HTMLElement>(opts.rowSelector);
        const anchor = scrollTop + viewportH * ANCHOR_RATIO;
        let anyActive = false;

        // 读写分离：先批量读取几何位置，再批量写 transform / opacity，避免每行触发强制样式重算
        const measured: Array<{ row: HTMLElement; idx: number; center: number }> = [];
        for (const row of rows) {
          const idx = Number(row.dataset.index);
          if (!Number.isFinite(idx)) continue;
          measured.push({ row, idx, center: row.offsetTop + row.offsetHeight * 0.5 });
        }

        for (const { row, idx, center } of measured) {
          let sp = rt.cascadeRows.get(idx);
          if (!sp) {
            sp = { y: 0, v: 0, delay: 0 };
            rt.cascadeRows.set(idx, sp);
          }

          if (sp.delay > 0) {
            sp.delay = Math.max(0, sp.delay - dt);
            anyActive = true;
          } else if (Math.abs(sp.y) >= SETTLE_POS_EPS || Math.abs(sp.v) >= SETTLE_VEL_EPS) {
            const next = stepSpring(sp.y, sp.v, 0, 178, 25.2, dt);
            sp.y = next.value;
            sp.v = next.velocity;
            if (Math.abs(sp.y) >= SETTLE_POS_EPS || Math.abs(sp.v) >= SETTLE_VEL_EPS) {
              anyActive = true;
            } else {
              sp.y = 0;
              sp.v = 0;
            }
          }

          const isCur = idx === opts.activeVisibleIndex;
          const dist = Math.abs(center - anchor) / 160;
          const op = isCur ? 1 : Math.max(0.35, 0.86 - dist * 0.34);
          const sc = isCur ? 1.012 : 0.988;
          row.style.opacity = op.toFixed(3);
          row.style.transform = `translate3d(0, ${sp.y.toFixed(3)}px, 0) scale(${sc})`;
        }

        // 清理已卸载行的弹簧状态，避免长时间播放 Map 膨胀
        if (rt.cascadeRows.size > 80) {
          for (const key of rt.cascadeRows.keys()) {
            if (Math.abs(key - opts.activeVisibleIndex) > 30) {
              rt.cascadeRows.delete(key);
            }
          }
        }
        keepRunning = anyActive;
      } else if (opts.effect === 'spring') {
        const next = stepSpring(rt.deltaY, rt.deltaV, 0, 155, 24.4, dt);
        rt.deltaY = next.value;
        rt.deltaV = next.velocity;
        if (Math.abs(rt.deltaY) < SETTLE_POS_EPS && Math.abs(rt.deltaV) < SETTLE_VEL_EPS) {
          rt.deltaY = 0;
          rt.deltaV = 0;
        } else {
          keepRunning = true;
        }
        innerEl.style.transform =
          rt.deltaY === 0 ? '' : `translate3d(0, ${rt.deltaY.toFixed(3)}px, 0)`;
        applyDepthVisuals(scrollTop - rt.deltaY + viewportH * ANCHOR_RATIO, false);
      } else if (opts.effect === 'expo') {
        rt.deltaY = stepExpo(rt.deltaY, 0, 11.2, dt);
        if (Math.abs(rt.deltaY) < SETTLE_POS_EPS) {
          rt.deltaY = 0;
        } else {
          keepRunning = true;
        }
        innerEl.style.transform =
          rt.deltaY === 0 ? '' : `translate3d(0, ${rt.deltaY.toFixed(3)}px, 0)`;

        if (activeRow) {
          if (!rt.indReady || Math.abs(activeTop - rt.indY) > MAX_FLIP_DISTANCE) {
            rt.indY = activeTop;
            rt.indH = activeH;
            rt.indReady = true;
          } else {
            rt.indY = stepExpo(rt.indY, activeTop, 15.5, dt);
            rt.indH = stepExpo(rt.indH, activeH, 15.5, dt);
            if (Math.abs(activeTop - rt.indY) >= SETTLE_POS_EPS || Math.abs(activeH - rt.indH) >= SETTLE_POS_EPS) {
              keepRunning = true;
            } else {
              rt.indY = activeTop;
              rt.indH = activeH;
            }
          }
          paintExpoIndicator(rt.indY, rt.indH, true);
        } else {
          paintExpoIndicator(rt.indY, rt.indH, false);
        }
      } else if (opts.effect === 'stage') {
        const next = stepSpring(rt.deltaY, rt.deltaV, 0, 165, 25.5, dt);
        rt.deltaY = next.value;
        rt.deltaV = next.velocity;
        if (Math.abs(rt.deltaY) < SETTLE_POS_EPS && Math.abs(rt.deltaV) < SETTLE_VEL_EPS) {
          rt.deltaY = 0;
          rt.deltaV = 0;
        } else {
          keepRunning = true;
        }
        innerEl.style.transform =
          rt.deltaY === 0 ? '' : `translate3d(0, ${rt.deltaY.toFixed(3)}px, 0)`;

        const targetLensCenter = activeRow
          ? Math.max(activeH * 0.5 + 4, Math.min(viewportH - activeH * 0.5 - 4, activeCenter - scrollTop))
          : viewportH * ANCHOR_RATIO;
        const targetLensH = activeRow ? activeH : rt.lensH;

        if (!rt.lensReady) {
          rt.lensCenter = targetLensCenter;
          rt.lensCenterV = 0;
          rt.lensH = targetLensH;
          rt.lensHv = 0;
          rt.lensReady = true;
        } else {
          const nc = stepSpring(rt.lensCenter, rt.lensCenterV, targetLensCenter, 200, 27, dt);
          const nh = stepSpring(rt.lensH, rt.lensHv, targetLensH, 210, 28, dt);
          rt.lensCenter = nc.value;
          rt.lensCenterV = nc.velocity;
          rt.lensH = nh.value;
          rt.lensHv = nh.velocity;
          if (
            Math.abs(targetLensCenter - rt.lensCenter) >= SETTLE_POS_EPS ||
            Math.abs(rt.lensCenterV) >= SETTLE_VEL_EPS ||
            Math.abs(targetLensH - rt.lensH) >= SETTLE_POS_EPS ||
            Math.abs(rt.lensHv) >= SETTLE_VEL_EPS
          ) {
            keepRunning = true;
          } else {
            rt.lensCenter = targetLensCenter;
            rt.lensCenterV = 0;
            rt.lensH = targetLensH;
            rt.lensHv = 0;
          }
        }
        paintStageLens(rt.lensCenter, rt.lensH, Boolean(activeRow));
        applyDepthVisuals(scrollTop - rt.deltaY + rt.lensCenter, true);
      } else if (opts.effect === 'teleprompter') {
        const cue = opts.activeCue;
        const playbackTime = opts.getPlaybackTime();
        const p =
          cue && playbackTime !== null
            ? computeTeleprompterProgress(playbackTime, cue.start, cue.end)
            : 0;
        // 若接近列表底部不能再往下滚，则限制漂移量避免尾部越界空白
        const maxScroll = Math.max(0, listEl.scrollHeight - viewportH);
        const remainingScroll = Math.max(0, maxScroll - scrollTop);
        const targetDelta = -Math.min(rt.tpStepPx * p, remainingScroll);

        rt.deltaY = stepExpo(rt.deltaY, targetDelta, 7.2, dt);
        if (Math.abs(targetDelta - rt.deltaY) < SETTLE_POS_EPS) {
          rt.deltaY = targetDelta;
        } else {
          keepRunning = true;
        }
        innerEl.style.transform =
          Math.abs(rt.deltaY) < 0.05 ? '' : `translate3d(0, ${rt.deltaY.toFixed(3)}px, 0)`;

        applyDepthVisuals(scrollTop - rt.deltaY + viewportH * ANCHOR_RATIO, false);

        if (activeRow && opts.progressBarSelector) {
          const bar = activeRow.querySelector<HTMLElement>(opts.progressBarSelector);
          if (bar) {
            bar.style.transform = `scaleX(${p.toFixed(4)})`;
          }
        }
        // 播放期间保持每帧平滑漂移；暂停且已稳定时自动休眠零耗电
        if (!opts.paused && cue) {
          keepRunning = true;
        }
      } else if (opts.effect === 'deadzone') {
        const nextS = stepSpring(rt.deltaY, rt.deltaV, 0, 125, 22.5, dt);
        rt.deltaY = nextS.value;
        rt.deltaV = nextS.velocity;
        if (Math.abs(rt.deltaY) < SETTLE_POS_EPS && Math.abs(rt.deltaV) < SETTLE_VEL_EPS) {
          rt.deltaY = 0;
          rt.deltaV = 0;
        } else {
          keepRunning = true;
        }
        innerEl.style.transform =
          rt.deltaY === 0 ? '' : `translate3d(0, ${rt.deltaY.toFixed(3)}px, 0)`;

        if (activeRow) {
          if (!rt.indReady || Math.abs(activeTop - rt.indY) > MAX_FLIP_DISTANCE) {
            rt.indY = activeTop;
            rt.indYv = 0;
            rt.indH = activeH;
            rt.indHv = 0;
            rt.indReady = true;
          } else {
            const ny = stepSpring(rt.indY, rt.indYv, activeTop, 265, 31, dt);
            const nh = stepSpring(rt.indH, rt.indHv, activeH, 265, 31, dt);
            rt.indY = ny.value;
            rt.indYv = ny.velocity;
            rt.indH = nh.value;
            rt.indHv = nh.velocity;
            if (
              Math.abs(activeTop - rt.indY) >= SETTLE_POS_EPS ||
              Math.abs(rt.indYv) >= SETTLE_VEL_EPS ||
              Math.abs(activeH - rt.indH) >= SETTLE_POS_EPS ||
              Math.abs(rt.indHv) >= SETTLE_VEL_EPS
            ) {
              keepRunning = true;
            } else {
              rt.indY = activeTop;
              rt.indYv = 0;
              rt.indH = activeH;
              rt.indHv = 0;
            }
          }
          paintDeadzoneCapsule(rt.indY, rt.indH, scrollTop, rt.deltaY, viewportH, true);
        } else {
          paintDeadzoneCapsule(rt.indY, rt.indH, scrollTop, rt.deltaY, viewportH, false);
        }
      }

      if (keepRunning) {
        rt.rafId = window.requestAnimationFrame(frame);
      } else {
        rt.lastTs = 0;
      }
    };

    rt.rafId = window.requestAnimationFrame(frame);
  }, [applyDepthVisuals, paintDeadzoneCapsule, paintExpoIndicator, paintStageLens, queryRow]);

  // 切换动效模式时清理前一个模式的残留内联样式并立即对齐视觉状态
  useLayoutEffect(() => {
    const rt = rtRef.current;
    if (rt.prevEffect !== options.effect) {
      stopRaf();
      rt.prevEffect = options.effect;
      rt.deltaY = 0;
      rt.deltaV = 0;
      rt.indReady = false;
      rt.lensReady = false;
      rt.cascadeRows.clear();
      clearRowVisuals();
      paintExpoIndicator(0, 64, false);
      paintStageLens(180, 64, false);
      paintDeadzoneCapsule(0, 64, 0, 0, 0, false);
    }
  }, [
    options.effect,
    clearRowVisuals,
    paintDeadzoneCapsule,
    paintExpoIndicator,
    paintStageLens,
    stopRaf,
  ]);

  // 跟随状态切换、切句、布局变化时执行 FLIP 锚点更新并唤醒 GPU 动画循环
  useLayoutEffect(() => {
    const rt = rtRef.current;
    const {
      effect,
      listRef,
      innerRef,
      virtualizer,
      activeVisibleIndex,
      activeRowMounted,
      epochKey,
      rowCount,
      follow,
      searching,
    } = options;

    const sameEpoch = rt.prevEpoch === epochKey;
    const prevIndex = rt.prevIndex;
    const wasFollowing = rt.prevFollow;
    const activeRow = activeRowMounted ? queryRow(activeVisibleIndex) : null;

    if (!follow || searching || activeVisibleIndex < 0 || activeVisibleIndex >= rowCount) {
      rt.prevEpoch = epochKey;
      rt.prevIndex = activeVisibleIndex;
      rt.prevFollow = follow;
      stopRaf();
      if (!follow || searching) {
        clearRowVisuals();
        setViewportOverlayVisibility(false);
        if (effect === 'expo') {
          const row = queryRow(activeVisibleIndex);
          if (row) paintExpoIndicator(row.offsetTop, row.offsetHeight, true);
          else paintExpoIndicator(0, 64, false);
        }
      }
      return;
    }

    const listEl = listRef.current;
    const innerEl = innerRef.current;
    if (!listEl || !innerEl) return;

    const reduced = prefersReducedMotion();
    const viewportH = listEl.clientHeight;
    const maxScroll = Math.max(0, listEl.scrollHeight - viewportH);
    const prevScrollTop = listEl.scrollTop;

    // 目标行尚未挂入虚拟 DOM（远距离拖拽进度条等）：先由 virtualizer 瞬时定位，待挂入后下一帧完成精准对齐
    if (!activeRow) {
      rt.prevEpoch = epochKey;
      rt.prevIndex = -1;
      rt.prevFollow = follow;
      rt.deltaY = 0;
      rt.deltaV = 0;
      rt.cascadeRows.clear();
      rt.indReady = false;
      rt.lensReady = false;
      innerEl.style.transform = '';
      virtualizer.scrollToIndex(activeVisibleIndex, { align: 'center', behavior: 'auto' });
      return;
    }

    rt.prevEpoch = epochKey;
    rt.prevIndex = activeVisibleIndex;
    rt.prevFollow = follow;

    // 计算当前句在提词器模式下到下一句的步距
    if (effect === 'teleprompter') {
      const nextRow = queryRow(activeVisibleIndex + 1);
      if (nextRow) {
        const currCenter = activeRow.offsetTop + activeRow.offsetHeight * 0.5;
        const nextCenter = nextRow.offsetTop + nextRow.offsetHeight * 0.5;
        rt.tpStepPx = Math.max(24, Math.min(220, nextCenter - currCenter));
      } else {
        rt.tpStepPx = Math.max(24, Math.min(180, activeRow.offsetHeight));
      }
    }

    const canAnimateTransition = sameEpoch && prevIndex >= 0 && !reduced;
    const indexChanged = !sameEpoch || prevIndex !== activeVisibleIndex || !wasFollowing;

    const activeTop = activeRow.offsetTop;
    const activeH = activeRow.offsetHeight;
    const activeCenter = activeTop + activeH * 0.5;

    let desiredScrollTop = Math.max(0, Math.min(maxScroll, activeCenter - viewportH * ANCHOR_RATIO));
    if (effect === 'deadzone' && sameEpoch && wasFollowing && prevIndex >= 0) {
      const dz = computeDeadzoneTarget(activeTop, activeH, prevScrollTop, viewportH, maxScroll);
      desiredScrollTop = dz.scrollTop;
    }

    if (indexChanged) {
      const plannedJump = desiredScrollTop - prevScrollTop;
      const shouldFlip = canAnimateTransition && Math.abs(plannedJump) <= MAX_FLIP_DISTANCE;

      listEl.scrollTop = desiredScrollTop;
      const actualJump = listEl.scrollTop - prevScrollTop;

      if (shouldFlip && Math.abs(actualJump) >= 0.5) {
        if (effect === 'cascade') {
          const dir: 1 | -1 = activeVisibleIndex >= prevIndex ? 1 : -1;
          const jumpDist = Math.abs(activeVisibleIndex - prevIndex);
          const rows = innerEl.querySelectorAll<HTMLElement>(options.rowSelector);
          const anchor = listEl.scrollTop + viewportH * ANCHOR_RATIO;
          const measured: Array<{ row: HTMLElement; idx: number; center: number }> = [];
          for (const row of rows) {
            const idx = Number(row.dataset.index);
            if (!Number.isFinite(idx)) continue;
            measured.push({ row, idx, center: row.offsetTop + row.offsetHeight * 0.5 });
          }
          for (const { row, idx, center } of measured) {
            const prev = rt.cascadeRows.get(idx) ?? { y: 0, v: 0, delay: 0 };
            prev.y += actualJump;
            prev.delay = computeCascadeDelay(idx, activeVisibleIndex, dir, jumpDist);
            rt.cascadeRows.set(idx, prev);
            // 同步首帧写入 transform，防止在首次 rAF 前闪烁 1 帧
            const isCur = idx === activeVisibleIndex;
            const dist = Math.abs(center - anchor) / 160;
            const op = isCur ? 1 : Math.max(0.35, 0.86 - dist * 0.34);
            const sc = isCur ? 1.012 : 0.988;
            row.style.opacity = op.toFixed(3);
            row.style.transform = `translate3d(0, ${prev.y.toFixed(3)}px, 0) scale(${sc})`;
          }
        } else {
          rt.deltaY += actualJump;
          innerEl.style.transform = `translate3d(0, ${rt.deltaY.toFixed(3)}px, 0)`;
        }
      } else {
        rt.deltaY = 0;
        rt.deltaV = 0;
        rt.cascadeRows.clear();
        innerEl.style.transform = '';
      }
    }

    if (reduced) {
      rt.indY = activeTop;
      rt.indH = activeH;
      rt.indReady = true;
      if (effect === 'expo') paintExpoIndicator(activeTop, activeH, true);
      else if (effect === 'stage') {
        const lensCenter = Math.max(
          activeH * 0.5 + 4,
          Math.min(viewportH - activeH * 0.5 - 4, activeCenter - listEl.scrollTop),
        );
        paintStageLens(lensCenter, activeH, true);
        applyDepthVisuals(listEl.scrollTop + lensCenter, true);
      } else if (effect === 'deadzone') {
        paintDeadzoneCapsule(activeTop, activeH, listEl.scrollTop, 0, viewportH, true);
      } else if (effect === 'spring' || effect === 'cascade' || effect === 'teleprompter') {
        applyDepthVisuals(listEl.scrollTop + viewportH * ANCHOR_RATIO, false);
      }
      return;
    }

    ensureLoop();
  }, [
    options.effect,
    options.activeVisibleIndex,
    options.activeRowMounted,
    options.epochKey,
    options.rowCount,
    options.follow,
    options.paused,
    options.searching,
    options.layoutSignature,
    options.listRef,
    options.innerRef,
    options.virtualizer,
    options.rowSelector,
    applyDepthVisuals,
    clearRowVisuals,
    ensureLoop,
    paintDeadzoneCapsule,
    paintExpoIndicator,
    paintStageLens,
    queryRow,
    setViewportOverlayVisibility,
    stopRaf,
  ]);

  // 监听当前句高度（译文加载）或列表视口尺寸变化，自动重对齐高亮框与聚光窗
  useEffect(() => {
    if (typeof ResizeObserver !== 'function') return;
    const activeRow = queryRow(options.activeVisibleIndex);
    const listEl = options.listRef.current;
    if (!activeRow && !listEl) return;
    const ro = new ResizeObserver(() => {
      const cur = latestRef.current;
      if (!cur.follow || cur.searching) return;
      if (prefersReducedMotion()) {
        const list = cur.listRef.current;
        const row = queryRow(cur.activeVisibleIndex);
        if (!list || !row) return;
        const top = row.offsetTop;
        const h = row.offsetHeight;
        const vh = list.clientHeight;
        if (cur.effect === 'expo') paintExpoIndicator(top, h, true);
        else if (cur.effect === 'deadzone') paintDeadzoneCapsule(top, h, list.scrollTop, 0, vh, true);
        else if (cur.effect === 'stage') {
          const lensCenter = Math.max(h * 0.5 + 4, Math.min(vh - h * 0.5 - 4, top + h * 0.5 - list.scrollTop));
          paintStageLens(lensCenter, h, true);
          applyDepthVisuals(list.scrollTop + lensCenter, true);
        }
        return;
      }
      ensureLoop();
    });
    if (activeRow) ro.observe(activeRow);
    if (listEl) ro.observe(listEl);
    return () => ro.disconnect();
  }, [
    options.activeVisibleIndex,
    options.activeRowMounted,
    options.epochKey,
    options.effect,
    options.listRef,
    applyDepthVisuals,
    ensureLoop,
    paintDeadzoneCapsule,
    paintExpoIndicator,
    paintStageLens,
    queryRow,
  ]);

  // 卸载时清理 rAF
  useEffect(() => stopRaf, [stopRaf]);

  return {
    refs: {
      expoFillRef,
      expoBarRef,
      expoTopRef,
      expoBotRef,
      stageWrapRef,
      stageBgRef,
      stageTopRef,
      stageBotRef,
      stagePinRef,
      dzWrapRef,
      dzCapsuleRef,
      dzBarRef,
    },
    absorbAndStop,
  };
}
