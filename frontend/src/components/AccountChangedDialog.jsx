import { useEffect, useRef, useState } from 'react';

export function AccountChangedDialog({ name, onContinue, onSignIn, onRefresh, onCancel }) {
  const editing = Boolean(onRefresh);
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  async function continueAs() {
    if (busy) return;
    setBusy(true); setError('');
    try { await (onRefresh || onContinue)(); if (editing) setBusy(false); }
    catch (failure) { setError(failure.message); setBusy(false); }
  }
  return <dialog ref={dialog} className="account-changed-dialog workspace-theme-surface" aria-modal="true"
    aria-labelledby="account-changed-title" aria-describedby="account-changed-description"
    onCancel={event => { event.preventDefault(); if (editing && !busy) onCancel(); }}>
    <h2 id="account-changed-title">{editing ? 'Account details changed' : <>You&apos;re now signed in as {name}.</>}</h2>
    <p id="account-changed-description">{editing
      ? 'This account changed while you were editing. Refresh to load the latest details and discard your unsaved changes.'
      : 'Another account signed in on this browser.'}</p>
    {error && <p className="auth-form-error" role="alert">{error}</p>}
    <div className="account-changed-actions">
      <button type="button" className="primary-button" disabled={busy} onClick={continueAs}>
        {editing ? 'Refresh Account' : `Continue as ${name}`}
      </button>
      <button type="button" className="secondary-button" disabled={editing && busy} onClick={editing ? onCancel : onSignIn}>{editing ? 'Cancel' : 'Sign In Again'}</button>
    </div>
  </dialog>;
}
