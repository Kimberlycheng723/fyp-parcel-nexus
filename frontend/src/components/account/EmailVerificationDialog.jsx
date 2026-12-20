import { Send, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import artwork from '../../assets/email-verification.png';

export function EmailVerificationDialog({ email, returnFocus, fallbackFocus, purpose = 'email-change', onClose }) {
  const dialog = useRef(null);
  const passwordReset = purpose === 'password-reset';
  const closeLabel = passwordReset ? 'Close password reset confirmation' : 'Close email verification';
  useEffect(() => {
    const root = dialog.current, previous = returnFocus || document.activeElement;
    const emailInput = previous?.closest('.profile-email-editor')?.querySelector('input');
    root.showModal();
    return () => {
      root.close();
      const target = previous?.disabled || !previous?.isConnected
        ? fallbackFocus || emailInput || document.querySelector('#profile-contact-form [data-profile-field="email"]') : previous;
      if (target?.isConnected) target.focus({ preventScroll: true });
    };
  }, [returnFocus, fallbackFocus]);

  return createPortal(<dialog ref={dialog} className="email-verification-dialog workspace-theme-surface"
    aria-labelledby="email-verification-title" aria-describedby="email-verification-description"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <button type="button" className="email-verification-close" aria-label={closeLabel} title="Close" onClick={onClose}><X size={20} aria-hidden="true" /></button>
    <div className="email-verification-art" aria-hidden="true">
      <img src={artwork} alt="" width="176" height="176" />
      <span className="email-verification-plane"><Send size={28} strokeWidth={1.5} /></span>
      <span className="email-verification-confetti"><i /><i /><i /><i /><i /><i /></span>
    </div>
    <h2 id="email-verification-title">Check Your Email</h2>
    <p id="email-verification-description">{passwordReset ? <>Reset link sent to <strong>{email}</strong>. Open the email and follow the link to reset your password.</> : <>A verification link has been sent to <strong>{email}</strong>. Please check your inbox and click the link to confirm your new email address.</>}</p>
  </dialog>, document.body);
}
