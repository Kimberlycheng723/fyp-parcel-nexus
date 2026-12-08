const nudgeAnimations = new WeakMap();

export function hasUnsavedChanges(root) {
  return Boolean(root?.matches('[data-unsaved-changes="true"]')
    || root?.querySelector('[data-unsaved-changes="true"]'));
}

export function blockUnsavedDismissal(root) {
  if (!root) return false;
  const busy = root.matches('[data-unsaved-busy="true"]') || root.querySelector('[data-unsaved-busy="true"]');
  if (!busy && !hasUnsavedChanges(root)) return false;
  const panel = root.matches('dialog, [role="dialog"], [role="alertdialog"]') ? root
    : root.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]') || root;
  const dirty = root.matches('[data-unsaved-changes="true"]') ? root : root.querySelector('[data-unsaved-changes="true"]');
  const save = dirty?.querySelector('[data-unsaved-save]:not(:disabled)')
    || root.querySelector('[data-unsaved-save]:not(:disabled)');
  save?.focus({ preventScroll: false });
  let notice = panel.querySelector('[data-unsaved-announcement]');
  if (!notice) {
    notice = document.createElement('span');
    notice.dataset.unsavedAnnouncement = '';
    notice.className = 'unsaved-dismiss-announcement';
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    panel.append(notice);
  }
  notice.textContent = busy ? 'Please wait until saving is finished.' : 'You have unsaved changes. Save or cancel your changes before closing.';
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    nudgeAnimations.get(panel)?.cancel();
    nudgeAnimations.set(panel, panel.animate([
      { translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '-2px 0' }, { translate: '0 0' }
    ], { duration: 220, easing: 'ease-out' }));
  }
  if (save) {
    save.dataset.unsavedAttention = 'true';
    window.setTimeout(() => { delete save.dataset.unsavedAttention; }, 1100);
  }
  return true;
}
