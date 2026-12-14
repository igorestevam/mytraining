import { useEffect } from 'react';
import type { ThemePreference } from '@/types';

/** Aplica o tema (escuro, claro ou do sistema) ao documento. */
export function useApplyTheme(pref: ThemePreference | undefined): void {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const p = pref ?? 'dark';
      const theme = p === 'system' ? (mq.matches ? 'light' : 'dark') : p;
      document.documentElement.dataset.theme = theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#F3F4F6' : '#0D0F11');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);
}
