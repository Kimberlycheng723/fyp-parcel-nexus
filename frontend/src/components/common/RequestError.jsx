import { AlertCircle, RefreshCw } from 'lucide-react';

export function RequestError({ message, onRetry, busy = false }) {
  return <div className="request-error" role="alert">
    <AlertCircle size={16} aria-hidden="true" />
    <span>{message}</span>
    {onRetry && <button type="button" className="request-error-retry" onClick={onRetry} disabled={busy}>
      <RefreshCw size={14} aria-hidden="true" />Try Again
    </button>}
  </div>;
}
