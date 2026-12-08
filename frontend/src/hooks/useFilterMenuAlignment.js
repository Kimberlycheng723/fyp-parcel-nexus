import { useLayoutEffect } from 'react';

export function useFilterMenuAlignment(ref, open, content) {
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const popup = ref.current;
    function align() {
      popup.style.removeProperty('--filter-menu-shift');
      const { left, right } = popup.getBoundingClientRect();
      const shift = left < 12 ? 12 - left : Math.min(0, document.documentElement.clientWidth - 12 - right);
      popup.style.setProperty('--filter-menu-shift', `${shift}px`);
    }
    align();
    window.addEventListener('resize', align);
    return () => window.removeEventListener('resize', align);
  }, [ref, open, content]);
}
