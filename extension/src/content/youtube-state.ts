export type YouTubeCaptionState = 'on' | 'off' | 'unknown';

const YOUTUBE_SKIP_SELECTORS = [
  '.ytp-skip-ad-button',
  '.ytp-ad-skip-button',
  '.ytp-ad-skip-button-modern',
  '.ytp-ad-skip-button-container button',
  '.ytp-ad-skip-button-slot button',
  '[id^="skip-button"] button',
  '[id^="skip-button"]',
  '[class*="skip-ad-button"]',
  '[class*="ad-skip-button"]',
];

const YOUTUBE_OVERLAY_CLOSE_SELECTORS = ['.ytp-ad-overlay-close-button'];

const BILIBILI_SKIP_SELECTORS = [
  '.bpx-player-ad-skip',
  '.bilibili-player-video-ad-skip',
  '.bpx-player-ad-skip-btn',
];

const SKIP_TEXT_RE = /^(?:跳过|跳过广告|skip(?:\s+ads?)?)$/i;

function isClickableVisible(element: HTMLElement): boolean {
  if ((element as HTMLButtonElement).disabled) return false;
  if (element.getAttribute('aria-disabled') === 'true') return false;
  const style = window.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') {
    return false;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function clickElementLikeUser(element: HTMLElement): void {
  const target = element.closest<HTMLElement>('button, [role="button"]') ?? element;
  const rect = target.getBoundingClientRect();
  const clientX = rect.left + rect.width / 2;
  const clientY = rect.top + rect.height / 2;
  const opts: MouseEventInit = {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX,
    clientY,
  };
  try {
    if (typeof PointerEvent === 'function') {
      target.dispatchEvent(new PointerEvent('pointerdown', opts));
    }
    target.dispatchEvent(new MouseEvent('mousedown', opts));
    if (typeof PointerEvent === 'function') {
      target.dispatchEvent(new PointerEvent('pointerup', opts));
    }
    target.dispatchEvent(new MouseEvent('mouseup', opts));
  } catch {
    // ignore
  }
  target.click();
}

/**
 * 检测 YouTube 播放器当前是否正在播放广告。
 */
export function isYouTubeAdShowing(doc: Document = document): boolean {
  const player = doc.getElementById('movie_player');
  if (!player) return false;
  return (
    player.classList.contains('ad-showing') ||
    player.classList.contains('ad-interrupting')
  );
}

/**
 * 尝试点击 YouTube 跳过广告按钮并关闭贴片横幅广告。
 */
export function tryClickYouTubeAdSkip(doc: Document = document): {
  clickedSkip: boolean;
  closedOverlay: boolean;
} {
  let closedOverlay = false;
  for (const selector of YOUTUBE_OVERLAY_CLOSE_SELECTORS) {
    const buttons = doc.querySelectorAll<HTMLElement>(selector);
    for (const button of buttons) {
      if (!isClickableVisible(button)) continue;
      clickElementLikeUser(button);
      closedOverlay = true;
    }
  }

  let clickedSkip = false;
  for (const selector of YOUTUBE_SKIP_SELECTORS) {
    const buttons = doc.querySelectorAll<HTMLElement>(selector);
    for (const button of buttons) {
      if (!isClickableVisible(button)) continue;
      clickElementLikeUser(button);
      clickedSkip = true;
      break;
    }
    if (clickedSkip) break;
  }

  // 兜底：在广告播放期间于播放器内匹配文本/aria-label 为「跳过」「Skip」的按钮
  if (!clickedSkip && isYouTubeAdShowing(doc)) {
    const player = doc.getElementById('movie_player');
    const candidates = player?.querySelectorAll<HTMLElement>(
      'button, [role="button"], [class*="skip-ad"], [class*="ad-skip"]',
    );
    if (candidates) {
      for (const btn of candidates) {
        if (!isClickableVisible(btn)) continue;
        const label = (btn.getAttribute('aria-label') || btn.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        if (SKIP_TEXT_RE.test(label) || label === '跳过广告') {
          clickElementLikeUser(btn);
          clickedSkip = true;
          break;
        }
      }
    }
  }

  return { clickedSkip, closedOverlay };
}

/**
 * 尝试点击 B 站播放器广告跳过按钮（如存在）。
 */
export function tryClickBilibiliAdSkip(doc: Document = document): boolean {
  for (const selector of BILIBILI_SKIP_SELECTORS) {
    const buttons = doc.querySelectorAll<HTMLElement>(selector);
    for (const button of buttons) {
      if (!isClickableVisible(button)) continue;
      clickElementLikeUser(button);
      return true;
    }
  }
  return false;
}

/**
 * 检测 YouTube 播放器原生字幕按钮当前是否处于打开状态。
 */
export function getYouTubeCaptionState(doc: Document = document): YouTubeCaptionState {
  const button = doc.querySelector<HTMLButtonElement>('#movie_player .ytp-subtitles-button');
  if (!button) return 'unknown';

  const unavailable =
    button.disabled ||
    button.getAttribute('aria-disabled') === 'true' ||
    button.style.display === 'none';
  if (unavailable) return 'off';

  const pressed = button.getAttribute('aria-pressed');
  if (pressed === 'true') return 'on';
  if (pressed === 'false') return 'off';
  return 'unknown';
}
