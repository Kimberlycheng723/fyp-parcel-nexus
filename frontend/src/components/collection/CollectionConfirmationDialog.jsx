import { X } from 'lucide-react';
import { useId } from 'react';
import { ModalBackdrop } from '../common/ModalBackdrop.jsx';

export function CollectionConfirmationDialog({ busy, onClose, onConfirm, action = 'cancel' }) {
  const id = useId();
  const removing = action === 'remove';
  const description = removing ? 'It will stay in your list to collect later.'
    : action === 'cancel-last-parcel' ? 'This is the last parcel in your collection. It will stay in your list to collect later.'
      : 'Your selected parcels will stay in your list to collect later.';

  return <ModalBackdrop className="issue-handler-confirm-backdrop workspace-theme-surface is-page-level" onClose={onClose} disabled={busy}>
    <section className="issue-handler-confirm cancel-collection-dialog" role="alertdialog" aria-modal="true" aria-labelledby={id} aria-describedby={`${id}-copy`}>
      <header>
        <h3 id={id}>{removing ? 'Remove this parcel from this collection?' : 'Cancel collection?'}</h3>
        <button type="button" className="account-settings-close" aria-label="Close" title="Close" disabled={busy} onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </header>
      <p id={`${id}-copy`}>{description}</p>
      <div className="cancel-collection-actions">
        <button type="button" disabled={busy} onClick={onClose}>{removing ? 'Keep Collecting' : 'Keep Collecting'}</button>
        <button type="button" disabled={busy} onClick={onConfirm}>{removing ? 'Remove Parcel' : 'Cancel Collection'}</button>
      </div>
    </section>
  </ModalBackdrop>;
}
