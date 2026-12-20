import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { NotificationIcon } from './NotificationIcon.jsx';
import '../../styles/toast-card.css';

export function ToastCard({ className, tone, notificationType, title, message, onOpen, onClose, closeLabel = 'Close notification' }) {
  const Icon = tone === 'error' ? CircleAlert : tone === 'success' ? CircleCheck : Info;
  const content = <>
    {notificationType ? <NotificationIcon type={notificationType} /> : <Icon className="toast-card-feedback-icon" size={20} aria-hidden="true" />}
    <span className="toast-card-copy">
      {title && <strong>{title}</strong>}
      <span className="toast-card-message">{message}</span>
    </span>
  </>;
  return <div className={`toast-card ${className}${tone ? ` ${tone}` : ''}`} role="status" aria-live="polite" aria-atomic="true">
    {onOpen ? <button className="toast-card-content resident-realtime-toast-content" type="button" onClick={onOpen}>{content}</button>
      : <div className="toast-card-content">{content}</div>}
    {onClose && <button className="toast-card-close" type="button" aria-label={closeLabel} onClick={onClose}><X size={16} aria-hidden="true" /></button>}
  </div>;
}
