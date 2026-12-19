import { useEffect, useState, useCallback } from 'react';
import { THEME_TRANSITION_ENABLED } from '../config';

const STORAGE_KEY = 'sat07-theme';

export function useTheme() {
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const root = document.documentElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (THEME_TRANSITION_ENABLED && !reduced) {
      root.setAttribute('data-theme-transitioning', 'true');
      window.clearTimeout(window.__sat07ThemeTimer);
      window.__sat07ThemeTimer = window.setTimeout(() => {
        root.removeAttribute('data-theme-transitioning');
      }, 220);
    }
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, setTheme, toggleTheme };
}
