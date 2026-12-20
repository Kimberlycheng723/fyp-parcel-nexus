import { PageLoading } from '../common/Spinner.jsx';
import { Fragment, useEffect } from "react";

import { useAuth } from "../../context/AuthContext.jsx";
import { navigate, replaceNavigate } from "../../utils/navigation.js";
import { landingPathForRole } from "../../utils/roleLanding.js";

export function ProtectedRoute({ children, allowedRoles }) {
  const { token, isCheckingSession, user } = useAuth();
  const hasAllowedRole = !allowedRoles || allowedRoles.includes(user?.role);

  useEffect(() => {
    if (!isCheckingSession && (!token || !user)) {
      if (window.location.pathname === '/login') return;
      const securityLink = new URLSearchParams(window.location.search).get('account_settings') === 'security';
      const path = window.location.pathname + window.location.search;
      const notificationTarget = /^\/(issues(?:[/?]|$)|dashboard\?(?:parcel_id|tab)=)/.test(path);
      navigate(securityLink ? '/login?next=active-sessions'
        : notificationTarget ? `/login?next=${encodeURIComponent(path)}` : '/login');
    }
  }, [isCheckingSession, token, user]);

  useEffect(() => {
    if (!isCheckingSession && token && user && !hasAllowedRole) {
      replaceNavigate(landingPathForRole(user.role));
    }
  }, [hasAllowedRole, isCheckingSession, token, user]);

  if (isCheckingSession) {
    return <PageLoading label="Checking session" />;
  }

  if (!token || !user || !hasAllowedRole) {
    return null;
  }

  return <Fragment key={`${user.user_id}:${user.role}`}>{children}</Fragment>;
}
