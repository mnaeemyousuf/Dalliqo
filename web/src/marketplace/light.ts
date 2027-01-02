import { useEffect } from 'react';
import { applyTheme, useUi } from '@/store/ui';

/**
 * Public pages (marketplace, seller websites, portals) always render in the light theme, whatever
 * the visitor picked inside the app. The app theme comes back when they leave these pages.
 */
export function useForceLight(): void {
  useEffect(() => {
    const el = document.documentElement;
    el.classList.remove('dark');
    const mo = new MutationObserver(() => el.classList.contains('dark') && el.classList.remove('dark'));
    mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => {
      mo.disconnect();
      applyTheme(useUi.getState().theme);
    };
  }, []);
}
