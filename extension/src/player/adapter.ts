import type { PlayerAdapter, Site } from '@subjump/core';

const VIDEO_SELECTORS: Record<Site, string[]> = {
  youtube: [
    '#movie_player video.html5-main-video',
    '#movie_player video',
    'ytd-player video',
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

/** DOM 播放器适配器：缓存已连接的视频元素，仅在站点替换 DOM 时重新查找。 */
export class DomPlayerAdapter implements PlayerAdapter {
  private cachedVideo: HTMLVideoElement | null = null;

  constructor(private readonly site: Site) {}

  getVideo(): HTMLVideoElement | null {
    if (this.cachedVideo?.isConnected) return this.cachedVideo;
    this.cachedVideo = findVideoElement(this.site);
    return this.cachedVideo;
  }

  getTime(): number {
    return this.getVideo()?.currentTime ?? 0;
  }

  getDuration(): number {
    const duration = this.getVideo()?.duration;
    return typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : 0;
  }

  isPaused(): boolean {
    return this.getVideo()?.paused ?? true;
  }

  getRate(): number {
    return this.getVideo()?.playbackRate ?? 1;
  }

  seek(t: number): void {
    const video = this.getVideo();
    if (!video || !Number.isFinite(t)) return;
    const clamped = Math.max(0, t);
    const hasDuration = Number.isFinite(video.duration) && video.duration > 0;
    video.currentTime = hasDuration ? Math.min(clamped, Math.max(0, video.duration - 0.05)) : clamped;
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
