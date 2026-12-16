import { blockUnsavedDismissal } from './unsavedChanges.js';

const nativeOpeningOrder = new WeakMap();
let nativeSequence = 0;

export function topModalLayer() {
  const visible = node => node.getClientRects().length && !node.closest('[inert], [hidden]');
  const native = [...document.querySelectorAll('dialog:modal')].filter(visible)
    .sort((a, b) => (nativeOpeningOrder.get(a) || 0) - (nativeOpeningOrder.get(b) || 0)).at(-1);
  const overlays = [...document.querySelectorAll('[data-modal-backdrop]')].filter(visible);
  return native ? overlays.filter(node => native.contains(node)).at(-1) || native : overlays.at(-1);
}

function outsideDialog(event, dialog) {
  const box = dialog.getBoundingClientRect();
  return event.target === dialog && (event.clientX < box.left || event.clientX > box.right
    || event.clientY < box.top || event.clientY > box.bottom);
}

// Native dialogs already handle Escape; route backdrop clicks through the same cancel event.
export function installNativeModalDismissal() {
  let press = null;
  const opening = event => {
    if (event.target.tagName === 'DIALOG' && event.newState === 'open') nativeOpeningOrder.set(event.target, ++nativeSequence);
  };
  const down = event => {
    const dialog = topModalLayer();
    press = event.button === 0 && dialog?.tagName === 'DIALOG' && outsideDialog(event, dialog)
      ? { dialog, pointerId: event.pointerId, releasedOutside: false } : null;
  };
  const up = event => {
    if (press) press.releasedOutside = event.pointerId === press.pointerId && outsideDialog(event, press.dialog);
  };
  const cancel = () => { press = null; };
  const guardCancel = event => {
    if (event.target.tagName === 'DIALOG' && blockUnsavedDismissal(event.target)) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  };
  const click = event => {
    const candidate = press; press = null;
    if (!candidate?.releasedOutside || topModalLayer() !== candidate.dialog || !outsideDialog(event, candidate.dialog)) return;
    event.preventDefault(); event.stopPropagation();
    if (candidate.dialog.dispatchEvent(new Event('cancel', { cancelable: true })) && candidate.dialog.isConnected) candidate.dialog.close();
  };
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('cancel', guardCancel, true);
  document.addEventListener('beforetoggle', opening, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', cancel, true);
  document.addEventListener('click', click, true);
  window.addEventListener('blur', cancel);
  return () => {
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('cancel', guardCancel, true);
    document.removeEventListener('beforetoggle', opening, true);
    document.removeEventListener('pointerup', up, true);
    document.removeEventListener('pointercancel', cancel, true);
    document.removeEventListener('click', click, true);
    window.removeEventListener('blur', cancel);
  };
}
