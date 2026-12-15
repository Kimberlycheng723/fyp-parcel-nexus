import { useLayoutEffect } from 'react';

// Page components remount the shell; retain the visible position for the next route.
const lastSelections = {};

export function useSidebarIndicator(navRef, { path, role, collapsed, open, horizontal = false, scope = 'workspace', tablist = false }) {
  useLayoutEffect(() => {
    const nav = navRef.current;
    const indicator = nav?.querySelector('.liquid-nav-indicator');
    if (!indicator) return undefined;
    const axis = horizontal ? 'X' : 'Y';
    const size = horizontal ? 'width' : 'height';
    const cacheKey = scope + axis;
    const activeSelector = tablist ? '[aria-selected="true"]' : horizontal ? '[aria-current="page"], .is-active' : '[aria-current="page"]';
    let disposed = false;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function position(initial = false) {
      if (disposed) return;
      const active = nav.querySelector(activeSelector);
      if (!active || !active.getClientRects().length) { indicator.hidden = true; return; }
      const target = { offset: horizontal ? active.offsetLeft : active.offsetTop, size: horizontal ? active.offsetWidth : active.offsetHeight };
      if (initial || indicator.hidden) {
        const lastSelection = lastSelections[cacheKey];
        const previous = lastSelection?.role === role
          && performance.now() - lastSelection.at < 1500 && !reduced.matches ? lastSelection : target;
        indicator.style.transition = 'none';
        indicator.style.transform = `translate${axis}(${previous.offset}px)`;
        indicator.style[size] = previous.size + 'px';
        indicator.hidden = false;
        indicator.getBoundingClientRect();
        indicator.style.removeProperty('transition');
      }
      indicator.style.transform = `translate${axis}(${target.offset}px)`;
      indicator.style[size] = target.size + 'px';
      lastSelections[cacheKey] = { ...target, role, at: performance.now() };
    }
    position(true);
    const observer = new ResizeObserver(() => position());
    observer.observe(nav);
    nav.querySelectorAll(horizontal || tablist ? ':scope > button' : '.nav-item').forEach(node => observer.observe(node));
    const resize = () => position();
    window.addEventListener('resize', resize);
    document.fonts.ready.then(resize);
    return () => {
      if (!indicator.hidden && nav.getClientRects().length) {
        const style = getComputedStyle(indicator);
        const matrix = new DOMMatrixReadOnly(style.transform);
        lastSelections[cacheKey] = { role, offset: horizontal ? matrix.m41 : matrix.m42,
          size: parseFloat(style[size]), at: performance.now() };
      }
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [navRef, path, role, collapsed, open, horizontal, scope, tablist]);
}
