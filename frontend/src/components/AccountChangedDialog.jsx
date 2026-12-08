import { useEffect, useRef, useState } from 'react';

export function AccountChangedDialog({ name, onContinue, onSignIn }) {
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
    try { await onContinue(); }
    catch (failure) { setError(failure.message); setBusy(false); }
  }
  return <dialog ref={dialog} className="account-changed-dialog workspace-theme-surface" aria-modal="true"
    aria-labelledby="account-changed-title" aria-describedby="account-changed-description"
    onCancel={event => event.preventDefault()}>
    <h2 id="account-changed-title">You&apos;re now signed in as {name}.</h2>
    <p id="account-changed-description">Another account signed in on this browser.</p>
    {error && <p className="auth-form-error" role="alert">{error}</p>}
    <div className="account-changed-actions">
      <button type="button" className="primary-button" disabled={busy} onClick={continueAs}>
        {busy ? 'Continuing...' : `Continue as ${name}`}
      </button>
      <button type="button" className="secondary-button" onClick={onSignIn}>Sign in again</button>
    </div>
  </dialog>;
}
