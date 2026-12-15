import { useLayoutEffect } from 'react';

const smallScreen = '(max-width: 599px), (max-height: 500px) and (hover: none) and (pointer: coarse)';
const isTextField = element => element?.matches('textarea, input:not([type]), input:is([type=text], [type=email], [type=tel], [type=password], [type=search], [type=number], [type=url])');

export function useMobileModalViewport(ref, enabled = true) {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const node = ref.current;
    if (!enabled || !viewport || !node) return;
    const media = window.matchMedia(smallScreen);
    let frame;
    function update() {
      const keyboard = media.matches && Math.abs(viewport.scale - 1) < .01 && viewport.height < window.innerHeight - 80;
      if (!keyboard) {
        node.style.removeProperty('--modal-visible-height');
        node.style.removeProperty('--modal-keyboard-inset');
        return;
      }
      node.style.setProperty('--modal-visible-height', viewport.height + 'px');
      node.style.setProperty('--modal-keyboard-inset', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px');
      const field = document.activeElement;
      const body = field?.closest('.mobile-form-fields, .analytics-report-body');
      if (body && node.contains(body) && isTextField(field)) {
        const bounds = body.getBoundingClientRect(), box = field.getBoundingClientRect();
        if (box.bottom > bounds.bottom - 12) body.scrollTop += box.bottom - bounds.bottom + 12;
        else if (box.top < bounds.top + 12) body.scrollTop -= bounds.top + 12 - box.top;
      }
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    update();
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    node.addEventListener('focusin', schedule);
    media.addEventListener('change', schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      node.removeEventListener('focusin', schedule);
      media.removeEventListener('change', schedule);
    };
  }, [ref, enabled]);
}
