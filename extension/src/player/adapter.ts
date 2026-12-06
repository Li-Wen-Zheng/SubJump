import type { PlayerAdapter, Site } from '@subjump/core';

const VIDEO_SELECTORS: Record<Site, string[]> = {
  youtube: [
    '#movie_player video.html5-main-video',
    '#movie_player video',
    'ytd-player video',
    'video',
  ],
  bilibili: [
    '.bpx-player-video-wrap video',
    '#bilibili-player video',
    '.bilibili-player-video video',
    'video',
  ],
};

export function findVideoElement(site: Site): HTMLVideoElement | null {
  for (const selector of VIDEO_SELECTORS[site]) {
    const element = document.querySelector<HTMLVideoElement>(selector);
    if (element) return element;
  }
  return null;
}

export function waitForVideo(site: Site, timeoutMs = 20_000): Promise<HTMLVideoElement | null> {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = (): void => {
      const video = findVideoElement(site);
      if (video) {
        resolve(video);
        return;
      }
      if (Date.now() - started >= timeoutMs) {
        resolve(null);
        return;
      }
      window.setTimeout(check, 250);
    };
    check();
  });
}

/** DOM 播放器适配器：视频元素可能被站点替换，每次访问重新查找。 */
export class DomPlayerAdapter implements PlayerAdapter {
  constructor(private readonly site: Site) {}

  getVideo(): HTMLVideoElement | null {
    return findVideoElement(this.site);
  }

  getTime(): number {
    return this.getVideo()?.currentTime ?? 0;
  }

  getDuration(): number {
    return this.getVideo()?.duration ?? 0;
  }

  isPaused(): boolean {
    return this.getVideo()?.paused ?? true;
  }

  getRate(): number {
    return this.getVideo()?.playbackRate ?? 1;
  }

  seek(t: number): void {
    const video = this.getVideo();
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : t;
    video.currentTime = Math.min(Math.max(0, t), Math.max(0, duration - 0.05));
  }

  play(): void {
    void this.getVideo()?.play().catch(() => {});
  }

  pause(): void {
    this.getVideo()?.pause();
  }

  setRate(rate: number): void {
    const video = this.getVideo();
    if (!video) return;
    video.playbackRate = Math.min(2, Math.max(0.25, rate));
  }

  onTick(cb: (time: number) => void): () => void {
    let frame = 0;
    let disposed = false;
    const loop = (): void => {
      if (disposed) return;
      const video = this.getVideo();
      if (video) cb(video.currentTime);
      frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
    };
  }

  onFullscreenChange(cb: () => void): () => void {
    const webkitEvent = 'webkitfullscreenchange';
    const listener = (): void => cb();
    document.addEventListener('fullscreenchange', listener);
    document.addEventListener(webkitEvent, listener);
    return () => {
      document.removeEventListener('fullscreenchange', listener);
      document.removeEventListener(webkitEvent, listener);
    };
  }
}
