import { useEffect, useRef } from 'react';
import { topModalLayer } from '../../utils/modalBehavior.js';
import { blockUnsavedDismissal } from '../../utils/unsavedChanges.js';
import { useMobileModalViewport } from '../../hooks/useMobileModalViewport.js';

export function ModalBackdrop({ onClose, disabled = false, children, className = '', mobileForm = false, ...props }) {
  const root = useRef(null), press = useRef(null), latest = useRef(null);
  latest.current = { onClose, disabled };
  useMobileModalViewport(root, mobileForm);
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!root.current.contains(document.activeElement)) root.current.querySelector('button:not(:disabled), input:not(:disabled), [tabindex="0"]')?.focus({ preventScroll: true });
    const keyDown = event => {
      if (event.defaultPrevented || topModalLayer() !== root.current) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        if (!latest.current.disabled && !blockUnsavedDismissal(root.current)) latest.current.onClose();
      }
      if (event.key === 'Tab') {
        const items = [...root.current.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], summary, [tabindex="0"]')]
          .filter(node => node.tabIndex >= 0 && node.getClientRects().length && !node.closest('[hidden], [inert]'));
        const first = items[0], last = items.at(-1);
        if (!first) event.preventDefault();
        else if (event.shiftKey && (document.activeElement === first || !root.current.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !root.current.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    const cancelPress = () => { press.current = null; };
    const outside = event => !root.current.firstElementChild?.contains(event.target);
    const pointerDown = event => {
      press.current = event.button === 0 && topModalLayer() === root.current && outside(event)
        ? { pointerId: event.pointerId, releasedOutside: false } : null;
    };
    const pointerUp = event => {
      if (press.current) press.current.releasedOutside = event.pointerId === press.current.pointerId && outside(event);
    };
    const click = event => {
      const candidate = press.current; press.current = null;
      if (!candidate?.releasedOutside || topModalLayer() !== root.current || !outside(event)) return;
      event.preventDefault(); event.stopPropagation();
      if (!latest.current.disabled && !blockUnsavedDismissal(root.current)) latest.current.onClose();
    };
    document.addEventListener('keydown', keyDown);
    document.addEventListener('pointerdown', pointerDown, true);
    document.addEventListener('pointerup', pointerUp, true);
    document.addEventListener('pointercancel', cancelPress, true);
    document.addEventListener('click', click, true);
    window.addEventListener('blur', cancelPress);
    return () => {
      document.removeEventListener('keydown', keyDown);
      document.removeEventListener('pointerdown', pointerDown, true);
      document.removeEventListener('pointerup', pointerUp, true);
      document.removeEventListener('pointercancel', cancelPress, true);
      document.removeEventListener('click', click, true);
      window.removeEventListener('blur', cancelPress);
      document.body.style.overflow = overflow;
      if (previous?.isConnected && !previous.disabled) previous.focus({ preventScroll: true });
    };
  }, []);
  return <div {...props} ref={root} className={className} data-modal-backdrop="" data-mobile-form={mobileForm ? '' : undefined} role="presentation">{children}</div>;
}
