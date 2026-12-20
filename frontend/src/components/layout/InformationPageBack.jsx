import { ArrowLeft } from 'lucide-react';
import { landingPathForRole } from '../../utils/roleLanding.js';

function returnPath(value) {
  if (!value) return null;
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname.startsWith('//') ||
      url.pathname === window.location.pathname) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

export function InformationPageBack({ user, label = 'Back' }) {
  const href = returnPath(new URLSearchParams(window.location.search).get('returnTo'))
    || returnPath(window.history.state?.informationReturnTo)
    || returnPath(document.referrer)
    || (user ? landingPathForRole(user.role) : '/');

  return <a className="information-page-back" href={href}>
    <ArrowLeft size={17} aria-hidden="true" />{label}
  </a>;
}
