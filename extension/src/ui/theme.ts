import { useEffect, useState } from 'react';
import type { Site } from '@subjump/core';
import { loadSettings, watchSettings, type Settings } from '@/storage/settings';

export function detectSystemTheme(site?: Site): 'dark' | 'light' {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  if (typeof document !== 'undefined') {
    const html = document.documentElement;
    if (site === 'youtube' && html.hasAttribute('dark')) return 'dark';
    if (
      site === 'bilibili' &&
      (html.classList.contains('bili-dark') || html.getAttribute('data-theme') === 'dark')
    ) {
      return 'dark';
    }
  }
  return 'light';
}

export function useResolvedTheme(
  theme: Settings['theme'],
  site?: Site,
): 'dark' | 'light' {
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>(() =>
    detectSystemTheme(site),
  );

  useEffect(() => {
    if (theme !== 'auto') return;
    const sync = (): void => setSystemTheme(detectSystemTheme(site));
    sync();

    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    mq?.addEventListener('change', sync);
    return () => mq?.removeEventListener('change', sync);
  }, [theme, site]);

  if (theme === 'dark' || theme === 'light') return theme;
  return systemTheme;
}

/** 同步扩展页面（popup / options / library）的根主题，默认跟随系统配色。 */
export function useDocumentThemeSync(): 'dark' | 'light' {
  const [themeSetting, setThemeSetting] = useState<Settings['theme']>('auto');
  const resolved = useResolvedTheme(themeSetting);

  useEffect(() => {
    let active = true;
    void loadSettings().then((settings) => {
      if (active) setThemeSetting(settings.theme);
    });
    const unwatch = watchSettings((next) => setThemeSetting(next.theme));
    return () => {
      active = false;
      unwatch();
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = resolved;
  }, [resolved]);

  return resolved;
}
