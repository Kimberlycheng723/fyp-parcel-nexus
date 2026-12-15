import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readWorkspaceTheme, saveWorkspaceTheme, workspaceThemeKey } from '../utils/workspaceTheme.js';

export function useWorkspaceTheme(userId, { lightWhenSignedOut = false } = {}) {
  const key = workspaceThemeKey(userId);
  const [choice, setChoice] = useState(() => ({ key, theme: readWorkspaceTheme(userId) }));
  const savedTheme = choice.key === key ? choice.theme : readWorkspaceTheme(userId);
  const theme = lightWhenSignedOut && !userId ? 'light' : savedTheme;
  const appliedTheme = useRef(null);

  // Applying before paint also themes dialogs rendered through portals.
  useLayoutEffect(() => {
    const root = document.documentElement;
    // Colour fades are paused while the theme switches, so controls change at once
    // instead of passing through grey between the light and dark colours.
    const switching = appliedTheme.current !== null && appliedTheme.current !== theme;
    appliedTheme.current = theme;
    let frame;
    if (switching) {
      root.dataset.themeSwitching = '';
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { delete root.dataset.themeSwitching; }); });
    }
    root.dataset.workspaceTheme = theme;
    return () => {
      cancelAnimationFrame(frame);
      delete root.dataset.themeSwitching;
      delete root.dataset.workspaceTheme;
    };
  }, [theme]);

  useEffect(() => {
    function syncTheme(event) {
      if (event.key === key || event.key === null) {
        setChoice({ key, theme: readWorkspaceTheme(userId) });
      }
    }
    window.addEventListener('storage', syncTheme);
    const local = () => setChoice({ key, theme: readWorkspaceTheme(userId) });
    window.addEventListener('parcel-nexus-theme-changed', local);
    return () => { window.removeEventListener('storage', syncTheme); window.removeEventListener('parcel-nexus-theme-changed', local); };
  }, [key, userId]);

  function setTheme(nextTheme) {
    if (nextTheme !== 'light' && nextTheme !== 'dark') return;
    setChoice({ key, theme: nextTheme });
    saveWorkspaceTheme(userId, nextTheme);
  }

  return [theme, setTheme];
}
