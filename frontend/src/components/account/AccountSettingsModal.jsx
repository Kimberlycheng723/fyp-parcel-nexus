import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AccountSettings } from './AccountSettings.jsx';
import { ModalBackdrop } from '../common/ModalBackdrop.jsx';
import { blockUnsavedDismissal } from '../../utils/unsavedChanges.js';

export function AccountSettingsModal({ onClose, returnFocus, initialSection, focusActiveSessions }) {
  const root = useRef(null), close = useRef(onClose);
  close.current = onClose;
  function dismiss() {
    if (root.current?.querySelector('.account-settings-page')?.getAttribute('aria-busy') !== 'true'
      && !blockUnsavedDismissal(root.current)) close.current();
  }
  useEffect(() => {
    const previous = returnFocus || document.activeElement;
    const shell = document.querySelector('.parcel-workspace-shell'), wasInert = shell?.inert;
    const overflow = document.body.style.overflow;
    if (shell) shell.inert = true;
    document.body.style.overflow = 'hidden';
    root.current?.querySelector('[role=tab][aria-selected=true], [data-settings-entry]')?.focus();
    return () => {
      if (shell) shell.inert = wasInert;
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [returnFocus]);
  return createPortal(<ModalBackdrop className="personal-settings-backdrop workspace-theme-surface" onClose={dismiss}>
    <section ref={root} className="personal-settings-dialog" role="dialog" aria-modal="true" aria-label="Settings" onKeyDown={event => {
      if (event.target.closest('dialog[open], [aria-modal=true]') !== root.current) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
      if (event.key === 'Tab') {
        const items = [...root.current.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')]
          .filter(item => item.tabIndex >= 0 && item.getClientRects().length && !item.closest('[hidden]'));
        const first = items[0], last = items.at(-1);
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }}><AccountSettings onClose={dismiss} initialSection={initialSection} focusActiveSessions={focusActiveSessions} /></section>
  </ModalBackdrop>, document.body);
}
