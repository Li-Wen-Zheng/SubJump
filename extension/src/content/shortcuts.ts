import type { ShortcutAction, ShortcutMap } from '@/storage/settings';
import { eventToShortcut } from '@/storage/settings';

export type ShortcutHandlers = Record<ShortcutAction, () => void>;

function isEditableTarget(target: EventTarget | null, path: EventTarget[]): boolean {
  const candidates = path.length > 0 ? path : target ? [target] : [];
  for (const candidate of candidates) {
    if (!(candidate instanceof HTMLElement)) continue;
    const tag = candidate.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (candidate.isContentEditable) return true;
    if (candidate.getAttribute('role') === 'textbox') return true;
  }
  return false;
}

export interface BindShortcutOptions {
  getMap: () => ShortcutMap;
  handlers: ShortcutHandlers;
  site: 'youtube' | 'bilibili';
}

/**
 * 页面内 capture 阶段快捷键。
 * 输入框、contenteditable、输入法组合态一律放行。
 */
export function bindShortcuts(options: BindShortcutOptions): () => void {
  const listener = (event: KeyboardEvent): void => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.defaultPrevented) return;

    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (isEditableTarget(event.target, path)) return;

    const binding = eventToShortcut(event);
    if (!binding) return;

    const map = options.getMap();
    let action: ShortcutAction | null = null;
    for (const [candidate, value] of Object.entries(map) as Array<[ShortcutAction, string]>) {
      if (value === binding) {
        action = candidate;
        break;
      }
    }
    if (!action) return;

    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    options.handlers[action]?.();
  };

  window.addEventListener('keydown', listener, true);
  return () => window.removeEventListener('keydown', listener, true);
}
